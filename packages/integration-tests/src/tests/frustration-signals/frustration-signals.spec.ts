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

import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import { expect } from '@playwright/test'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import type { ExportedTestSpan } from '@test-utils/test-span.js'

import { RecordPage } from '../../pages/record-page'
import { test } from '../../utils/test'

const errorClickFilter = (span: ExportedTestSpan) =>
	span.name === 'frustration' &&
	span.attributes[RumSemConv.FRUSTRATION_TYPE] === 'error' &&
	span.attributes[RumSemConv.INTERACTION_TYPE] === 'click'

const deadClickFilter = (span: ExportedTestSpan) =>
	span.name === 'frustration' &&
	span.attributes[RumSemConv.FRUSTRATION_TYPE] === 'dead' &&
	span.attributes[RumSemConv.INTERACTION_TYPE] === 'click'

const thrashedCursorFilter = (span: ExportedTestSpan) =>
	span.name === 'frustration' &&
	span.attributes[RumSemConv.FRUSTRATION_TYPE] === 'thrash' &&
	span.attributes[RumSemConv.INTERACTION_TYPE] === 'cursor'

test.describe('Frustration signals', () => {
	test.describe('Rage clicks', () => {
		test('Rage clicks disabled', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/rage-click-disabled.ejs')
			await makeClicks(recordPage)

			await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'click').length === 8)

			expect(
				recordPage.receivedSpans.filter(
					(span) =>
						span.name === 'frustration' &&
						span.attributes[RumSemConv.FRUSTRATION_TYPE] === 'rage' &&
						span.attributes[RumSemConv.INTERACTION_TYPE] === 'click',
				),
			).toHaveLength(0)
			expect(recordPage.receivedSpans.filter(({ name }) => name === 'click')).toHaveLength(8)
		})

		test('Rage clicks default settings', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/rage-click.ejs')
			await makeClicks(recordPage)

			await recordPage.waitForSpans(
				(spans) =>
					spans.filter(
						(span) =>
							span.name === 'frustration' &&
							span.attributes[RumSemConv.FRUSTRATION_TYPE] === 'rage' &&
							span.attributes[RumSemConv.INTERACTION_TYPE] === 'click',
					).length === 2 && spans.filter((span) => span.name === 'click').length === 8,
			)

			const rageClickSpans = recordPage.receivedSpans.filter(
				(span) =>
					span.name === 'frustration' &&
					span.attributes[RumSemConv.FRUSTRATION_TYPE] === 'rage' &&
					span.attributes[RumSemConv.INTERACTION_TYPE] === 'click',
			)

			expect(rageClickSpans).toHaveLength(2) // h1 and #no-rage
			expect(rageClickSpans[0]).toHaveSpanDuration(0)

			expect(recordPage.receivedSpans.filter(({ name }) => name === 'click')).toHaveLength(8)
		})

		test('Rage clicks modified settings', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/rage-click-modified.ejs')
			await makeClicks(recordPage)

			await recordPage.waitForSpans((spans) =>
				spans.some(
					(span) =>
						span.name === 'frustration' &&
						span.attributes[RumSemConv.FRUSTRATION_TYPE] === 'rage' &&
						span.attributes[RumSemConv.INTERACTION_TYPE] === 'click' &&
						span.attributes[RumSemConv.TARGET_XPATH] === '//html/body/h1',
				),
			)
			await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'click').length === 8)

			const rageClickSpans = recordPage.receivedSpans.filter(
				(span) =>
					span.name === 'frustration' &&
					span.attributes[RumSemConv.FRUSTRATION_TYPE] === 'rage' &&
					span.attributes[RumSemConv.INTERACTION_TYPE] === 'click',
			)

			expect(rageClickSpans).toHaveLength(1) // just h1
			expect(rageClickSpans[0]).toHaveSpanDuration(0)

			expect(recordPage.receivedSpans.filter(({ name }) => name === 'click')).toHaveLength(8)
		})
	})

	test.describe('Error clicks', () => {
		test('Error click disabled', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/error-click-disabled.ejs')

			await recordPage.locator('#btn-sync-error').click()
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(errorClickFilter)).toHaveLength(0)
		})

		test('Error click detects async error after click', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/error-click.ejs')

			await recordPage.locator('#btn-async-error').click()

			await recordPage.waitForSpans((spans) => spans.some(errorClickFilter))

			const errorClickSpans = recordPage.receivedSpans.filter(errorClickFilter)

			expect(errorClickSpans).toHaveLength(1)
			expect(errorClickSpans[0]).toHaveSpanDurationGreaterThanOrEqual(0)
			expect(errorClickSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'user-interaction')
			expect(errorClickSpans[0]).toHaveSpanAttribute(
				OtelIncubatingSemConv.ATTR_ERROR_MESSAGE,
				'async error from click',
			)
			expect(errorClickSpans[0]).toHaveSpanAttribute(RumSemConv.ERROR_OBJECT, 'ReferenceError')
			expect(errorClickSpans[0]).toHaveSpanAttribute(RumSemConv.ERROR_SOURCE, 'onerror')
			expect(errorClickSpans[0]).toHaveSpanAttribute(RumSemConv.TARGET_XPATH)
			expect(errorClickSpans[0]).toHaveSpanAttribute(RumSemConv.ERROR_SPAN_ID)
			expect(errorClickSpans[0]).toNotHaveSpanAttribute('error.trace_id')
		})

		test('Error click does not trigger for clicks without errors', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/error-click.ejs')

			await recordPage.locator('#btn-no-error').click()
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(errorClickFilter)).toHaveLength(0)
		})

		test('Error click detects console.error after click', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/error-click-console-error.ejs')

			await recordPage.locator('#btn-console-error').click()

			await recordPage.waitForSpans((spans) => spans.some(errorClickFilter))

			const errorClickSpans = recordPage.receivedSpans.filter(errorClickFilter)

			expect(errorClickSpans).toHaveLength(1)
			expect(errorClickSpans[0]).toHaveSpanAttribute(
				OtelIncubatingSemConv.ATTR_ERROR_MESSAGE,
				'console error from click',
			)
			expect(errorClickSpans[0]).toHaveSpanAttribute(RumSemConv.ERROR_SOURCE, 'console.error')
		})
	})

	test.describe('Dead clicks', () => {
		test('Dead click disabled', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click-disabled.ejs')

			await recordPage.locator('#btn-dead').click()
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(deadClickFilter)).toHaveLength(0)
		})

		test('Dead click detects click on button with no response', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click.ejs')

			await recordPage.locator('#btn-dead').click()

			await recordPage.waitForSpans((spans) => spans.some(deadClickFilter))

			const deadClickSpans = recordPage.receivedSpans.filter(deadClickFilter)

			expect(deadClickSpans).toHaveLength(1)
			expect(deadClickSpans[0]).toHaveSpanDurationGreaterThanOrEqual(0)
			expect(deadClickSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'user-interaction')
			expect(deadClickSpans[0]).toHaveSpanAttribute(RumSemConv.TARGET_XPATH)
			expect(deadClickSpans[0]).toHaveSpanAttribute(RumSemConv.CLICK_SPAN_ID)
		})

		test('Dead click detects click on link with no response', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click.ejs')

			await recordPage.locator('#link-dead').click()

			await recordPage.waitForSpans((spans) => spans.some(deadClickFilter))

			const deadClickSpans = recordPage.receivedSpans.filter(deadClickFilter)

			expect(deadClickSpans).toHaveLength(1)
			expect(deadClickSpans[0]).toHaveSpanAttribute(RumSemConv.TARGET_XPATH)
		})

		test('Dead click does not trigger when DOM mutation occurs', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click.ejs')

			await recordPage.locator('#btn-mutation').click()
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(deadClickFilter)).toHaveLength(0)
		})

		test('Dead click does not trigger when fetch occurs', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click.ejs')

			await recordPage.locator('#btn-fetch').click()
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(deadClickFilter)).toHaveLength(0)
		})

		test('Dead click does not trigger for non-interactive elements', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click.ejs')

			await recordPage.locator('#non-interactive').click()
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(deadClickFilter)).toHaveLength(0)
		})

		test('Dead click detects click on element matching configured interactive selector', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click-interactive-selectors.ejs')

			await recordPage.locator('#custom-dead').click()

			await recordPage.waitForSpans((spans) => spans.some(deadClickFilter))

			const deadClickSpans = recordPage.receivedSpans.filter(deadClickFilter)

			expect(deadClickSpans).toHaveLength(1)
			expect(deadClickSpans[0]).toHaveSpanAttribute(RumSemConv.TARGET_XPATH)
		})

		test('Dead click detects click on element with role=button', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click.ejs')

			await recordPage.locator('#role-button-dead').click()

			await recordPage.waitForSpans((spans) => spans.some(deadClickFilter))

			const deadClickSpans = recordPage.receivedSpans.filter(deadClickFilter)

			expect(deadClickSpans).toHaveLength(1)
			expect(deadClickSpans[0]).toHaveSpanAttribute(RumSemConv.TARGET_XPATH)
		})

		test('Dead click does not trigger for anchor with href', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/dead-click.ejs')

			await recordPage.locator('#link-with-href').click()
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(deadClickFilter)).toHaveLength(0)
		})
	})

	test.describe('Thrashed cursor', () => {
		test('detects erratic mouse movement and emits span with correct attributes', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/thrashed-cursor.ejs')
			await simulateThrashedCursor(recordPage)

			await recordPage.waitForSpans((spans) => spans.some(thrashedCursorFilter))

			const thrashSpans = recordPage.receivedSpans.filter(thrashedCursorFilter)

			expect(thrashSpans.length).toBeGreaterThanOrEqual(1)
			expect(thrashSpans[0]).toHaveSpanDurationGreaterThan(0)
			expect(thrashSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'user-interaction')
			expect(thrashSpans[0]).toHaveSpanAttribute(RumSemConv.THRASHING_SCORE)
		})

		test('does not emit spans when explicitly disabled', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/thrashed-cursor-disabled.ejs')
			await simulateThrashedCursor(recordPage)
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(thrashedCursorFilter)).toHaveLength(0)
		})

		test('does not emit spans when URL matches ignoreUrls', async ({ recordPage }) => {
			await recordPage.goTo('/frustration-signals/thrashed-cursor-ignore-urls.ejs')
			await simulateThrashedCursor(recordPage)
			await recordPage.waitForTimeoutAndFlushData(2000)

			expect(recordPage.receivedSpans.filter(thrashedCursorFilter)).toHaveLength(0)
		})
	})
})

async function makeClicks(recordPage: RecordPage) {
	await recordPage.evaluate(() => document.addEventListener('click', () => {}))

	await recordPage.locator('#no-rage').click()
	await recordPage.locator('#no-rage').click()
	await recordPage.locator('#no-rage').click()
	await recordPage.locator('#no-rage').click()
	await recordPage.locator('h1').click()
	await recordPage.locator('h1').click()
	await recordPage.locator('h1').click()
	await recordPage.locator('h1').click()
}

async function simulateThrashedCursor(recordPage: RecordPage) {
	await recordPage.evaluate(async () => {
		const moves: Array<{ x: number; y: number }> = []

		for (let i = 0; i < 20; i++) {
			moves.push({
				x: i % 2 === 0 ? 280 : 120,
				y: 200,
			})
		}

		for (const { x, y } of moves) {
			document.dispatchEvent(
				new MouseEvent('mousemove', {
					bubbles: true,
					clientX: x,
					clientY: y,
				}),
			)
			await new Promise((r) => setTimeout(r, 40))
		}
	})
}
