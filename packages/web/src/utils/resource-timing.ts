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

import { type Span, SpanStatusCode } from '@opentelemetry/api'
import { ATTR_HTTP_RESPONSE_STATUS_CODE } from '@opentelemetry/semantic-conventions'

export const BROWSER_RESOURCE_CROSS_ORIGIN_TIMING_RESTRICTED_ATTRIBUTE =
	'browser.resource.cross_origin_timing_restricted'
export const BROWSER_RESOURCE_TIMING_UNAVAILABLE_REASON_ATTRIBUTE = 'browser.resource.timing_unavailable_reason'

export type ResourceTimingUnavailableReason =
	| 'cross_origin_timing_restricted'
	| 'opaque_response'
	| 'service_worker'
	| 'resource_timing_buffer_full'
	| 'timing_details_missing'

let resourceTimingBufferFullObservedAt = Number.NEGATIVE_INFINITY
let resourceTimingBufferFullListenerInstalled = false
const BUFFER_FULL_RECENCY_WINDOW_MS = 5000

const reportedResourceTimings = new WeakMap<object, WeakSet<PerformanceResourceTiming>>()

// The document collector and the post-load observer can see the same entry at the load boundary.
export function getReportedResourceTimings(agentConfig: object): WeakSet<PerformanceResourceTiming> {
	let entries = reportedResourceTimings.get(agentConfig)
	if (entries === undefined) {
		entries = new WeakSet()
		reportedResourceTimings.set(agentConfig, entries)
	}

	return entries
}

/**
 * Records the buffer-full signal for the current document. The event has appeared on Performance in current
 * browsers and on Document in older implementations, so listen on both and install only once.
 */
export function observeResourceTimingBufferFull(): void {
	if (resourceTimingBufferFullListenerInstalled || typeof window === 'undefined') {
		return
	}

	resourceTimingBufferFullListenerInstalled = true
	const onBufferFull = () => {
		resourceTimingBufferFullObservedAt = window.performance?.now() ?? Date.now()
	}
	window.performance?.addEventListener?.('resourcetimingbufferfull', onBufferFull)
	window.document?.addEventListener?.('resourcetimingbufferfull', onBufferFull)
}

export function getResourceTimingUnavailableReason(
	resource: PerformanceResourceTiming | undefined = undefined,
	options: { opaqueResponse?: boolean } = {},
): ResourceTimingUnavailableReason | undefined {
	const now = typeof performance === 'undefined' ? Date.now() : performance.now()
	const bufferFullRecentlyObserved = now - resourceTimingBufferFullObservedAt <= BUFFER_FULL_RECENCY_WINDOW_MS
	if (options.opaqueResponse) {
		return 'opaque_response'
	}

	if (!resource) {
		return bufferFullRecentlyObserved ? 'resource_timing_buffer_full' : 'timing_details_missing'
	}

	if (getCrossOriginTimingRestricted(resource) === true) {
		return 'cross_origin_timing_restricted'
	}

	const { requestStart, responseStart, workerStart } = resource
	if (
		typeof requestStart === 'number' &&
		typeof responseStart === 'number' &&
		requestStart > 0 &&
		responseStart > 0
	) {
		return undefined
	}

	if (bufferFullRecentlyObserved) {
		return 'resource_timing_buffer_full'
	}

	if (workerStart > 0) {
		return 'service_worker'
	}

	return 'timing_details_missing'
}

export function setResourceTimingAttributes(
	span: Span,
	resource: PerformanceResourceTiming | undefined,
	options: { opaqueResponse?: boolean } = {},
): void {
	// web-common records timing events but no longer emits the response sizes.
	const encodedSize = resource?.encodedBodySize
	const decodedSize = resource?.decodedBodySize
	if (encodedSize !== undefined) {
		span.setAttribute('http.response_content_length', encodedSize)
	}

	if (decodedSize !== undefined && decodedSize !== encodedSize) {
		span.setAttribute('http.response_content_length_uncompressed', decodedSize)
	}

	setResourceTimingDiagnostics(span, resource, options)
}

