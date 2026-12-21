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

import { context, ROOT_CONTEXT, type Span, SpanStatusCode } from '@opentelemetry/api'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { SplunkOtelWebConfig } from '../types'

import {
	BROWSER_RESOURCE_CROSS_ORIGIN_TIMING_RESTRICTED_ATTRIBUTE,
	getReportedResourceTimings,
} from '../utils/resource-timing'
import {
	SplunkPostDocLoadResourceInstrumentation,
	type SplunkPostDocLoadResourceInstrumentationConfig,
} from './splunk-post-doc-load-resource-instrumentation'

type TestableInstrumentation = {
	_processHeadMutationObserverRecords: (mutations: MutationRecord[]) => void
	_startPerformanceObserver: () => void
	_tracer: { startSpan: ReturnType<typeof vi.fn> }
}

class MockPerformanceObserver {
	static instances: MockPerformanceObserver[] = []

	disconnect = vi.fn()

	observe = vi.fn()

	constructor(private readonly callback: PerformanceObserverCallback) {
		MockPerformanceObserver.instances.push(this)
	}

	emit(entries: PerformanceEntry[]): void {
		this.callback(
			{ getEntries: () => entries } as PerformanceObserverEntryList,
			this as unknown as PerformanceObserver,
		)
	}
}

