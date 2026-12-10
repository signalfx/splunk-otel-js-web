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

import { addHrTimes, millisToHrTime } from '@opentelemetry/core'
import * as OtelSemConv from '@opentelemetry/semantic-conventions'
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import { expect } from '@playwright/test'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import type { ExportedTestSpan } from '@test-utils/test-span.js'

import { RecordPage } from '../../pages/record-page'
import { expectDefined, test } from '../../utils/test'

const ATTRIBUTION_TAGS = [
	RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_HEIGHT,
	RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_WIDTH,
	RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_X,
	RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_Y,
	RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_HEIGHT,
	RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_WIDTH,
	RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_X,
	RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_Y,
	RumSemConv.CLS_LARGEST_SHIFT_TARGET,
	RumSemConv.CLS_LARGEST_SHIFT_TIME,
	RumSemConv.CLS_LARGEST_SHIFT_VALUE,
	RumSemConv.CLS_LOAD_STATE,
	RumSemConv.FCP_FIRST_BYTE_TO_FCP,
	RumSemConv.FCP_LOAD_STATE,
	RumSemConv.FCP_TIME_TO_FIRST_BYTE,
	OtelIncubatingSemConv.ATTR_HTTP_RESPONSE_BODY_SIZE,
	RumSemConv.HTTP_RESPONSE_BODY_UNCOMPRESSED_SIZE,
	OtelSemConv.ATTR_HTTP_RESPONSE_STATUS_CODE,
	RumSemConv.INP_INPUT_DELAY,
	RumSemConv.INP_INTERACTION_TARGET,
	RumSemConv.INP_INTERACTION_TIME,
	RumSemConv.INP_INTERACTION_TYPE,
	RumSemConv.INP_LOAD_STATE,
	RumSemConv.INP_LONGEST_SCRIPT_DURATION,
	RumSemConv.INP_LONGEST_SCRIPT_EXECUTION_START,
	RumSemConv.INP_LONGEST_SCRIPT_INVOKER,
	RumSemConv.INP_LONGEST_SCRIPT_INVOKER_TYPE,
	RumSemConv.INP_LONGEST_SCRIPT_INTERSECTING_DURATION,
	RumSemConv.INP_LONGEST_SCRIPT_PAUSE_DURATION,
	RumSemConv.INP_LONGEST_SCRIPT_SOURCE_CHAR_POSITION,
	RumSemConv.INP_LONGEST_SCRIPT_SOURCE_FUNCTION_NAME,
	RumSemConv.INP_LONGEST_SCRIPT_SOURCE_URL,
	RumSemConv.INP_LONGEST_SCRIPT_START_TIME,
	RumSemConv.INP_LONGEST_SCRIPT_SUBPART,
	RumSemConv.INP_LONGEST_SCRIPT_WINDOW_ATTRIBUTION,
	RumSemConv.INP_NEXT_PAINT_TIME,
	RumSemConv.INP_PRESENTATION_DELAY,
	RumSemConv.INP_PROCESSING_DURATION,
	RumSemConv.INP_TOTAL_PAINT_DURATION,
	RumSemConv.INP_TOTAL_SCRIPT_DURATION,
	RumSemConv.INP_TOTAL_STYLE_AND_LAYOUT_DURATION,
	RumSemConv.INP_TOTAL_UNATTRIBUTED_DURATION,
	RumSemConv.LCP_ELEMENT_RENDER_DELAY,
	RumSemConv.LCP_RESOURCE_LOAD_DELAY,
	RumSemConv.LCP_RESOURCE_LOAD_DURATION,
	RumSemConv.LCP_RESOURCE_INITIATOR_TYPE,
	RumSemConv.LCP_RESOURCE_TRANSFER_SIZE,
	RumSemConv.LCP_TARGET,
	RumSemConv.LCP_TIME_TO_FIRST_BYTE,
	RumSemConv.LCP_URL,
	OtelSemConv.ATTR_NETWORK_PROTOCOL_NAME,
	RumSemConv.TTFB_CACHE_DURATION,
	RumSemConv.TTFB_CONNECTION_DURATION,
	RumSemConv.TTFB_DNS_DURATION,
	RumSemConv.TTFB_REQUEST_DURATION,
	RumSemConv.TTFB_WAITING_DURATION,
] as const