export function setResourceTimingDiagnostics(
	span: Span,
	resource: PerformanceResourceTiming | undefined,
	options: { opaqueResponse?: boolean } = {},
): void {
	const reason = getResourceTimingUnavailableReason(resource, options)
	if (!reason) {
		return
	}

	if (reason === 'cross_origin_timing_restricted') {
		span.setAttribute(BROWSER_RESOURCE_CROSS_ORIGIN_TIMING_RESTRICTED_ATTRIBUTE, true)
	}

	span.setAttribute(BROWSER_RESOURCE_TIMING_UNAVAILABLE_REASON_ATTRIBUTE, reason)
}

export function getResourceElementUrl(element: Element): string | undefined {
	const tagName = element.tagName.toUpperCase()
	if (tagName === 'LINK') {
		return element.getAttribute('href') ?? undefined
	}

	if (
		tagName === 'AUDIO' ||
		tagName === 'EMBED' ||
		tagName === 'IFRAME' ||
		tagName === 'IMG' ||
		tagName === 'INPUT' ||
		tagName === 'SCRIPT' ||
		tagName === 'SOURCE' ||
		tagName === 'TRACK' ||
		tagName === 'VIDEO'
	) {
		return element.getAttribute('src') ?? undefined
	}

	if (tagName === 'OBJECT') {
		return element.getAttribute('data') ?? undefined
	}

	return undefined
}

export function isResourceElementLoadError(event: Event): boolean {
	const target = event.target
	return (
		event.type === 'error' &&
		target instanceof Element &&
		target.tagName.toUpperCase() !== 'SCRIPT' &&
		getResourceElementUrl(target) !== undefined
	)
}

/**
 * Infers whether timing restrictions hid a cross-origin resource's timing details.
 * Returns true when timing is hidden, false when timing is exposed, and undefined when the resource cannot be
 * classified, including same-origin resources where TAO is not needed.
 *
 * Resource Timing does not expose each redirect target, so cross-origin redirects cannot be classified here.
 */
export function getCrossOriginTimingRestricted(resource: PerformanceResourceTiming): boolean | undefined {
	let resourceUrl: URL
	try {
		resourceUrl = new URL(resource.name, location.href)
	} catch {
		return undefined
	}

	// Compare with the context origin; it can differ from location.origin for inherited about:blank documents.
	if ((resourceUrl.protocol !== 'http:' && resourceUrl.protocol !== 'https:') || resourceUrl.origin === self.origin) {
		return undefined
	}

	const { decodedBodySize, encodedBodySize, requestStart, responseStart, transferSize } = resource
	const timingAndSizeValues = [requestStart, responseStart, transferSize, encodedBodySize, decodedBodySize]
	if (timingAndSizeValues.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
		return undefined
	}

	if (
		requestStart === 0 &&
		responseStart === 0 &&
		transferSize === 0 &&
		encodedBodySize === 0 &&
		decodedBodySize === 0
	) {
		return true
	}

	if (requestStart > 0 && responseStart > 0) {
		return false
	}

	return undefined
}

export function setResourceTimingStatus(span: Span, resource: PerformanceResourceTiming): void {
	if (typeof resource.responseStatus !== 'number' || resource.responseStatus <= 0) {
		return
	}

	span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, resource.responseStatus)

	if (resource.responseStatus >= 400) {
		span.setStatus({ code: SpanStatusCode.ERROR })
	}
}

export function setResourceTimingRenderBlocking(span: Span, resource: PerformanceResourceTiming): void {
	const renderBlockingStatus = (resource as PerformanceResourceTiming & { readonly renderBlockingStatus?: string })
		.renderBlockingStatus

	if (renderBlockingStatus === 'blocking') {
		span.setAttribute('resource.render_blocking', 'blocking')
	} else if (renderBlockingStatus === 'non-blocking') {
		span.setAttribute('resource.render_blocking', 'non-blocking')
	}
}
