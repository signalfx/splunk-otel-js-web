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

import * as api from '@opentelemetry/api'
import { ROOT_CONTEXT } from '@opentelemetry/api'
import { isTracingSuppressed, suppressTracing } from '@opentelemetry/core'
import { XMLHttpRequestInstrumentation } from '@opentelemetry/instrumentation-xml-http-request'
import { getResource, parseUrl } from '@opentelemetry/web-common'

import { NavigationMetricsManager, SessionManager } from '../managers'
import { setBrowserNavigationPageAttributes } from '../managers/navigation-metrics-manager/navigation-relevance'
import { captureTraceParent } from '../servertiming'
import { SplunkOtelWebConfig, SplunkXhrInstrumentationConfig } from '../types'
import { observeResourceTimingBufferFull, setResourceTimingAttributes } from '../utils/resource-timing'

type XhrMemory = {
	createdResources?: {
		entries: PerformanceResourceTiming[]
	}
}

type ExposedSuper = {
	_createSpan: (xhr: XMLHttpRequest, url: string, method: string) => api.Span | undefined
	_findResourceAndAddNetworkEvents: (
		xhrMem: XhrMemory,
		span: api.Span,
		spanUrl: string | undefined,
		startTime: api.HrTime | undefined,
		endTime: api.HrTime,
	) => void
	_usedResources: WeakSet<PerformanceResourceTiming>
}

export class SplunkXhrInstrumentation extends XMLHttpRequestInstrumentation {
	protected otelConfig: SplunkOtelWebConfig

	constructor(
		config: SplunkXhrInstrumentationConfig = {},
		otelConfig: SplunkOtelWebConfig,
		public sessionManager?: SessionManager,
		public navigationMetricsManager?: NavigationMetricsManager,
	) {
		const applyCustomAttributesOnSpan = config.applyCustomAttributesOnSpan
		super({
			...config,
			applyCustomAttributesOnSpan(span, xhr) {
				span.setAttribute('http.status_text', xhr.statusText)
				applyCustomAttributesOnSpan?.(span, xhr)
			},
		})
		observeResourceTimingBufferFull()
		this.otelConfig = otelConfig

		const separateTraces = config.separateTraces ?? otelConfig.separateTraces ?? false

		const _superCreateSpan = (this as unknown as ExposedSuper)._createSpan.bind(this)
		const exposedSuper = this as unknown as ExposedSuper
		const _superFindResourceAndAddNetworkEvents = exposedSuper._findResourceAndAddNetworkEvents.bind(this)

		;(this as unknown as ExposedSuper)._createSpan = (xhr: XMLHttpRequest, url: string, method: string) => {
			const startTime = performance.now()
			let span: api.Span | undefined

			if (separateTraces) {
				const activeContext = api.context.active()
				const parentSpan = api.trace.getSpan(activeContext)
				const parentContext = parentSpan?.spanContext()

				// Use ROOT_CONTEXT for a new trace, preserving suppressTracing to avoid exporter loops
				const hybridContext = isTracingSuppressed(activeContext) ? suppressTracing(ROOT_CONTEXT) : ROOT_CONTEXT
				span = api.context.with(hybridContext, () => _superCreateSpan(xhr, url, method))

				// Record parent span reference so the relationship is not lost
				if (span && parentContext?.traceId) {
					span.setAttributes({
						'link.interaction.spanId': parentContext.spanId,
						'link.interaction.traceId': parentContext.traceId,
					})
				}
			} else {
				span = _superCreateSpan(xhr, url, method)
			}

			if (span) {
				// don't care about success/failure, just want to see response headers if they exist
				xhr.addEventListener('readystatechange', () => {
					if (xhr.readyState === xhr.HEADERS_RECEIVED) {
						const headers = xhr.getAllResponseHeaders().toLowerCase()
						if (headers.includes('server-timing')) {
							const st = xhr.getResponseHeader('server-timing')
							if (st !== null) {
								captureTraceParent(st, span)
							}
						}
					}
				})

				setBrowserNavigationPageAttributes(span, this.navigationMetricsManager, startTime)
				xhr.addEventListener(
					'loadend',
					() => {
						setBrowserNavigationPageAttributes(span, this.navigationMetricsManager, startTime, {
							monitorTypes: ['network'],
							resourceId: xhr._splunkMonitorResourceId,
							type: 'resource',
							url,
						})
					},
					{ once: true },
				)
				// Temporary return to old span name until cleared by backend
				span.updateName(`HTTP ${method.toUpperCase()}`)
			}

			return span
		}
		// Resolve the matched entry here so we can add the cross-origin timing attribute.
		// This repeats the upstream lookup once per XHR span; the original method still handles resource marking,
		// preflight spans, and network events.
		exposedSuper._findResourceAndAddNetworkEvents = (xhrMem, span, spanUrl, startTime, endTime) => {
			if (spanUrl && startTime && endTime) {
				let resources = xhrMem.createdResources?.entries ?? []
				if (resources.length === 0 && typeof performance.getEntriesByType === 'function') {
					resources = performance.getEntriesByType('resource')
				}

				const { mainRequest } = getResource(
					parseUrl(spanUrl).href,
					startTime,
					endTime,
					resources,
					exposedSuper._usedResources,
				)
				setResourceTimingAttributes(span, mainRequest)
			}

			_superFindResourceAndAddNetworkEvents(xhrMem, span, spanUrl, startTime, endTime)
		}
	}
}