const SHARED_WEBVITALS_TAGS = [
	RumSemConv.WEBVITALS_DELTA,
	RumSemConv.WEBVITALS_METRIC_ID,
	RumSemConv.WEBVITALS_NAVIGATION_TYPE,
] as const

type WebVitalsMetricName = 'cls' | 'fcp' | 'inp' | 'lcp' | 'ttfb'

const DEFAULT_WEB_VITALS: WebVitalsMetricName[] = ['cls', 'inp', 'lcp']

const expectNumericTag = (span: ExportedTestSpan, name: string): void => {
	const value = span.attributes[name]
	expect(value, `expected attribute "${name}" to be defined`).toBeDefined()
	expect(Number.isFinite(Number.parseFloat(String(value))), `expected attribute "${name}" to be numeric`).toBeTruthy()
}

const expectStringTag = (span: ExportedTestSpan, name: string): void => {
	expect(typeof span.attributes[name], `expected attribute "${name}" to be a string`).toBe('string')
}

const expectNoLegacyAttributionTags = (span: ExportedTestSpan): void => {
	const hasLegacy = Object.keys(span.attributes).some((key) => key.includes('.attribution.'))
	expect(hasLegacy).toBeFalsy()
}

const expectNoAttributionTags = (span: ExportedTestSpan): void => {
	expectNoLegacyAttributionTags(span)
	for (const name of ATTRIBUTION_TAGS) {
		expect(span.attributes[name], `${name} should not be emitted`).toBeUndefined()
	}

	for (const name of SHARED_WEBVITALS_TAGS) {
		expect(span.attributes[name], `${name} should not be emitted`).toBeUndefined()
	}
}

const expectSharedWebVitalsTags = (span: ExportedTestSpan): void => {
	expectStringTag(span, RumSemConv.WEBVITALS_METRIC_ID)
	expectNumericTag(span, RumSemConv.WEBVITALS_DELTA)
	expectStringTag(span, RumSemConv.WEBVITALS_NAVIGATION_TYPE)
}

const expectSafeTarget = (target: unknown): void => {
	if (target === undefined) {
		return
	}

	expect(typeof target).toBe('string')
	expect(target).not.toContain('#clicky')
	expect(target).not.toContain('#shift')
}

const waitForTwoAnimationFrames = (): Promise<void> =>
	new Promise((resolve) => {
		requestAnimationFrame(() => {
			requestAnimationFrame(() => {
				resolve()
			})
		})
	})

async function collectWebVitals(
	recordPage: RecordPage,
	url: string,
	expectedMetrics: WebVitalsMetricName[] = DEFAULT_WEB_VITALS,
): Promise<void> {
	await recordPage.goTo(url)
	await expect(recordPage.locator('#shift')).toBeAttached()
	await recordPage.evaluate(waitForTwoAnimationFrames)

	await recordPage.locator('#clicky').click()
	await expect(recordPage.locator('#p2')).toBeAttached()
	await recordPage.evaluate(waitForTwoAnimationFrames)

	// webvitals library won't send the cls unless a visibility change happens, so
	// force a fake one
	await recordPage.changeVisibilityInTab('hidden')
	try {
		await recordPage.waitForSpans((spans) =>
			expectedMetrics.every((name) => spans.some((span) => span.attributes[name] !== undefined)),
		)
	} catch {
		const receivedMetrics = recordPage.receivedSpans.flatMap((span) =>
			expectedMetrics.filter((name) => span.attributes[name] !== undefined),
		)

		throw new Error(`Timed out waiting for webvitals metrics. Received: ${receivedMetrics.join(', ')}`)
	}
}

function getMetricSpans(recordPage: RecordPage, name: string) {
	return recordPage.receivedSpans.filter((span) => span.attributes[name] !== undefined)
}

function expectSingleMetricSpan(recordPage: RecordPage, name: string) {
	const spans = getMetricSpans(recordPage, name)
	expect(spans).toHaveLength(1)
	const span = spans[0]
	expectDefined(span)
	expect(span.name).toBe('webvitals')
	expectNumericTag(span, name)
	return span
}

