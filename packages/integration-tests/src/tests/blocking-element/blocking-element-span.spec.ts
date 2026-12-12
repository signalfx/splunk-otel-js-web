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

import { hrTimeToMicroseconds } from '@opentelemetry/core'
import { expect } from '@playwright/test'
import * as RumSemConv from '@splunk/rum-semantic-conventions'

import { BROWSER_NAVIGATION_ATTRIBUTES, expectBrowserNavigationAttributes } from '../../utils/browser-navigation'
import { test } from '../../utils/test'

test.describe('blocking-element', () => {
	test('emits blocking spans without enabling experimental features', async ({ recordPage }) => {
		await recordPage.goTo('/blocking-element/blocking-element-without-experimental.ejs')

		await recordPage.locator('#showSpinner').click()

		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === 'blockingElement'))
		const blockingElementSpan = recordPage.receivedSpans.find((span) => span.name === 'blockingElement')

		expect(blockingElementSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_SELECTOR, '.stable-spinner')
		expect(blockingElementSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_ID, 'stable-spinner')
		expect(blockingElementSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_COMPLETION, 'completed')
	})

	test('emits an independent span per element, one completed and one still open', async ({ recordPage }) => {
		await recordPage.goTo('/blocking-element/blocking-element-span.ejs')

		await recordPage.locator('#btnTwoSpinnersOneRemoved').click()

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'blockingElement').length === 1)

		const blockingElementSpans = recordPage.receivedSpans.filter((span) => span.name === 'blockingElement')
		expect(blockingElementSpans).toHaveLength(1)

		const [completedSpan] = blockingElementSpans
		expect(completedSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_SELECTOR, '.global-spinner')
		expect(completedSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_ID, 'spinner-first')
		expect(completedSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_COMPLETION, 'completed')
	})

	test('emits independently-timed spans for multiple elements, leaving one still open', async ({ recordPage }) => {
		await recordPage.goTo('/blocking-element/blocking-element-span.ejs')

		await recordPage.locator('#btnThreeSpinnersTwoRemoved').click()

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'blockingElement').length === 2)

		const blockingElementSpans = recordPage.receivedSpans.filter((span) => span.name === 'blockingElement')
		expect(blockingElementSpans).toHaveLength(2)

		const earlySpan = blockingElementSpans.find(
			(span) => span.attributes[RumSemConv.BROWSER_ELEMENT_ID] === 'spinner-early',
		)
		const lateSpan = blockingElementSpans.find(
			(span) => span.attributes[RumSemConv.BROWSER_ELEMENT_ID] === 'spinner-late',
		)
		expect(earlySpan).toBeDefined()
		expect(lateSpan).toBeDefined()
		expect(earlySpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_SELECTOR, '.global-spinner')
		expect(earlySpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_COMPLETION, 'completed')
		expect(lateSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_SELECTOR, '.global-spinner')
		expect(lateSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_COMPLETION, 'completed')

		// spinner-late stayed visible longer than spinner-early (300ms vs 100ms removal delay).
		expect(hrTimeToMicroseconds(lateSpan!.duration)).toBeGreaterThan(hrTimeToMicroseconds(earlySpan!.duration))

		// spinner-open-ended never gets removed, so its span never ends/exports.
		const openEndedSpan = blockingElementSpans.find(
			(span) => span.attributes[RumSemConv.BROWSER_ELEMENT_ID] === 'spinner-open-ended',
		)
		expect(openEndedSpan).toBeUndefined()
	})

	test('emits exactly one span for an element matching two configured selectors', async ({ recordPage }) => {
		await recordPage.goTo('/blocking-element/blocking-element-span.ejs')

		await recordPage.locator('#btnMultiSelectorSpinner').click()

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'blockingElement').length === 1)

		const blockingElementSpans = recordPage.receivedSpans.filter((span) => span.name === 'blockingElement')
		expect(blockingElementSpans).toHaveLength(1)
		expect(blockingElementSpans[0]).toHaveSpanAttribute(
			RumSemConv.BROWSER_ELEMENT_SELECTOR,
			'.global-spinner,[data-loading]',
		)
		expect(blockingElementSpans[0]).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_ID, 'spinner-multi-selector')
		expect(blockingElementSpans[0]).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_COMPLETION, 'completed')
	})

	test('emits spans via the navigationMetrics.blockingSelectors fallback with default blockingElement config', async ({
		recordPage,
	}) => {
		await recordPage.goTo('/blocking-element/blocking-element-span.ejs')

		await recordPage.locator('#btnTwoSpinnersOneRemoved').click()

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'blockingElement').length === 1)

		const blockingElementSpans = recordPage.receivedSpans.filter((span) => span.name === 'blockingElement')
		expect(blockingElementSpans).toHaveLength(1)
		expect(blockingElementSpans[0]).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_SELECTOR, '.global-spinner')
	})

	test('emits no spans when instrumentations.blockingElement is disabled, independent of navigationMetrics', async ({
		recordPage,
	}) => {
		await recordPage.goTo('/blocking-element/blocking-element-span.ejs?disableInstrumentation=blockingElement')

		await recordPage.locator('#btnTwoSpinnersOneRemoved').click()

		// Give the (disabled) instrumentation the same window it would need to emit a span.
		await recordPage.waitForTimeoutAndFlushData(500)

		const blockingElementSpans = recordPage.receivedSpans.filter((span) => span.name === 'blockingElement')
		expect(blockingElementSpans).toHaveLength(0)
	})

	test('PCT and blockingElement both react to the same spinner through the shared visibility observer', async ({
		recordPage,
	}) => {
		await recordPage.goTo('/blocking-element/blocking-element-span.ejs')

		await recordPage.locator('#btnNavigateWithSpinner').click()

		await recordPage.waitForSpans(
			(spans) =>
				spans.filter((span) => span.name === 'routeChange').length === 1 &&
				spans.filter((span) => span.name === 'blockingElement').length === 1,
		)

		// PCT (LoadingElementMonitor, via NavigationMetricsManager) waited on the same spinner...
		const routeChangeSpan = recordPage.receivedSpans.find((span) => span.name === 'routeChange')
		expect(routeChangeSpan).toBeDefined()
		expectBrowserNavigationAttributes(routeChangeSpan!, {
			detectedResourceCount: 1,
			quietTimerResetCount: 1,
			status: 'completed',
		})
		const lastLoadedResources = JSON.parse(
			String(routeChangeSpan!.attributes[BROWSER_NAVIGATION_ATTRIBUTES.lastLoadedResources]),
		) as Array<{ duration: number; monitorType: string; url: string }>
		expect(lastLoadedResources).toHaveLength(1)
		expect(lastLoadedResources[0].monitorType).toBe('elements')
		expect(lastLoadedResources[0].url).toBe('element:.global-spinner')

		// ...and blockingElement (SplunkBlockingElementInstrumentation) independently produced its
		// own span for the exact same element, both fed by one shared MutationObserver scan.
		const blockingElementSpan = recordPage.receivedSpans.find((span) => span.name === 'blockingElement')
		expect(blockingElementSpan).toBeDefined()
		expect(blockingElementSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_ID, 'spinner-shared-observer')
		expect(blockingElementSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_SELECTOR, '.global-spinner')
		expect(blockingElementSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_COMPLETION, 'completed')
	})

	test('applies a urlOverride blocking selector after a route change', async ({ recordPage }) => {
		await recordPage.goTo('/blocking-element/blocking-element-span.ejs')

		await recordPage.locator('#btnNavigateToOverridePage').click()

		await recordPage.waitForSpans((spans) => spans.filter((item) => item.name === 'blockingElement').length === 1)

		const blockingElementSpans = recordPage.receivedSpans.filter((item) => item.name === 'blockingElement')
		expect(blockingElementSpans).toHaveLength(1)

		// The base-config spinner (matches .global-spinner, not .override-spinner) never gets a span,
		// since the urlOverride resolved for #override-page only tracks .override-spinner.
		const [span] = blockingElementSpans
		expect(span).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_ID, 'spinner-override-page')
		expect(span).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_SELECTOR, '.override-spinner')
	})

	test('interrupts an open span as completion="visibility_hidden" on tab hide, then reopens it on tab show', async ({
		recordPage,
	}) => {
		// The exporter switches to navigator.sendBeacon() while document.hidden is true (see
		// otlp.ts), and Playwright's page.route() network interception (mockNetwork()/receivedSpans)
		// doesn't reliably observe sendBeacon() calls in WebKit — so this test captures the beacon
		// payload directly at the JS call site instead. Must be called before goTo().
		await recordPage.captureSendBeacon()
		await recordPage.goTo('/blocking-element/blocking-element-span.ejs')

		await recordPage.locator('#btnPersistentSpinner').click()
		// The spinner never auto-removes, so nothing exports until the tab hides — give the debounced
		// MutationObserver scan time to register it as tracked first.
		await recordPage.waitForTimeout(500)

		await recordPage.changeVisibilityInTab('hidden')
		await recordPage.waitForTimeout(500)
		await recordPage.collectCapturedBeaconSpans()

		const hiddenSpan = recordPage.receivedBeaconSpans.find((item) => item.name === 'blockingElement')
		expect(hiddenSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_ID, 'spinner-persistent')
		expect(hiddenSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_COMPLETION, 'visibility_hidden')

		// The spinner never left the DOM, so returning to visible resyncs and reopens a fresh span for
		// it — confirmed by hiding again and observing a second, independent span.
		recordPage.receivedBeaconSpans = []
		await recordPage.changeVisibilityInTab('visible')
		await recordPage.waitForTimeout(500)

		await recordPage.changeVisibilityInTab('hidden')
		await recordPage.waitForTimeout(500)
		await recordPage.collectCapturedBeaconSpans()

		const secondHiddenSpan = recordPage.receivedBeaconSpans.find((item) => item.name === 'blockingElement')
		expect(secondHiddenSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_ID, 'spinner-persistent')
		expect(secondHiddenSpan).toHaveSpanAttribute(RumSemConv.BROWSER_ELEMENT_COMPLETION, 'visibility_hidden')
	})
})
