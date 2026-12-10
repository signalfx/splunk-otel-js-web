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

import {
	BasicTracerProvider,
	InMemorySpanExporter,
	type ReadableSpan,
	SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { NavigationMetricsManager } from '../managers'
import { ElementVisibilityObserver } from '../observers/element-visibility-observer'
import { SplunkBlockingElementInstrumentation } from './splunk-blocking-element-instrumentation'

const SELECTOR = '.loading-spinner'
const OTHER_SELECTOR = '[data-loading]'
const TEST_ELEMENT_CLASS = 'splunk-test-blocking-element'

const createVisibleElement = (): HTMLElement => {
	const element = document.createElement('div')
	element.className = `loading-spinner ${TEST_ELEMENT_CLASS}`
	element.style.height = '10px'
	element.style.width = '10px'
	document.body.append(element)
	return element
}

// document.visibilityState has no setter by default in this environment; stub it like
// RecordPage.changeVisibilityInTab() does for the e2e suite.
const setDocumentVisibilityState = (state: DocumentVisibilityState): void => {
	Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
}

describe('SplunkBlockingElementInstrumentation', () => {
	let elementVisibilityObserver: ElementVisibilityObserver
	let exporter: InMemorySpanExporter
	let provider: BasicTracerProvider
	let instrumentation: SplunkBlockingElementInstrumentation | undefined

	const getFinishedSpans = (): ReadableSpan[] => exporter.getFinishedSpans()

	beforeEach(() => {
		exporter = new InMemorySpanExporter()
		provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
		elementVisibilityObserver = new ElementVisibilityObserver()
		instrumentation = undefined
	})

	afterEach(() => {
		instrumentation?.disable()
		document.body.querySelectorAll(`.${TEST_ELEMENT_CLASS}`).forEach((element) => {
			element.remove()
		})
		setDocumentVisibilityState('visible')
	})

	it('throws a clear error when constructed without elementVisibilityObserver', () => {
		expect(
			() =>
				new SplunkBlockingElementInstrumentation(
					{},
					{ experimental: true, navigationMetrics: false },
					undefined,
					undefined,
					undefined,
				),
		).toThrow('SplunkBlockingElementInstrumentation requires elementVisibilityObserver.')
	})

	it('starts spans when configured without experimental features', () => {
		createVisibleElement()
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{
				experimental: false,
				instrumentations: { blockingElement: true },
				navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] },
			},
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)

		instrumentation.enable()

		expect(getFinishedSpans()).toHaveLength(0)
		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker.openCount).toBe(1)
	})

	it('starts spans when instrumentations.blockingElement.enabled overrides navigationMetrics not otherwise enabling it', () => {
		createVisibleElement()
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{
				experimental: true,
				instrumentations: { blockingElement: { enabled: true } },
				navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['network'] },
			},
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)

		instrumentation.enable()

		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker.openCount).toBe(1)
	})

	it('starts a span for a single element visible at enable() time', () => {
		const element = createVisibleElement()
		element.id = 'spinner-1'
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)

		instrumentation.enable()

		expect(getFinishedSpans()).toHaveLength(0)
		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker.openCount).toBe(1)
		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
	})

	it('starts independent spans for two elements matching the same selector', () => {
		createVisibleElement()
		createVisibleElement()
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)

		instrumentation.enable()

		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker.openCount).toBe(2)
	})

	it('starts exactly one span for an element matching two configured selectors', () => {
		const element = createVisibleElement()
		element.dataset.loading = ''
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{
				experimental: true,
				navigationMetrics: { blockingSelectors: [SELECTOR, OTHER_SELECTOR], monitors: ['elements'] },
			},
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)

		instrumentation.enable()
		instrumentation.disable()

		const finishedSpans = getFinishedSpans()
		expect(finishedSpans).toHaveLength(1)
		expect(finishedSpans[0].attributes[RumSemConv.BROWSER_ELEMENT_SELECTOR]).toBe(`${SELECTOR},${OTHER_SELECTOR}`)
	})

	it('keeps the span open when an element drops one of two matched selectors but still matches the other', async () => {
		const element = createVisibleElement()
		element.dataset.loading = ''
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{
				experimental: true,
				navigationMetrics: { blockingSelectors: [SELECTOR, OTHER_SELECTOR], monitors: ['elements'] },
			},
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)
		instrumentation.enable()

		await vi.waitFor(() => {
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(1)
		})

		// Drops OTHER_SELECTOR ([data-loading]) while remaining visible under SELECTOR (.loading-spinner).
		delete element.dataset.loading
		await new Promise((resolve) => setTimeout(resolve, 20))

		expect(getFinishedSpans()).toHaveLength(0)
		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker.has(element)).toBe(true)

		// Now drops SELECTOR too, matching nothing configured — the span should finally complete.
		element.remove()

		await vi.waitFor(() => {
			expect(getFinishedSpans()).toHaveLength(1)
		})
		const [span] = getFinishedSpans()
		expect(span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('completed')
	})

	it('keeps one continuous span when an element swaps from one matched selector directly to another', async () => {
		const element = createVisibleElement()
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{
				experimental: true,
				navigationMetrics: { blockingSelectors: [SELECTOR, OTHER_SELECTOR], monitors: ['elements'] },
			},
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)
		instrumentation.enable()

		await vi.waitFor(() => {
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(1)
		})

		// One synchronous mutation: stops matching SELECTOR, starts matching OTHER_SELECTOR — the
		// element stays visible throughout, so this must not split into two spans.
		element.className = TEST_ELEMENT_CLASS
		element.dataset.loading = ''
		await new Promise((resolve) => setTimeout(resolve, 20))

		expect(getFinishedSpans()).toHaveLength(0)
		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker.openCount).toBe(1)
		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker.has(element)).toBe(true)

		element.remove()

		await vi.waitFor(() => {
			expect(getFinishedSpans()).toHaveLength(1)
		})
		const [span] = getFinishedSpans()
		expect(span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('completed')
		expect(span.attributes[RumSemConv.BROWSER_ELEMENT_SELECTOR]).toBe(`${SELECTOR},${OTHER_SELECTOR}`)
	})

	it('does not open a second span for a still-visible element that already timed out, but does after it fully disappears and reappears', async () => {
		vi.useFakeTimers()
		try {
			const element = createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{
					experimental: true,
					instrumentations: { blockingElement: { maxElementSpanDuration: 5000 } },
					navigationMetrics: { blockingSelectors: [SELECTOR, OTHER_SELECTOR], monitors: ['elements'] },
				},
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)

			vi.advanceTimersByTime(5000)
			expect(getFinishedSpans()).toHaveLength(1)
			expect(getFinishedSpans()[0].attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('timeout')

			// Still visible, now also matches OTHER_SELECTOR — must not look like a brand-new element.
			element.dataset.loading = ''
			await vi.advanceTimersByTimeAsync(0)

			expect(getFinishedSpans()).toHaveLength(1)
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(false)

			// Now genuinely disappears — a real episode boundary.
			element.remove()
			await vi.advanceTimersByTimeAsync(0)

			expect(getFinishedSpans()).toHaveLength(1)

			// Reappears — this is a new episode, so it must get a fresh span.
			document.body.append(element)
			await vi.advanceTimersByTimeAsync(0)

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
		} finally {
			vi.useRealTimers()
		}
	})

	it('completes the span for an element removed from the DOM', async () => {
		const element = createVisibleElement()
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)
		instrumentation.enable()

		element.remove()

		await vi.waitFor(() => {
			expect(getFinishedSpans()).toHaveLength(1)
		})
		const [span] = getFinishedSpans()
		expect(span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('completed')
	})

	it('tracks a dynamically added visible element after enable()', async () => {
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)
		instrumentation.enable()

		createVisibleElement()

		await vi.waitFor(() => {
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(1)
		})
	})

	it('interrupts all open spans on disable, leaving none open', () => {
		createVisibleElement()
		createVisibleElement()
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)
		instrumentation.enable()

		instrumentation.disable()

		const finishedSpans = getFinishedSpans()
		expect(finishedSpans).toHaveLength(2)
		expect(
			finishedSpans.every((span) => span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION] === 'interrupted'),
		).toBe(true)
	})

	it('does not observe further DOM mutations after disable', async () => {
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)
		instrumentation.enable()
		instrumentation.disable()

		createVisibleElement()
		await new Promise((resolve) => setTimeout(resolve, 20))

		expect(getFinishedSpans()).toHaveLength(0)
	})

	it('does not replace the tracker on a duplicate enable(), leaving the original span able to complete', async () => {
		const element = createVisibleElement()
		instrumentation = new SplunkBlockingElementInstrumentation(
			{},
			{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
			undefined,
			undefined,
			elementVisibilityObserver,
		)
		instrumentation.setTracerProvider(provider)
		instrumentation.enable()

		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		const trackerAfterFirstEnable = instrumentation.elementSpanTracker

		instrumentation.enable()

		// @ts-expect-error elementSpanTracker is private. We use it for testing.
		expect(instrumentation.elementSpanTracker).toBe(trackerAfterFirstEnable)

		element.remove()

		await vi.waitFor(() => {
			expect(getFinishedSpans()).toHaveLength(1)
		})
		expect(getFinishedSpans()[0].attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('completed')
	})

	describe('pagehide', () => {
		it('interrupts open spans on pagehide without unwatching the shared observer', async () => {
			const element = createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)

			window.dispatchEvent(new Event('pagehide'))

			const finishedSpans = getFinishedSpans()
			expect(finishedSpans).toHaveLength(1)
			expect(finishedSpans[0].attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('interrupted')

			// The observer subscription must survive pagehide (unlike disable()), so a subsequent
			// mutation on the still-live page still gets tracked — e.g. a bfcache-restored page.
			createVisibleElement()
			await vi.waitFor(() => {
				// @ts-expect-error elementSpanTracker is private. We use it for testing.
				expect(instrumentation.elementSpanTracker.openCount).toBe(1)
			})
		})

		it('does not act on pagehide once disabled', () => {
			createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()
			instrumentation.disable()

			// disable() already interrupted the one open span; a later pagehide must not throw or
			// produce a second span for the same (already-untracked) element.
			expect(() => window.dispatchEvent(new Event('pagehide'))).not.toThrow()
			expect(getFinishedSpans()).toHaveLength(1)
		})

		it('interrupts again on a second pagehide after a bfcache restore, not just the first', async () => {
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			createVisibleElement()
			await vi.waitFor(() => {
				// @ts-expect-error elementSpanTracker is private. We use it for testing.
				expect(instrumentation.elementSpanTracker.openCount).toBe(1)
			})

			window.dispatchEvent(new Event('pagehide'))
			expect(getFinishedSpans()).toHaveLength(1)

			// Simulate a bfcache restore: page resumes, a new spinner appears, then the page is hidden
			// again. With `once: true` this second pagehide would never fire at all.
			window.dispatchEvent(new Event('pageshow'))
			createVisibleElement()
			await vi.waitFor(() => {
				// @ts-expect-error elementSpanTracker is private. We use it for testing.
				expect(instrumentation.elementSpanTracker.openCount).toBe(1)
			})

			window.dispatchEvent(new Event('pagehide'))

			const finishedSpans = getFinishedSpans()
			expect(finishedSpans).toHaveLength(2)
			expect(
				finishedSpans.every((span) => span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION] === 'interrupted'),
			).toBe(true)
		})

		it('resyncs and reopens a span on pageshow after a bfcache restore for an element still visible throughout', () => {
			const element = createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			window.dispatchEvent(new Event('pagehide'))
			expect(getFinishedSpans()).toHaveLength(1)
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(0)

			// The element never left the DOM across the freeze — no mutation for the observer to
			// naturally rediscover it. Only a persisted pageshow should trigger a resync.
			window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(1)
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
		})

		it('does not resync on a non-persisted pageshow', () => {
			createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			window.dispatchEvent(new Event('pagehide'))
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(0)

			window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }))

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(0)
		})
	})

	describe('route changes', () => {
		afterEach(() => {
			location.hash = ''
		})

		it('applies a urlOverride selector after a route change', () => {
			const navigationMetricsManager = new NavigationMetricsManager()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{
					experimental: true,
					navigationMetrics: {
						blockingSelectors: [SELECTOR],
						monitors: ['elements'],
						urlOverrides: [
							{ blockingSelectors: [OTHER_SELECTOR], match: '#other-page', monitors: ['elements'] },
						],
					},
				},
				undefined,
				navigationMetricsManager,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			location.hash = '#other-page'
			void navigationMetricsManager.waitForPageLoad({ startTime: performance.now() })

			// @ts-expect-error selectors is private. We use it for testing.
			expect(instrumentation.selectors).toEqual([OTHER_SELECTOR])
		})

		it('completes a still-visible element whose selector was dropped by a route change', async () => {
			const navigationMetricsManager = new NavigationMetricsManager()
			const element = createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{
					experimental: true,
					navigationMetrics: {
						blockingSelectors: [SELECTOR],
						monitors: ['elements'],
						urlOverrides: [
							{ blockingSelectors: [OTHER_SELECTOR], match: '#other-page', monitors: ['elements'] },
						],
					},
				},
				undefined,
				navigationMetricsManager,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			await vi.waitFor(() => {
				expect(elementVisibilityObserver).toBeTruthy()
				// @ts-expect-error elementSpanTracker is private. We use it for testing.
				expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
			})

			location.hash = '#other-page'
			void navigationMetricsManager.waitForPageLoad({ startTime: performance.now() })

			const [span] = getFinishedSpans()
			expect(span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('completed')
		})

		it('keeps a span open across a route change when the selector remains configured', async () => {
			const navigationMetricsManager = new NavigationMetricsManager()
			const element = createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{
					experimental: true,
					navigationMetrics: {
						blockingSelectors: [SELECTOR],
						monitors: ['elements'],
						urlOverrides: [{ match: '#other-page', monitors: ['elements'] }],
					},
				},
				undefined,
				navigationMetricsManager,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			await vi.waitFor(() => {
				// @ts-expect-error elementSpanTracker is private. We use it for testing.
				expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
			})

			location.hash = '#other-page'
			void navigationMetricsManager.waitForPageLoad({ startTime: performance.now() })

			expect(getFinishedSpans()).toHaveLength(0)
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
		})

		it('keeps a selector dropped by a route change in the final attribute of a span that stays open across it', async () => {
			const navigationMetricsManager = new NavigationMetricsManager()
			const element = createVisibleElement()
			element.dataset.loading = ''
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{
					experimental: true,
					navigationMetrics: {
						blockingSelectors: [SELECTOR, OTHER_SELECTOR],
						monitors: ['elements'],
						// Drops SELECTOR, but OTHER_SELECTOR (also matched) keeps the span open.
						urlOverrides: [
							{ blockingSelectors: [OTHER_SELECTOR], match: '#other-page', monitors: ['elements'] },
						],
					},
				},
				undefined,
				navigationMetricsManager,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			await vi.waitFor(() => {
				// @ts-expect-error elementSpanTracker is private. We use it for testing.
				expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
			})

			location.hash = '#other-page'
			void navigationMetricsManager.waitForPageLoad({ startTime: performance.now() })
			expect(getFinishedSpans()).toHaveLength(0)

			element.remove()
			await vi.waitFor(() => {
				expect(getFinishedSpans()).toHaveLength(1)
			})

			const [span] = getFinishedSpans()
			expect(span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('completed')
			expect(span.attributes[RumSemConv.BROWSER_ELEMENT_SELECTOR]).toBe(`${SELECTOR},${OTHER_SELECTOR}`)
		})

		it('starts tracking a selector newly enabled by a route change', () => {
			const navigationMetricsManager = new NavigationMetricsManager()
			const element = createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{
					experimental: true,
					navigationMetrics: {
						blockingSelectors: [],
						monitors: ['elements'],
						urlOverrides: [{ blockingSelectors: [SELECTOR], match: '#other-page', monitors: ['elements'] }],
					},
				},
				undefined,
				navigationMetricsManager,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(0)

			location.hash = '#other-page'
			void navigationMetricsManager.waitForPageLoad({ startTime: performance.now() })

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
		})

		it('keeps a single span open, with no spurious completion, when an element crosses from a dropped selector to its replacement', async () => {
			const navigationMetricsManager = new NavigationMetricsManager()
			const element = createVisibleElement()
			// Matches both the base selector and the urlOverride's replacement selector.
			element.dataset.loading = ''
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{
					experimental: true,
					navigationMetrics: {
						blockingSelectors: [SELECTOR],
						monitors: ['elements'],
						urlOverrides: [
							{ blockingSelectors: [OTHER_SELECTOR], match: '#other-page', monitors: ['elements'] },
						],
					},
				},
				undefined,
				navigationMetricsManager,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			await vi.waitFor(() => {
				// @ts-expect-error elementSpanTracker is private. We use it for testing.
				expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
			})

			location.hash = '#other-page'
			void navigationMetricsManager.waitForPageLoad({ startTime: performance.now() })

			expect(getFinishedSpans()).toHaveLength(0)
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(1)
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
		})

		it('stops tracking a selector disabled by a route change, completing its open span', () => {
			const navigationMetricsManager = new NavigationMetricsManager()
			const element = createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{
					experimental: true,
					navigationMetrics: {
						blockingSelectors: [SELECTOR],
						monitors: ['elements'],
						urlOverrides: [{ blockingSelectors: [], match: '#other-page', monitors: ['elements'] }],
					},
				},
				undefined,
				navigationMetricsManager,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)

			location.hash = '#other-page'
			void navigationMetricsManager.waitForPageLoad({ startTime: performance.now() })

			const [span] = getFinishedSpans()
			expect(span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('completed')
		})
	})

	describe('visibilitychange', () => {
		it('interrupts open spans with completion="visibility_hidden" on interruptForHidden', () => {
			createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			instrumentation.interruptForHidden()

			const [span] = getFinishedSpans()
			expect(span.attributes[RumSemConv.BROWSER_ELEMENT_COMPLETION]).toBe('visibility_hidden')
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(0)
		})

		it('reopens a still-visible element on the next visibilitychange to visible', () => {
			const element = createVisibleElement()
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			instrumentation.interruptForHidden()
			expect(getFinishedSpans()).toHaveLength(1)

			window.dispatchEvent(new Event('visibilitychange'))

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
		})

		it('does not start a span for an element that newly matches while still hidden, only once visible again', async () => {
			instrumentation = new SplunkBlockingElementInstrumentation(
				{},
				{ experimental: true, navigationMetrics: { blockingSelectors: [SELECTOR], monitors: ['elements'] } },
				undefined,
				undefined,
				elementVisibilityObserver,
			)
			instrumentation.setTracerProvider(provider)
			instrumentation.enable()

			setDocumentVisibilityState('hidden')
			instrumentation.interruptForHidden()
			expect(getFinishedSpans()).toHaveLength(0)

			// A new matching element appears while the tab is still hidden.
			const element = createVisibleElement()
			await new Promise((resolve) => setTimeout(resolve, 20))

			expect(getFinishedSpans()).toHaveLength(0)
			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.openCount).toBe(0)

			setDocumentVisibilityState('visible')
			window.dispatchEvent(new Event('visibilitychange'))

			// @ts-expect-error elementSpanTracker is private. We use it for testing.
			expect(instrumentation.elementSpanTracker.has(element)).toBe(true)
		})
	})
})
