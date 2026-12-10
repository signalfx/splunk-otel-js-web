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

import { addHrTimes, hrTimeToMilliseconds, millisToHrTime, timeInputToHrTime } from '@opentelemetry/core'
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor, Span } from '@opentelemetry/sdk-trace-base'
import { PerformanceEntries, PerformanceTimingNames as PTN } from '@opentelemetry/sdk-trace-web'
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { NavigationMetricsManager } from '../managers'

import { BROWSER_NAVIGATION_DOCUMENT_LOAD_OPERATION } from '../managers/navigation-metrics-manager/constants'
import { navigationVisibilityRecorder } from '../managers/navigation-metrics-manager/navigation-visibility-recorder'
import { BROWSER_RESOURCE_CROSS_ORIGIN_TIMING_RESTRICTED_ATTRIBUTE } from '../utils/resource-timing'
import { SplunkDocumentLoadInstrumentation } from './splunk-document-load-instrumentation'

class MockPerformanceObserver {
	static instances: MockPerformanceObserver[] = []

	readonly disconnect = vi.fn()

	readonly observe = vi.fn()

	constructor(private readonly callback: PerformanceObserverCallback) {
		MockPerformanceObserver.instances.push(this)
	}

	emit(entries: PerformanceEntry[]): void {
		this.callback(
			{
				getEntries: () => entries,
				getEntriesByName: (name: string) => entries.filter((entry) => entry.name === name),
				getEntriesByType: (type: string) => entries.filter((entry) => entry.entryType === type),
			},
			this as unknown as PerformanceObserver,
		)
	}
}

function createNavigationMetricsManagerMock() {
	const setCurrentNavigationSpan = vi.fn()
	const navigationMetricsManager = {
		getNavigationPageAttributes: vi.fn(() => {}),
		setCurrentNavigationSpan,
		waitForPageLoad: vi.fn(() => new Promise(() => {})),
	} as unknown as NavigationMetricsManager

	return { navigationMetricsManager, setCurrentNavigationSpan }
}