afterEach(() => {
	document.head.querySelectorAll('[data-test-resource-base]').forEach((element) => element.remove())
	MockPerformanceObserver.instances = []
	vi.useRealTimers()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

describe('post document load resource instrumentation', () => {
	it('skips an entry recorded by document load and captures a separate request for the same URL', () => {
		const otelConfig = {}
		const { instrumentation, startSpan } = createInstrumentation({}, otelConfig)
		const url = 'https://example.test/script.js'
		const documentEntry = createResourceEntry('script', url)
		getReportedResourceTimings(otelConfig).add(documentEntry)

		instrumentation._startPerformanceObserver()
		MockPerformanceObserver.instances[0].emit([documentEntry, createResourceEntry('script', url)])
		vi.runAllTimers()

		expect(startSpan).toHaveBeenCalledOnce()
	})

	it('resolves element resource URLs against the document base', () => {
		const base = document.createElement('base')
		base.dataset.testResourceBase = ''
		base.href = '/resource-observer/page/'
		document.head.prepend(base)

		const activeContext = ROOT_CONTEXT.setValue(Symbol('active-context'), true)
		vi.spyOn(context, 'active').mockReturnValue(activeContext)

		const link = document.createElement('link')
		link.href = 'assets/style.css'
		const script = document.createElement('script')
		script.src = 'assets/script.js'

		const { instrumentation, startSpan } = createInstrumentation({}, { experimental: true })
		instrumentation._processHeadMutationObserverRecords([
			{ addedNodes: [link, script] } as unknown as MutationRecord,
		])
		instrumentation._startPerformanceObserver()
		MockPerformanceObserver.instances[0].emit([
			createResourceEntry('link', link.href),
			createResourceEntry('script', script.src),
		])
		vi.runAllTimers()

		expect(startSpan).toHaveBeenCalledTimes(2)
		expect(startSpan).toHaveBeenNthCalledWith(
			1,
			'resourceFetch',
			expect.objectContaining({ startTime: 10 }),
			activeContext,
		)
		expect(startSpan).toHaveBeenNthCalledWith(
			2,
			'resourceFetch',
			expect.objectContaining({ startTime: 10 }),
			activeContext,
		)
	})

	it('creates a resource span for additional initiator types when experimental features are enabled', () => {
		const { instrumentation, setAttribute, startSpan } = createInstrumentation({}, { experimental: true })

		instrumentation._startPerformanceObserver()
		MockPerformanceObserver.instances[0].emit([createResourceEntry('other', 'https://example.test/icon.svg')])
		vi.runAllTimers()

		expect(startSpan).toHaveBeenCalledOnce()
		expect(startSpan).toHaveBeenCalledWith('resourceFetch', expect.objectContaining({ startTime: 10 }), undefined)
		expect(setAttribute).toHaveBeenCalledWith('url.full', 'https://example.test/icon.svg')
	})

	it('does not create resource spans for additional initiator types by default', () => {
		const { instrumentation, startSpan } = createInstrumentation()

		instrumentation._startPerformanceObserver()
		MockPerformanceObserver.instances[0].emit([
			createResourceEntry('audio', 'https://example.test/audio.mp3'),
			createResourceEntry('other', 'https://example.test/icon.svg'),
			createResourceEntry('script', 'https://example.test/script.js'),
		])
		vi.runAllTimers()

		expect(startSpan).toHaveBeenCalledOnce()
		expect(startSpan).toHaveBeenCalledWith('resourceFetch', expect.objectContaining({ startTime: 10 }), undefined)
	})

	it('sets error status when resource timing exposes a failing response status', () => {
		const { instrumentation, setAttribute, setStatus } = createInstrumentation()

		instrumentation._startPerformanceObserver()
		MockPerformanceObserver.instances[0].emit([
			createResourceEntry('img', 'https://example.test/missing.png', { responseStatus: 404 }),
		])
		vi.runAllTimers()

		expect(setAttribute).toHaveBeenCalledWith('http.response.status_code', 404)
		expect(setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR })
	})

	it('adds render-blocking status attributes to post-document-load resource spans', () => {
		const { instrumentation, setAttribute } = createInstrumentation()

		instrumentation._startPerformanceObserver()
		MockPerformanceObserver.instances[0].emit([
			createResourceEntry('script', 'https://example.test/blocking.js', { renderBlockingStatus: 'blocking' }),
			createResourceEntry('script', 'https://example.test/non-blocking.js', {
				renderBlockingStatus: 'non-blocking',
			}),
		])
		vi.runAllTimers()

		expect(setAttribute).toHaveBeenCalledWith('resource.render_blocking', 'blocking')
		expect(setAttribute).toHaveBeenCalledWith('resource.render_blocking', 'non-blocking')
	})

	it('classifies cross-origin resource timing and omits the attribute when it is ambiguous', () => {
		const { instrumentation, setAttribute } = createInstrumentation()

		instrumentation._startPerformanceObserver()
		MockPerformanceObserver.instances[0].emit([
			createResourceEntry('img', 'https://example.test/tao-missing.svg', {
				decodedBodySize: 0,
				encodedBodySize: 0,
				requestStart: 0,
				responseStart: 0,
				transferSize: 0,
			}),
			createResourceEntry('img', 'https://example.test/tao-present.svg', {
				decodedBodySize: 90,
				encodedBodySize: 90,
				requestStart: 12,
				responseStart: 15,
				transferSize: 120,
			}),
			createResourceEntry('img', new URL('/same-origin.svg', self.origin).toString(), {
				decodedBodySize: 0,
				encodedBodySize: 0,
				requestStart: 0,
				responseStart: 0,
				transferSize: 0,
			}),
		])
		vi.runAllTimers()

		expect(setAttribute).toHaveBeenCalledWith(BROWSER_RESOURCE_CROSS_ORIGIN_TIMING_RESTRICTED_ATTRIBUTE, true)
		expect(
			setAttribute.mock.calls.filter(
				([name]) => name === BROWSER_RESOURCE_CROSS_ORIGIN_TIMING_RESTRICTED_ATTRIBUTE,
			),
		).toHaveLength(1)
	})

	it('keeps arbitrary other resources disabled when only font is configured', () => {
		const { instrumentation, setAttribute, startSpan } = createInstrumentation({
			allowedInitiatorTypes: ['font'],
		})

		instrumentation._startPerformanceObserver()
		MockPerformanceObserver.instances[0].emit([
			createResourceEntry('other', 'https://example.test/icon.svg'),
			createResourceEntry('other', 'https://example.test/font.woff2'),
		])
		vi.runAllTimers()

		expect(startSpan).toHaveBeenCalledOnce()
		expect(startSpan).toHaveBeenCalledWith('resourceFetch', expect.objectContaining({ startTime: 10 }), undefined)
		expect(setAttribute).toHaveBeenCalledWith('url.full', 'https://example.test/font.woff2')
		expect(setAttribute).not.toHaveBeenCalledWith('url.full', 'https://example.test/icon.svg')
	})
})

function createInstrumentation(
	config: SplunkPostDocLoadResourceInstrumentationConfig = {},
	otelConfig: SplunkOtelWebConfig = {},
): {
	instrumentation: TestableInstrumentation
	setAttribute: ReturnType<typeof vi.fn>
	setStatus: ReturnType<typeof vi.fn>
	startSpan: ReturnType<typeof vi.fn>
} {
	vi.useFakeTimers()
	vi.stubGlobal('PerformanceObserver', MockPerformanceObserver)

	const setAttribute = vi.fn().mockReturnThis()
	const setStatus = vi.fn().mockReturnThis()
	const span = {
		addEvent: vi.fn(),
		end: vi.fn(),
		isRecording: () => true,
		setAttribute,
		setStatus,
	} as unknown as Span
	const startSpan = vi.fn(() => span)
	const instrumentation = new SplunkPostDocLoadResourceInstrumentation(
		config,
		otelConfig,
	) as unknown as TestableInstrumentation
	instrumentation._tracer = { startSpan }

	return { instrumentation, setAttribute, setStatus, startSpan }
}

type ResourceTimingTestOverrides = Partial<PerformanceResourceTiming> & {
	readonly renderBlockingStatus?: string
}

function createResourceEntry(
	initiatorType: string,
	name: string,
	overrides: ResourceTimingTestOverrides = {},
): PerformanceResourceTiming {
	return {
		fetchStart: 10,
		initiatorType,
		name,
		responseEnd: 20,
		...overrides,
	} as PerformanceResourceTiming
}
