/**
 *
 * Copyright 2020-2026 Splunk Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */

import { context, Span, SpanKind, trace } from '@opentelemetry/api'
import { isUrlIgnored } from '@opentelemetry/core'
import { InstrumentationBase, InstrumentationConfig } from '@opentelemetry/instrumentation'
// FIXME convert into otel-js-contrib Plugin and upstream
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import * as shimmer from 'shimmer'

import { SessionManager } from '../managers'
import { isError, SplunkOtelWebConfig } from '../types'
import { getSize, hasSizeLikeProperty } from '../utils/size'
import { VERSION } from '../version'

interface SplunkWebSocketInstrumentationConfig extends InstrumentationConfig {
	ignoreUrls?: (string | RegExp)[]
}

export class SplunkWebSocketInstrumentation extends InstrumentationBase<SplunkWebSocketInstrumentationConfig> {
	listener2ws2patched = new WeakMap()

	constructor(
		config: SplunkWebSocketInstrumentationConfig,
		protected otelConfig: SplunkOtelWebConfig,
		public sessionManager?: SessionManager,
	) {
		super('splunk-websocket', VERSION, config)
		this._config = config
	}

	disable(): void {
		shimmer.unwrap(window, 'WebSocket')
	}

	enable(): void {
		const instrumentation = this
		function webSocketWrapper(): typeof WebSocket {
			class InstrumentedWebSocket extends WebSocket {
				constructor(url: string | URL, protocols?: string | string[]) {
					const stringUrl = typeof url === 'string' ? url : url.toString()
					if (isUrlIgnored(stringUrl, instrumentation._config.ignoreUrls)) {
						super(url, protocols)
						return
					}

					const connectSpan = instrumentation.tracer.startSpan('connect', {
						attributes: {
							component: 'websocket',
						},
						kind: SpanKind.CLIENT,
					})
					if (url) {
						// Keep the legacy http.url key for compatibility with existing RUM consumers.
						connectSpan.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, stringUrl)
					}

					if (protocols) {
						if (typeof protocols === 'string') {
							connectSpan.setAttribute(RumSemConv.PROTOCOLS, protocols)
						} else {
							connectSpan.setAttribute(RumSemConv.PROTOCOLS, JSON.stringify(protocols))
						}
					}

					try {
						super(url, protocols)
					} catch (error) {
						if (isError(error)) {
							instrumentation.endSpanExceptionally(connectSpan, error)
						}

						throw error
					}

					this.addEventListener('open', function () {
						connectSpan.end()
					})
					this.addEventListener('error', function (event: Event) {
						if (connectSpan.isRecording()) {
							let message = 'Could not connect.'
							if ('error' in event && typeof event.error === 'string' && event.error) {
								message = event.error
							} else if ('message' in event && typeof event.message === 'string' && event.message) {
								message = event.message
							}

							instrumentation.endSpanExceptionally(connectSpan, new Error(message))
						} else {
							// error occurred after connect... report that
							instrumentation.startSpan(this, 'error', SpanKind.CLIENT).end()
						}
					})
					instrumentation.patchSend(this)
					instrumentation.patchEventListener(this)
				}
			}

			return InstrumentedWebSocket
		}
		shimmer.wrap(window, 'WebSocket', webSocketWrapper)
	}

	init(): void {}

	// Returns true iff we should use the patched callback; false if it's already been patched
	private addPatchedListener(
		ws: WebSocket,
		origListener: EventListenerOrEventListenerObject,
		patched: EventListenerOrEventListenerObject,
	) {
		let ws2patched = this.listener2ws2patched.get(origListener)
		if (!ws2patched) {
			ws2patched = new Map()
			this.listener2ws2patched.set(origListener, ws2patched)
		}

		if (ws2patched.has(ws)) {
			return false
		}

		ws2patched.set(ws, patched)
		return true
	}

	private endSpanExceptionally(span: Span, err: Error) {
		span.setAttribute(RumSemConv.ERROR, true)
		span.setAttribute(OtelIncubatingSemConv.ATTR_ERROR_MESSAGE, err.message)
		span.setAttribute(RumSemConv.ERROR_OBJECT, err.name || err.constructor?.name || 'Error')
		//TODO Should we do span.setStatus( someErrorCode ) ? Currently all failed spans are CanonicalCode.OK
		span.end()
	}

	// FIXME need to share logic better with userinteraction instrumentation
	private patchEventListener(ws: WebSocket) {
		const instrumentation = this
		const origAEL: WebSocket['addEventListener'] = ws.addEventListener.bind(ws)

		ws.addEventListener = function instrumentedAddEventListener(
			type: string,
			callback: EventListenerOrEventListenerObject,
			options?: boolean | AddEventListenerOptions,
		): void {
			if (type !== 'message') {
				// only patching message event listeners
				// TODO: remove any once typing is corrected
				// currently there's 2 overloaded versions of WebSocket['addEventListener']
				// this prevents function parameter inference,
				// and in consequence makes TS unable to match the arguments in the call below, even though they are correct
				origAEL(type, callback, options)
				return
			}

			const once = typeof options === 'boolean' ? undefined : options?.once
			const patchedCallback = function patchedAddEventListenerCallback(this: WebSocket, ...args: [Event]) {
				const capturedThis = this
				const capturedArgs = args
				if (once) {
					instrumentation.removePatchedListener(ws, callback)
				}

				const span = instrumentation.startSpan(ws, 'onmessage', SpanKind.CONSUMER)
				if (capturedArgs && capturedArgs[0] && 'data' in capturedArgs[0]) {
					const sizeObject = capturedArgs[0].data
					if (hasSizeLikeProperty(sizeObject)) {
						const size = getSize(sizeObject)
						if (size !== undefined) {
							span.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_RESPONSE_CONTENT_LENGTH, size)
						}
					}
				}

				// FIXME fill out message details, size, etc.
				context.with(trace.setSpan(context.active(), span), () => {
					const result =
						typeof callback === 'function'
							? callback.apply(capturedThis, capturedArgs)
							: callback.handleEvent(args[0])

					span.end()
					return result
				})
			}
			if (instrumentation.addPatchedListener(ws, callback, patchedCallback)) {
				origAEL.apply(ws, [type, patchedCallback, options])
			}
		}

		const origREL = ws.removeEventListener
		ws.removeEventListener = function (
			type: string,
			callback: EventListenerOrEventListenerObject,
			options?: boolean | EventListenerOptions,
		): void {
			if (type !== 'message') {
				return origREL.call(ws, type, callback, options)
			}

			const patchedCallback = instrumentation.removePatchedListener(ws, callback)
			return patchedCallback
				? origREL.call(ws, type, patchedCallback, options)
				: origREL.call(ws, type, callback, options)
		}
	}

	private patchSend(ws: WebSocket) {
		const instrumentation = this
		const origSend = ws.send
		ws.send = function instrumentedSend(...args) {
			const span = instrumentation.startSpan(ws, 'send', SpanKind.PRODUCER)
			if (args.length > 0 && hasSizeLikeProperty(args[0])) {
				const sendSize = getSize(args[0])
				if (sendSize) {
					span.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_REQUEST_CONTENT_LENGTH, sendSize)
				}
			}

			let retVal

			try {
				retVal = origSend.apply(ws, args)
			} catch (error) {
				if (isError(error)) {
					instrumentation.endSpanExceptionally(span, error)
				}

				throw error
			}

			// @ts-expect-error Gecko 6.0
			if (retVal === false) {
				// Gecko 6.0
				instrumentation.endSpanExceptionally(span, new Error('Failed to send frame.'))
			}

			span.end()
			return retVal
		}
	}

	// Returns patched listener or undefined
	private removePatchedListener(ws: WebSocket, origListener: EventListenerOrEventListenerObject) {
		const ws2patched = this.listener2ws2patched.get(origListener)
		if (!ws2patched) {
			return
		}

		const patched = ws2patched.get(ws)
		if (patched) {
			ws2patched.delete(ws)
			if (ws2patched.size === 0) {
				this.listener2ws2patched.delete(ws)
			}
		}

		return patched
	}

	private startSpan(ws: WebSocket, name: string, spanKind: SpanKind) {
		const span = this.tracer.startSpan(name, { kind: spanKind })
		span.setAttribute(RumSemConv.COMPONENT, 'websocket')
		span.setAttribute(RumSemConv.PROTOCOL, ws.protocol)
		// Keep the legacy http.url key for compatibility with existing RUM consumers.
		span.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, ws.url)
		// FIXME anything else?
		return span
	}
}