describe('SplunkDocumentLoadInstrumentation', () => {
	let instrumentation: SplunkDocumentLoadInstrumentation | undefined

	beforeEach(() => {
		MockPerformanceObserver.instances = []
	})

	afterEach(() => {
		instrumentation?.disable()
		vi.restoreAllMocks()
		navigationVisibilityRecorder.clear()
		vi.unstubAllGlobals()
	})

	it('starts and registers pageLoad when a buffered navigation entry becomes available', () => {
		const { navigationMetricsManager, setCurrentNavigationSpan } = createNavigationMetricsManagerMock()
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', MockPerformanceObserver)

		instrumentation = new SplunkDocumentLoadInstrumentation(
			{},
			{ experimental: true },
			undefined,
			navigationMetricsManager,
		)
		instrumentation.setTracerProvider(new BasicTracerProvider())

		expect(MockPerformanceObserver.instances).toHaveLength(1)
		expect(MockPerformanceObserver.instances[0].observe).toHaveBeenCalledWith({
			buffered: true,
			type: 'navigation',
		})
		expect(setCurrentNavigationSpan).not.toHaveBeenCalled()

		const fetchStart = 12.5
		MockPerformanceObserver.instances[0].emit([
			{
				entryType: 'navigation',
				fetchStart,
				name: location.href,
			} as PerformanceNavigationTiming,
		])

		expect(setCurrentNavigationSpan).toHaveBeenCalledTimes(1)
		const [pageLoadSpan, startTime, operation] = setCurrentNavigationSpan.mock.calls[0] as [Span, number, string]
		expect(pageLoadSpan.name).toBe('pageLoad')
		expect(hrTimeToMilliseconds(pageLoadSpan.startTime)).toBe(hrTimeToMilliseconds(timeInputToHrTime(fetchStart)))
		expect(startTime).toBe(0)
		expect(operation).toBe(BROWSER_NAVIGATION_DOCUMENT_LOAD_OPERATION)
		expect(MockPerformanceObserver.instances[0].disconnect).toHaveBeenCalledOnce()
	})

	it('keeps visibility timestamps relative while span timestamps use epoch time', () => {
		const { navigationMetricsManager, setCurrentNavigationSpan } = createNavigationMetricsManagerMock()
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', MockPerformanceObserver)
		vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')

		instrumentation = new SplunkDocumentLoadInstrumentation(
			{},
			{ experimental: true },
			undefined,
			navigationMetricsManager,
		)
		instrumentation.setTracerProvider(new BasicTracerProvider())
		MockPerformanceObserver.instances[0].emit([
			{ entryType: 'navigation', fetchStart: 12.5, name: location.href } as PerformanceNavigationTiming,
		])
		const span = setCurrentNavigationSpan.mock.calls[0][0] as Span
		expect(hrTimeToMilliseconds(span.startTime)).toBeGreaterThan(1_000_000_000_000)
		navigationVisibilityRecorder.recordVisibilityChange(20, true)
		navigationVisibilityRecorder.recordVisibilityChange(80, false)
		const entries = { fetchStart: 12.5, loadEventEnd: 45 } as PerformanceEntries
		const exposed = instrumentation as unknown as {
			_endSpan(span: Span, performanceName: string, entries: PerformanceEntries): void
			_startSpan(spanName: string, performanceName: string, entries: PerformanceEntries): Span
			endPageLoadSpan(time: ReturnType<typeof timeInputToHrTime>): void
		}
		const documentSpan = exposed._startSpan('documentLoad', PTN.FETCH_START, entries)
		exposed._endSpan(documentSpan, PTN.LOAD_EVENT_END, entries)
		expect(JSON.parse(documentSpan.attributes['browser.navigation.hidden_ranges'] as string)).toEqual({
			count: 1,
			duration: 25,
			longest_ranges: [{ end_ms: 32.5, start_ms: 7.5 }],
		})
		const expectedEndTime = timeInputToHrTime(50)
		exposed.endPageLoadSpan(expectedEndTime)
		expect(span.endTime).toEqual(expectedEndTime)
		expect(JSON.parse(span.attributes['browser.navigation.hidden_ranges'] as string)).toEqual({
			count: 1,
			duration: 30,
			longest_ranges: [{ end_ms: 37.5, start_ms: 7.5 }],
		})
		expect(hrTimeToMilliseconds(span.duration)).toBe(37.5)
	})

	it('uses the pageLoad URL for both document spans when the route changes before collection', () => {
		const { navigationMetricsManager, setCurrentNavigationSpan } = createNavigationMetricsManagerMock()
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', null)

		instrumentation = new SplunkDocumentLoadInstrumentation(
			{},
			{ experimental: true },
			undefined,
			navigationMetricsManager,
		)
		instrumentation.setTracerProvider(new BasicTracerProvider())

		const initialUrl = location.href
		const changedUrl = new URL('/signin', initialUrl).href
		const exposedInstrumentation = instrumentation as unknown as {
			_endSpan(span: Span, performanceName: string, entries: PerformanceEntries): void
			_initResourceSpan(resource: PerformanceResourceTiming, parentSpan: Span): void
			_startSpan(spanName: string, performanceName: string, entries: PerformanceEntries): Span
			startPageLoadSpan(fetchStart: number): void
		}
		exposedInstrumentation.startPageLoadSpan(12.5)
		history.pushState({}, '', changedUrl)

		const entries = { fetchStart: 12.5, loadEventEnd: 20, responseEnd: 18 } as PerformanceEntries
		// These internal calls bypass upstream URL assignment and the span-attribute processor;
		// seed the route URL they would have added before _endSpan applies the captured page URL.
		const resourceFetchSpans: Span[] = []
		const originalEndSpan = exposedInstrumentation._endSpan.bind(instrumentation)
		exposedInstrumentation._endSpan = (span, performanceName, spanEntries) => {
			if (span?.name === 'resourceFetch') {
				resourceFetchSpans.push(span)
			}

			originalEndSpan(span, performanceName, spanEntries)
		}

		const documentFetchSpan = exposedInstrumentation._startSpan('documentFetch', PTN.FETCH_START, entries)
		documentFetchSpan.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, location.href)
		documentFetchSpan.setAttribute(RumSemConv.LOCATION_HREF, location.href)
		exposedInstrumentation._endSpan(documentFetchSpan, PTN.RESPONSE_END, entries)

		const documentLoadSpan = exposedInstrumentation._startSpan('documentLoad', PTN.FETCH_START, entries)
		documentLoadSpan.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, location.href)
		documentLoadSpan.setAttribute(RumSemConv.LOCATION_HREF, location.href)
		exposedInstrumentation._endSpan(documentLoadSpan, PTN.LOAD_EVENT_END, entries)
		exposedInstrumentation._initResourceSpan(
			{
				connectEnd: 13,
				connectStart: 13,
				decodedBodySize: 10,
				domainLookupEnd: 13,
				domainLookupStart: 13,
				encodedBodySize: 10,
				fetchStart: 13,
				initiatorType: 'link',
				name: 'https://example.com/app.css',
				requestStart: 13,
				responseEnd: 15,
				responseStart: 14,
				transferSize: 100,
			} as PerformanceResourceTiming,
			documentLoadSpan,
		)

		const pageLoadSpan = setCurrentNavigationSpan.mock.calls[0][0] as Span
		expect(pageLoadSpan.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(initialUrl)
		expect(pageLoadSpan.attributes[RumSemConv.LOCATION_HREF]).toBe(initialUrl)
		expect(documentFetchSpan.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(initialUrl)
		expect(documentLoadSpan.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(initialUrl)
		expect(documentFetchSpan.attributes[RumSemConv.LOCATION_HREF]).toBe(initialUrl)
		expect(documentLoadSpan.attributes[RumSemConv.LOCATION_HREF]).toBe(initialUrl)
		expect(resourceFetchSpans).toHaveLength(1)
		expect(resourceFetchSpans[0].attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(
			'https://example.com/app.css',
		)
		expect(resourceFetchSpans[0].attributes[RumSemConv.LOCATION_HREF]).toBe(initialUrl)
		history.replaceState({}, '', initialUrl)
	})

	it('preserves the URLs assigned by document instrumentation when pageLoad is unavailable', () => {
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', null)

		instrumentation = new SplunkDocumentLoadInstrumentation({}, { experimental: false })
		instrumentation.setTracerProvider(new BasicTracerProvider())

		const entries = { fetchStart: 12.5, loadEventEnd: 20, responseEnd: 18 } as PerformanceEntries
		const exposedInstrumentation = instrumentation as unknown as {
			_endSpan(span: Span, performanceName: string, entries: PerformanceEntries): void
			_startSpan(spanName: string, performanceName: string, entries: PerformanceEntries): Span
		}
		const documentFetchSpan = exposedInstrumentation._startSpan('documentFetch', PTN.FETCH_START, entries)
		documentFetchSpan.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, location.href)
		exposedInstrumentation._endSpan(documentFetchSpan, PTN.RESPONSE_END, entries)

		const documentLoadSpan = exposedInstrumentation._startSpan('documentLoad', PTN.FETCH_START, entries)
		documentLoadSpan.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, location.href)
		exposedInstrumentation._endSpan(documentLoadSpan, PTN.LOAD_EVENT_END, entries)

		expect(documentFetchSpan.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(location.href)
		expect(documentLoadSpan.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(location.href)
	})

	it('uses the initial document URL after a route change without experimental pageLoad telemetry', () => {
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', null)

		instrumentation = new SplunkDocumentLoadInstrumentation({}, { experimental: false })
		instrumentation.setTracerProvider(new BasicTracerProvider())

		const initialUrl = location.href
		const changedUrl = new URL('/signin', initialUrl).href
		const exposedInstrumentation = instrumentation as unknown as {
			_endSpan(span: Span, performanceName: string, entries: PerformanceEntries): void
			_initResourceSpan(resource: PerformanceResourceTiming, parentSpan: Span): void
			_startSpan(spanName: string, performanceName: string, entries: PerformanceEntries): Span
		}
		history.pushState({}, '', changedUrl)

		const entries = { fetchStart: 12.5, loadEventEnd: 20, responseEnd: 18 } as PerformanceEntries
		// Direct internal calls bypass upstream URL assignment and the span-attribute processor.
		const resourceFetchSpans: Span[] = []
		const originalEndSpan = exposedInstrumentation._endSpan.bind(instrumentation)
		exposedInstrumentation._endSpan = (span, performanceName, spanEntries) => {
			if (span?.name === 'resourceFetch') {
				resourceFetchSpans.push(span)
			}

			originalEndSpan(span, performanceName, spanEntries)
		}

		const documentFetchSpan = exposedInstrumentation._startSpan('documentFetch', PTN.FETCH_START, entries)
		documentFetchSpan.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, location.href)
		documentFetchSpan.setAttribute(RumSemConv.LOCATION_HREF, location.href)
		exposedInstrumentation._endSpan(documentFetchSpan, PTN.RESPONSE_END, entries)

		const documentLoadSpan = exposedInstrumentation._startSpan('documentLoad', PTN.FETCH_START, entries)
		documentLoadSpan.setAttribute(OtelIncubatingSemConv.ATTR_HTTP_URL, location.href)
		documentLoadSpan.setAttribute(RumSemConv.LOCATION_HREF, location.href)
		exposedInstrumentation._endSpan(documentLoadSpan, PTN.LOAD_EVENT_END, entries)
		exposedInstrumentation._initResourceSpan(
			{
				connectEnd: 13,
				connectStart: 13,
				decodedBodySize: 10,
				domainLookupEnd: 13,
				domainLookupStart: 13,
				encodedBodySize: 10,
				fetchStart: 13,
				initiatorType: 'link',
				name: 'https://example.com/app.css',
				requestStart: 13,
				responseEnd: 15,
				responseStart: 14,
				transferSize: 100,
			} as PerformanceResourceTiming,
			documentLoadSpan,
		)

		expect(documentFetchSpan.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(initialUrl)
		expect(documentFetchSpan.attributes[RumSemConv.LOCATION_HREF]).toBe(initialUrl)
		expect(documentLoadSpan.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(initialUrl)
		expect(documentLoadSpan.attributes[RumSemConv.LOCATION_HREF]).toBe(initialUrl)
		expect(resourceFetchSpans).toHaveLength(1)
		expect(resourceFetchSpans[0].attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).toBe(
			'https://example.com/app.css',
		)
		expect(resourceFetchSpans[0].attributes[RumSemConv.LOCATION_HREF]).toBe(initialUrl)
		history.replaceState({}, '', initialUrl)
	})

	it('aligns document spans to navigation start without experimental pageLoad telemetry', () => {
		const exporter = new InMemorySpanExporter()
		const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
		const navigationStart = 12.5
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
			{ entryType: 'navigation', fetchStart: navigationStart } as PerformanceNavigationTiming,
		])

		instrumentation = new SplunkDocumentLoadInstrumentation({}, { experimental: false })
		instrumentation.setTracerProvider(provider)

		const exposedInstrumentation = instrumentation as unknown as {
			_startSpan(spanName: string, performanceName: string, entries: Record<string, number>): Span
		}
		const documentLoadSpan = exposedInstrumentation._startSpan('documentLoad', PTN.FETCH_START, { fetchStart: 20 })
		const documentFetchSpan = exposedInstrumentation._startSpan('documentFetch', PTN.FETCH_START, {
			fetchStart: 21,
		})

		expect(documentLoadSpan.startTime).toEqual(timeInputToHrTime(navigationStart))
		expect(documentFetchSpan.startTime).toEqual(documentLoadSpan.startTime)

		documentLoadSpan.end()
		documentFetchSpan.end()
		instrumentation.disable()

		expect(exporter.getFinishedSpans().map(({ name }) => name)).toEqual(['documentLoad', 'documentFetch'])
	})

	it('does not create pageLoad late when document-load timing becomes available', () => {
		const { navigationMetricsManager, setCurrentNavigationSpan } = createNavigationMetricsManagerMock()
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', null)

		instrumentation = new SplunkDocumentLoadInstrumentation(
			{},
			{ experimental: true },
			undefined,
			navigationMetricsManager,
		)
		instrumentation.setTracerProvider(new BasicTracerProvider())

		const exposedInstrumentation = instrumentation as unknown as {
			_startSpan(spanName: string, performanceName: string, entries: Record<string, number>): void
		}
		exposedInstrumentation._startSpan('documentLoad', 'fetchStart', { fetchStart: 12.5 })

		expect(setCurrentNavigationSpan).toHaveBeenCalledOnce()
		expect((setCurrentNavigationSpan.mock.calls[0][0] as Span).name).toBe('documentLoad')
	})

	it('captures visibility ranges for documentLoad when pageLoad telemetry is disabled', () => {
		const { navigationMetricsManager } = createNavigationMetricsManagerMock()
		const startCapture = vi.spyOn(navigationVisibilityRecorder, 'startCapture')
		const endCapture = vi.spyOn(navigationVisibilityRecorder, 'endCapture')
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', null)

		instrumentation = new SplunkDocumentLoadInstrumentation(
			{},
			{ experimental: false },
			undefined,
			navigationMetricsManager,
		)
		instrumentation.setTracerProvider(new BasicTracerProvider())

		const entries = { fetchStart: 12.5, loadEventEnd: 20 } as PerformanceEntries
		const exposedInstrumentation = instrumentation as unknown as {
			_endSpan(span: Span, performanceName: string, entries: PerformanceEntries): void
			_startSpan(spanName: string, performanceName: string, entries: PerformanceEntries): Span
		}
		const documentLoadSpan = exposedInstrumentation._startSpan('documentLoad', PTN.FETCH_START, entries)
		exposedInstrumentation._endSpan(documentLoadSpan, PTN.LOAD_EVENT_END, entries)

		expect(startCapture).toHaveBeenCalledWith(
			documentLoadSpan,
			'initial-document-navigation',
			12.5,
			expect.any(Boolean),
		)
		expect(endCapture).toHaveBeenCalledWith(documentLoadSpan, millisToHrTime(20))
	})

	it('omits pre-start network timings from documentFetch spans', () => {
		const { navigationMetricsManager } = createNavigationMetricsManagerMock()
		const fetchStart = 12.5
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
			{ entryType: 'navigation', fetchStart } as PerformanceNavigationTiming,
		])
		instrumentation = new SplunkDocumentLoadInstrumentation(
			{},
			{ experimental: true },
			undefined,
			navigationMetricsManager,
		)
		instrumentation.setTracerProvider(new BasicTracerProvider())

		const entries = {
			connectEnd: 0,
			connectStart: fetchStart - 0.1,
			fetchStart,
			requestStart: fetchStart + 0.5,
			responseEnd: fetchStart + 1,
		} as PerformanceEntries
		const exposedInstrumentation = instrumentation as unknown as {
			_endSpan(span: Span, performanceName: string, entries: PerformanceEntries): void
			_startSpan(spanName: string, performanceName: string, entries: PerformanceEntries): Span
		}
		const span = exposedInstrumentation._startSpan('documentFetch', PTN.FETCH_START, entries)
		const eventNames = [PTN.FETCH_START, PTN.CONNECT_START, PTN.CONNECT_END, PTN.REQUEST_START, PTN.RESPONSE_END]
		const misalignedEventTime = millisToHrTime(hrTimeToMilliseconds(span.startTime) - 0.2)
		for (const eventName of eventNames) {
			span.addEvent(eventName, misalignedEventTime)
		}

		expect(span.events.map(({ name }) => name)).toEqual(eventNames)

		exposedInstrumentation._endSpan(span, PTN.RESPONSE_END, entries)

		expect(span.events.map(({ name }) => name)).toEqual([PTN.FETCH_START, PTN.REQUEST_START, PTN.RESPONSE_END])
		expect(span.events[0].time).toEqual(span.startTime)
		expect(span.events[1].time).toEqual(addHrTimes(span.startTime, millisToHrTime(0.5)))
	})

	it('keeps zero timings at a zero fetchStart and omits earlier lifecycle timings', () => {
		const { navigationMetricsManager } = createNavigationMetricsManagerMock()
		const fetchStart = 0
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
			{ entryType: 'navigation', fetchStart } as PerformanceNavigationTiming,
		])
		instrumentation = new SplunkDocumentLoadInstrumentation(
			{},
			{ experimental: true },
			undefined,
			navigationMetricsManager,
		)
		instrumentation.setTracerProvider(new BasicTracerProvider())

		const entries = {
			domComplete: fetchStart + 1,
			domContentLoadedEventEnd: fetchStart + 0.5,
			domContentLoadedEventStart: fetchStart - 0.1,
			domInteractive: 0,
			fetchStart: 0,
		} as PerformanceEntries
		const exposedInstrumentation = instrumentation as unknown as {
			_endSpan(span: Span, performanceName: string, entries: PerformanceEntries): void
			_startSpan(spanName: string, performanceName: string, entries: PerformanceEntries): Span
		}
		const span = exposedInstrumentation._startSpan('documentLoad', PTN.FETCH_START, entries)
		const eventNames = [
			PTN.FETCH_START,
			PTN.DOM_INTERACTIVE,
			PTN.DOM_CONTENT_LOADED_EVENT_START,
			PTN.DOM_CONTENT_LOADED_EVENT_END,
		]
		const misalignedEventTime = millisToHrTime(hrTimeToMilliseconds(span.startTime) - 0.2)
		for (const eventName of eventNames) {
			span.addEvent(eventName, misalignedEventTime)
		}

		expect(span.events.map(({ name }) => name)).toEqual(eventNames)

		exposedInstrumentation._endSpan(span, PTN.DOM_COMPLETE, entries)

		expect(span.events.map(({ name }) => name)).toEqual([
			PTN.FETCH_START,
			PTN.DOM_INTERACTIVE,
			PTN.DOM_CONTENT_LOADED_EVENT_END,
		])
		expect(span.events[0].time).toEqual(span.startTime)
		expect(span.events[1].time).toEqual(span.startTime)
		expect(span.events[2].time).toEqual(addHrTimes(span.startTime, millisToHrTime(0.5)))
	})

	it('adds the timing restriction attribute to classifiable resource spans', () => {
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', null)

		instrumentation = new SplunkDocumentLoadInstrumentation({}, { experimental: true })
		const setAttribute = vi.fn()
		const span = { addEvent: vi.fn(), setAttribute } as unknown as Span
		const exposedInstrumentation = instrumentation as unknown as {
			_addCustomAttributesOnResourceSpan: (...args: unknown[]) => void
			_endSpan: (...args: unknown[]) => void
			_initResourceSpan: (resource: PerformanceResourceTiming, parentSpan?: Span) => void
			_startSpan: (...args: unknown[]) => Span | undefined
			getConfig: () => { ignoreNetworkEvents?: boolean }
		}
		exposedInstrumentation._startSpan = vi.fn(() => span)
		exposedInstrumentation._endSpan = vi.fn()
		exposedInstrumentation._addCustomAttributesOnResourceSpan = vi.fn()
		exposedInstrumentation.getConfig = vi.fn(() => ({ ignoreNetworkEvents: true }))

		const resourceEntries = [
			createResourceEntry('https://example.test/tao-missing.svg'),
			createResourceEntry('https://example.test/tao-present.svg', {
				decodedBodySize: 90,
				encodedBodySize: 90,
				requestStart: 12,
				responseStart: 15,
				transferSize: 120,
			}),
			createResourceEntry(new URL('/same-origin.svg', self.origin).toString()),
		]
		resourceEntries.forEach((resource) => exposedInstrumentation._initResourceSpan(resource))

		expect(setAttribute).toHaveBeenCalledWith(BROWSER_RESOURCE_CROSS_ORIGIN_TIMING_RESTRICTED_ATTRIBUTE, true)
		expect(
			setAttribute.mock.calls.filter(
				([name]) => name === BROWSER_RESOURCE_CROSS_ORIGIN_TIMING_RESTRICTED_ATTRIBUTE,
			),
		).toHaveLength(1)
	})

	it('adds render-blocking status attributes to resource spans', () => {
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
		vi.stubGlobal('PerformanceObserver', null)

		instrumentation = new SplunkDocumentLoadInstrumentation({}, { experimental: true })
		const setAttribute = vi.fn()
		const span = { addEvent: vi.fn(), setAttribute } as unknown as Span
		const exposedInstrumentation = instrumentation as unknown as {
			_addCustomAttributesOnResourceSpan: (...args: unknown[]) => void
			_endSpan: (...args: unknown[]) => void
			_initResourceSpan: (resource: PerformanceResourceTiming, parentSpan?: Span) => void
			_startSpan: (...args: unknown[]) => Span | undefined
			getConfig: () => { ignoreNetworkEvents?: boolean }
		}
		exposedInstrumentation._startSpan = vi.fn(() => span)
		exposedInstrumentation._endSpan = vi.fn()
		exposedInstrumentation._addCustomAttributesOnResourceSpan = vi.fn()
		exposedInstrumentation.getConfig = vi.fn(() => ({ ignoreNetworkEvents: true }))

		const resourceEntries = [
			createResourceEntry('https://example.test/blocking.js', { renderBlockingStatus: 'blocking' }),
			createResourceEntry('https://example.test/non-blocking.js', { renderBlockingStatus: 'non-blocking' }),
		]
		resourceEntries.forEach((resource) => exposedInstrumentation._initResourceSpan(resource))

		expect(setAttribute).toHaveBeenCalledWith('resource.render_blocking', 'blocking')
		expect(setAttribute).toHaveBeenCalledWith('resource.render_blocking', 'non-blocking')
	})

	it('ends an open pageLoad span when disabled', () => {
		const { navigationMetricsManager, setCurrentNavigationSpan } = createNavigationMetricsManagerMock()
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ fetchStart: 12.5 } as PerformanceNavigationTiming])

		instrumentation = new SplunkDocumentLoadInstrumentation(
			{},
			{ experimental: true },
			undefined,
			navigationMetricsManager,
		)
		instrumentation.setTracerProvider(new BasicTracerProvider())
		const [pageLoadSpan] = setCurrentNavigationSpan.mock.calls[0] as [Span, number, string]

		instrumentation.disable()

		expect(pageLoadSpan.ended).toBe(true)
	})
})

type ResourceTimingTestOverrides = Partial<PerformanceResourceTiming> & {
	readonly renderBlockingStatus?: string
}

function createResourceEntry(name: string, overrides: ResourceTimingTestOverrides = {}): PerformanceResourceTiming {
	return {
		decodedBodySize: 0,
		encodedBodySize: 0,
		fetchStart: 10,
		name,
		requestStart: 0,
		responseEnd: 20,
		responseStart: 0,
		transferSize: 0,
		...overrides,
	} as PerformanceResourceTiming
}
