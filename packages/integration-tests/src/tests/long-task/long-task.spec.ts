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
import { hrTimeToMilliseconds } from '@opentelemetry/core'
import { expect } from '@playwright/test'

import { expectDefined, test } from '../../utils/test'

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
			expect(span).toHaveSpanAttribute('component', 'splunk-longtask')
			expect(span).toHaveSpanAttribute('longtask.entry_type', 'longtask')
			expect(span).toHaveSpanAttribute('longtask.attribution.name', 'unknown')
			expect(span).toHaveSpanAttribute('longtask.attribution.entry_type', 'taskattribution')
			expect(span).toHaveSpanAttribute('longtask.attribution.start_time', 0)
			expect(span).toHaveSpanAttribute('longtask.attribution.duration', 0)
			expect(span).toHaveSpanAttribute('longtask.attribution.container_type', 'window')
			expect(span).toHaveSpanAttribute('longtask.attribution.container_src', '')
			expect(span).toHaveSpanAttribute('longtask.attribution.container_id', '')
			expect(span).toHaveSpanAttribute('longtask.attribution.container_name', '')

			expect(['self', 'unknown'].includes(String(span.attributes['longtask.name']))).toBeTruthy()

			const longTaskSpanDuration = Number.parseFloat(String(span.attributes['longtask.duration']))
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
		const initializedAt = await recordPage.evaluate(
			() => (window as Window & { bufferedScenarioReady?: Promise<number> }).bufferedScenarioReady,
		)
		expectDefined(initializedAt)

		await recordPage.waitForSpans((spans) =>
			spans.some((span) => span.name === 'longtask' && hrTimeToMilliseconds(span.startTime) < initializedAt),
		)
		const bufferedSpan = recordPage.receivedSpans.find(
			(span) => span.name === 'longtask' && hrTimeToMilliseconds(span.startTime) < initializedAt,
		)
		expectDefined(bufferedSpan)
		const longTaskSpanDuration = Number.parseFloat(String(bufferedSpan.attributes['longtask.duration']))
		expect(bufferedSpan).toHaveSpanDuration(longTaskSpanDuration * 1000)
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