test.describe('web vitals', () => {
	test('web vitals spans', async ({ browserName, recordPage }) => {
		// TODO: Investigate why this test is disabled on webkit and firefox
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		await collectWebVitals(recordPage, '/webvitals/webvitals.ejs')

		const lcp = expectSingleMetricSpan(recordPage, 'lcp')
		expectNoAttributionTags(lcp)

		const cls = expectSingleMetricSpan(recordPage, 'cls')
		expectNoAttributionTags(cls)

		const inp = expectSingleMetricSpan(recordPage, 'inp')
		expectNoAttributionTags(inp)

		expect(getMetricSpans(recordPage, 'fcp')).toHaveLength(0)
		expect(getMetricSpans(recordPage, 'ttfb')).toHaveLength(0)

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('web vitals attribution attributes require experimental attribution', async ({ browserName, recordPage }) => {
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		await collectWebVitals(recordPage, '/webvitals/webvitals-attribution.ejs')

		const lcp = expectSingleMetricSpan(recordPage, 'lcp')
		expectNoLegacyAttributionTags(lcp)
		expectSharedWebVitalsTags(lcp)
		expectSafeTarget(lcp.attributes[RumSemConv.LCP_TARGET])
		expectNumericTag(lcp, RumSemConv.LCP_TIME_TO_FIRST_BYTE)
		expectNumericTag(lcp, RumSemConv.LCP_RESOURCE_LOAD_DELAY)
		expectNumericTag(lcp, RumSemConv.LCP_RESOURCE_LOAD_DURATION)
		expectNumericTag(lcp, RumSemConv.LCP_ELEMENT_RENDER_DELAY)

		const cls = expectSingleMetricSpan(recordPage, 'cls')
		expectNoLegacyAttributionTags(cls)
		expectSharedWebVitalsTags(cls)
		expectSafeTarget(cls.attributes[RumSemConv.CLS_LARGEST_SHIFT_TARGET])
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_TIME)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_VALUE)
		expectStringTag(cls, RumSemConv.CLS_LOAD_STATE)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_X)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_Y)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_WIDTH)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_HEIGHT)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_X)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_Y)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_WIDTH)
		expectNumericTag(cls, RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_HEIGHT)

		const inp = expectSingleMetricSpan(recordPage, 'inp')
		expectNoLegacyAttributionTags(inp)
		expectSharedWebVitalsTags(inp)
		expectSafeTarget(inp.attributes[RumSemConv.INP_INTERACTION_TARGET])
		expectNumericTag(inp, RumSemConv.INP_INTERACTION_TIME)
		expectStringTag(inp, RumSemConv.INP_INTERACTION_TYPE)
		expectNumericTag(inp, RumSemConv.INP_NEXT_PAINT_TIME)
		expectNumericTag(inp, RumSemConv.INP_INPUT_DELAY)
		expectNumericTag(inp, RumSemConv.INP_PROCESSING_DURATION)
		expectNumericTag(inp, RumSemConv.INP_PRESENTATION_DELAY)
		expectStringTag(inp, RumSemConv.INP_LOAD_STATE)
		if (inp.attributes[RumSemConv.INP_LONGEST_SCRIPT_SOURCE_URL] !== undefined) {
			expectNumericTag(inp, RumSemConv.INP_LONGEST_SCRIPT_DURATION)
			expectNumericTag(inp, RumSemConv.INP_LONGEST_SCRIPT_EXECUTION_START)
			expectStringTag(inp, RumSemConv.INP_LONGEST_SCRIPT_INVOKER)
			expectStringTag(inp, RumSemConv.INP_LONGEST_SCRIPT_INVOKER_TYPE)
			expectNumericTag(inp, RumSemConv.INP_LONGEST_SCRIPT_PAUSE_DURATION)
			expectNumericTag(inp, RumSemConv.INP_LONGEST_SCRIPT_SOURCE_CHAR_POSITION)
			expectStringTag(inp, RumSemConv.INP_LONGEST_SCRIPT_SOURCE_FUNCTION_NAME)
			expectStringTag(inp, RumSemConv.INP_LONGEST_SCRIPT_SOURCE_URL)
			expectNumericTag(inp, RumSemConv.INP_LONGEST_SCRIPT_START_TIME)
		}

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('experimental FCP and TTFB emit only when opted in without attribution by default', async ({
		browserName,
		recordPage,
	}) => {
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		await collectWebVitals(recordPage, '/webvitals/webvitals-experimental.ejs', [
			...DEFAULT_WEB_VITALS,
			'fcp',
			'ttfb',
		])

		const fcp = expectSingleMetricSpan(recordPage, 'fcp')
		expectNoAttributionTags(fcp)

		const ttfb = expectSingleMetricSpan(recordPage, 'ttfb')
		expectNoAttributionTags(ttfb)

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('experimental FCP and TTFB attribution requires experimental attribution', async ({
		browserName,
		recordPage,
	}) => {
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		await collectWebVitals(recordPage, '/webvitals/webvitals-experimental-attribution.ejs', [
			...DEFAULT_WEB_VITALS,
			'fcp',
			'ttfb',
		])

		const fcp = expectSingleMetricSpan(recordPage, 'fcp')
		expectNoLegacyAttributionTags(fcp)
		expectSharedWebVitalsTags(fcp)
		expectNumericTag(fcp, RumSemConv.FCP_TIME_TO_FIRST_BYTE)
		expectNumericTag(fcp, RumSemConv.FCP_FIRST_BYTE_TO_FCP)
		expectStringTag(fcp, RumSemConv.FCP_LOAD_STATE)

		const ttfb = expectSingleMetricSpan(recordPage, 'ttfb')
		expectNoLegacyAttributionTags(ttfb)
		expectSharedWebVitalsTags(ttfb)
		expectNumericTag(ttfb, RumSemConv.TTFB_WAITING_DURATION)
		expectNumericTag(ttfb, RumSemConv.TTFB_CACHE_DURATION)
		expectNumericTag(ttfb, RumSemConv.TTFB_DNS_DURATION)
		expectNumericTag(ttfb, RumSemConv.TTFB_CONNECTION_DURATION)
		expectNumericTag(ttfb, RumSemConv.TTFB_REQUEST_DURATION)

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('webvitals span inherits documentLoad startTime and URL before documentLoad span ends', async ({
		browserName,
		recordPage,
	}) => {
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		const docLoadUrl = 'http://localhost:3000/webvitals/webvitals.ejs'

		await recordPage.goTo('/webvitals/webvitals.ejs')
		await expect(recordPage.locator('#shift')).toBeAttached()
		await recordPage.evaluate(waitForTwoAnimationFrames)

		await recordPage.evaluate(() => {
			history.pushState({}, '', '/spa-navigated-away')
		})

		await recordPage.locator('#clicky').click()
		await expect(recordPage.locator('#p2')).toBeAttached()

		await recordPage.changeVisibilityInTab('hidden')
		await recordPage.waitForSpans((spans) => spans.some((span) => span.attributes[RumSemConv.LCP] !== undefined))

		const webvitalsSpan = recordPage.receivedSpans.find((span) => span.attributes[RumSemConv.LCP] !== undefined)
		const docLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'documentLoad')

		expectDefined(webvitalsSpan)
		expectDefined(docLoadSpan)

		const expectedStartTime = addHrTimes(docLoadSpan.startTime, millisToHrTime(1))
		expect(webvitalsSpan.startTime).toEqual(expectedStartTime)
		expect(webvitalsSpan.attributes[RumSemConv.LOCATION_HREF]).toBe(docLoadUrl)
	})

	test('webvitals - specific metrics disabled', async ({ browserName, recordPage }) => {
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		await recordPage.goTo('/webvitals/webvitals-specific-disabled.ejs')

		await recordPage.locator('#clicky').click()
		await expect(recordPage.locator('#p2')).toBeAttached()

		// webvitals library won't send the cls unless a visibility change happens, so
		// force a fake one
		await recordPage.changeVisibilityInTab('hidden')
		await recordPage.waitForTimeoutAndFlushData(1000)

		const lcp = recordPage.receivedSpans.filter((span) => span.attributes[RumSemConv.LCP] !== undefined)
		const cls = recordPage.receivedSpans.filter((span) => span.attributes[RumSemConv.CLS] !== undefined)
		const webVitalsSpans = recordPage.receivedSpans.filter((span) => span.name === 'webvitals')

		expect(lcp).toHaveLength(0)
		expect(cls).toHaveLength(0)
		for (const span of webVitalsSpans) {
			expectNoAttributionTags(span)
		}

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})
})
