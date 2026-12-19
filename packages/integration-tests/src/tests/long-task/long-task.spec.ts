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

import { expect } from '@playwright/test'
import * as RumSemConv from '@splunk/rum-semantic-conventions'

import { test } from '../../utils/test'

test.describe('long task', () => {
	test('reports a long task', async ({ browserName, recordPage }) => {
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		await recordPage.goTo('/long-task/index.ejs')

		await recordPage.locator('#btnLongtask').click()

		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === 'longtask'))
		const longTaskSpans = recordPage.receivedSpans.filter((span) => span.name === 'longtask')

		// Browser may report additional longtasks from page initialization alongside the click-triggered one
		expect(longTaskSpans.length).toBeGreaterThanOrEqual(1)

		for (const span of longTaskSpans) {
			expect(span).toHaveSpanAttribute(RumSemConv.COMPONENT, 'splunk-longtask')
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ENTRY_TYPE, 'longtask')
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ATTRIBUTION_NAME, 'unknown')
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ATTRIBUTION_ENTRY_TYPE, 'taskattribution')
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ATTRIBUTION_START_TIME, 0)
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ATTRIBUTION_DURATION, 0)
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ATTRIBUTION_CONTAINER_TYPE, 'window')
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ATTRIBUTION_CONTAINER_SRC, '')
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ATTRIBUTION_CONTAINER_ID, '')
			expect(span).toHaveSpanAttribute(RumSemConv.LONGTASK_ATTRIBUTION_CONTAINER_NAME, '')

			expect(['self', 'unknown'].includes(String(span.attributes[RumSemConv.LONGTASK_NAME]))).toBeTruthy()

			const longTaskSpanDuration = Number.parseFloat(String(span.attributes[RumSemConv.LONGTASK_DURATION]))
			// Long Tasks API spec defines 50ms as the minimum threshold, so exactly 50 is valid
			expect(
				longTaskSpanDuration,
				`Duration (${longTaskSpanDuration}) must be at least 50ms by definition.`,
			).toBeGreaterThanOrEqual(50)
			expect(
				longTaskSpanDuration,
				`Duration (${longTaskSpanDuration}) must be less than 1s by definition.`,
			).toBeLessThan(1000)

			expect(span).toHaveSpanDuration(longTaskSpanDuration * 1000)
		}

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('reports buffered longtask', async ({ browserName, recordPage }) => {
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		await recordPage.goTo('/long-task/buffered.ejs')
		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === 'longtask'))
		const longTaskSpans = recordPage.receivedSpans.filter((span) => span.name === 'longtask')

		// Browser initialization may produce additional longtasks beyond the one explicitly generated in buffered.ejs
		expect(longTaskSpans.length).toBeGreaterThanOrEqual(1)
		const longTaskSpanDuration = Number.parseFloat(
			String(longTaskSpans[0].attributes[RumSemConv.LONGTASK_DURATION]),
		)
		expect(longTaskSpans[0]).toHaveSpanDuration(longTaskSpanDuration * 1000)
	})

	test('can be disabled', async ({ browserName, recordPage }) => {
		if (browserName === 'webkit' || browserName === 'firefox') {
			test.skip()
		}

		await recordPage.goTo('/long-task/index.ejs?disableInstrumentation=longtask')
		await recordPage.locator('#btnLongtask').click()

		await recordPage.waitForTimeoutAndFlushData(1000)

		const longTaskSpans = recordPage.receivedSpans.filter((span) => span.name === 'longtask')

		expect(longTaskSpans).toHaveLength(0)
	})
})
