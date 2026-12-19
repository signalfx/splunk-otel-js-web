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

import { SpanKind } from '@opentelemetry/api'
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { deinit, initWithDefaultConfig, SpanCapturer } from './utils'

describe('can produce websocket events', () => {
	let capturer: SpanCapturer

	beforeEach(() => {
		capturer = new SpanCapturer()
		initWithDefaultConfig(capturer, {
			instrumentations: {
				websocket: true,
			},
		})
	})
	afterEach(() => {
		deinit()
	})

	it('can produce a series of spans from basic usage', async () => {
		const socket = new WebSocket('ws://127.0.0.1:8979/', 'foo')
		const openListener = function () {
			socket.send('Hello server')
			socket.removeEventListener('open', openListener)
		}

		const msgListener = function () {
			socket.removeEventListener('message', msgListener)
		}

		socket.addEventListener('open', openListener)
		socket.addEventListener('message', msgListener)
		// Handful of misc listener calls to exercise some code while we have a test fixture handy
		socket.addEventListener('message', msgListener) // has no effect
		// eslint-disable-next-line unicorn/consistent-function-scoping
		const listenerReferenceTest = () => {
			/* never actually added */
		}
		socket.removeEventListener('message', listenerReferenceTest)

		await new Promise((resolve) => setTimeout(resolve, 1000))

		const wsSpans = capturer.spans.filter((span) => span.attributes.component === 'websocket')
		expect(wsSpans).toHaveLength(3)

		wsSpans.forEach((span) => {
			expect(span).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, 'ws://127.0.0.1:8979/')
		})
		expect(wsSpans[0].name).toBe('connect')
		expect(wsSpans[0].kind).toBe(SpanKind.CLIENT)
		expect(wsSpans[0]).toHaveSpanAttribute(RumSemConv.PROTOCOLS, 'foo')
		expect(wsSpans[1].name).toBe('send')
		expect(wsSpans[1].kind).toBe(SpanKind.PRODUCER)
		expect(wsSpans[1]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_REQUEST_CONTENT_LENGTH, 12)
		expect(wsSpans[1]).toHaveSpanAttribute(RumSemConv.PROTOCOL, 'foo')
		expect(wsSpans[2].name).toBe('onmessage')
		expect(wsSpans[2].kind).toBe(SpanKind.CONSUMER)
		expect(wsSpans[2]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_RESPONSE_CONTENT_LENGTH, 8)
		expect(wsSpans[2]).toHaveSpanAttribute(RumSemConv.PROTOCOL, 'foo')

		socket.close()
	})

	it('can handle EventListener', async () => {
		const socket = new WebSocket('ws://127.0.0.1:8979/', ['foo', 'bar'])
		socket.addEventListener('open', () => {
			socket.send('Hello server')
		})
		socket.addEventListener(
			'message',
			{
				handleEvent() {},
			},
			{ once: true },
		)

		await new Promise((resolve) => setTimeout(resolve, 1000))
		const wsSpans = capturer.spans.filter((span) => span.attributes.component === 'websocket')
		expect(wsSpans).toHaveLength(3)
		expect(wsSpans[0]).toHaveSpanAttribute(RumSemConv.PROTOCOLS, '["foo","bar"]')
		expect(wsSpans[1]).toHaveSpanAttribute(RumSemConv.PROTOCOL, 'foo')
		socket.close()
	})

	// FIXME find a way to make send throw..

	it('can report failed connect to non-listening port', async () => {
		const socket = new WebSocket('ws://127.0.0.1:31874/', ['foo', 'bar']) // assuming no ws server running there...
		socket.addEventListener('error', () => {})

		await new Promise((resolve) => setTimeout(resolve, 1000))
		const wsSpans = capturer.spans.filter((span) => span.attributes.component === 'websocket')
		expect(wsSpans).toHaveLength(1)
		expect(wsSpans[0]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, 'ws://127.0.0.1:31874/')
		expect(wsSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'websocket')
		expect(wsSpans[0].name).toBe('connect')
		expect(wsSpans[0]).toHaveSpanAttribute(RumSemConv.ERROR, true)

		socket.close()
	})

	it('Websocket keeps static values', () => {
		expect(WebSocket.CONNECTING).toBe(0)
		expect(WebSocket.OPEN).toBe(1)
		expect(WebSocket.CLOSING).toBe(2)
		expect(WebSocket.CLOSED).toBe(3)
	})
})
