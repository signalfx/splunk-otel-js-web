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

import { MAX_LOAF_SCRIPT_SUMMARIES } from '../../../../web/src/instrumentations/loaf/constants'
import { isLongAnimationFrameSupported } from '../../../../web/src/instrumentations/loaf/support'
import { RecordPage } from '../../pages/record-page'
import { test } from '../../utils/test'

const LOAF_SPAN_NAME = 'long-animation-frame'
const LONGTASK_SPAN_NAME = 'longtask'

test.describe('long animation frame', () => {
	test('reports a LoAF span with bounded script attribution', async ({ recordPage }) => {
		await skipIfLoafUnsupported(recordPage)

		await recordPage.goTo('/loaf/index.ejs')
		await recordPage.locator('#btnLoaf').click()
		await recordPage.waitForTestToFinish()
		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === LOAF_SPAN_NAME))

		const loafSpan = getLoafSpans(recordPage)[0]
		const attributes = loafSpan.attributes
		expect(loafSpan).toHaveSpanAttribute(RumSemConv.COMPONENT, 'splunk-loaf')
		expect(loafSpan).toHaveSpanAttribute(RumSemConv.LOAF_NAME, LOAF_SPAN_NAME)
		expect(loafSpan).toHaveSpanAttribute(RumSemConv.LOAF_ENTRY_TYPE, LOAF_SPAN_NAME)
		expect(loafSpan).toHaveNumericAttribute(RumSemConv.LOAF_DURATION)
		expect(loafSpan).toHaveNumericAttribute(RumSemConv.LOAF_BLOCKING_DURATION)
		expect(loafSpan).toHaveNumericAttribute(RumSemConv.LOAF_RENDER_START)
		expect(loafSpan).toHaveNumericAttribute(RumSemConv.LOAF_STYLE_AND_LAYOUT_START)
		expect(loafSpan).toHaveNumericAttribute(RumSemConv.LOAF_FIRST_UI_EVENT_TIMESTAMP)
		expect(loafSpan).toHaveNumericAttribute(RumSemConv.LOAF_ENTRY_START_TIME)
		expect(loafSpan).toHaveNumericAttribute(RumSemConv.LOAF_SCRIPT_COUNT)

		const duration = Number.parseFloat(String(attributes[RumSemConv.LOAF_DURATION]))
		const entryStartTime = Number.parseFloat(String(attributes[RumSemConv.LOAF_ENTRY_START_TIME]))
		const scriptCount = Number.parseFloat(String(attributes[RumSemConv.LOAF_SCRIPT_COUNT]))
		expect(scriptCount).toBeGreaterThan(0)
		const exportedScriptIndexes = getExportedScriptIndexes(attributes, scriptCount)
		expect(exportedScriptIndexes.length).toBeGreaterThan(0)
		expect(exportedScriptIndexes.length).toBeLessThanOrEqual(MAX_LOAF_SCRIPT_SUMMARIES)

		for (const index of exportedScriptIndexes) {
			expect(loafSpan).toHaveNumericAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].duration`)
			expect(loafSpan).toHaveNumericAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].execution_start`)
			expect(loafSpan).toHaveNumericAttribute(
				`${RumSemConv.LOAF_SCRIPT}[${index}].forced_style_and_layout_duration`,
			)
			expect(loafSpan).toHaveStringAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].invoker`)
			expect(loafSpan).toHaveStringAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].invoker_type`)
			expect(loafSpan).toHaveNumericAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].pause_duration`)
			expect(loafSpan).toHaveNumericAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].source_char_position`)
			expect(loafSpan).toHaveStringAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].source_url`)
			expect(loafSpan).toHaveStringAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].source_function_name`)
			expect(loafSpan).toHaveNumericAttribute(`${RumSemConv.LOAF_SCRIPT}[${index}].start_time`)

			const scriptDuration = Number.parseFloat(String(attributes[`${RumSemConv.LOAF_SCRIPT}[${index}].duration`]))
			const scriptStartTime = Number.parseFloat(
				String(attributes[`${RumSemConv.LOAF_SCRIPT}[${index}].start_time`]),
			)
			const scriptOffset = scriptStartTime - entryStartTime
			expect(scriptOffset).toBeGreaterThanOrEqual(0)
			expect(scriptOffset).toBeLessThanOrEqual(duration)
			expect(scriptOffset + scriptDuration).toBeLessThanOrEqual(duration + 1)
		}

		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[${MAX_LOAF_SCRIPT_SUMMARIES}].duration`]).toBeUndefined()
	})

	test('reports buffered LoAF entries', async ({ recordPage }) => {
		await skipIfLoafUnsupported(recordPage)

		await recordPage.goTo('/loaf/buffered.ejs')
		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === LOAF_SPAN_NAME))

		const loafSpan = getLoafSpans(recordPage)[0]
		const duration = Number.parseFloat(String(loafSpan.attributes[RumSemConv.LOAF_DURATION]))
		expect(duration).toBeGreaterThanOrEqual(50)
		expect(hrTimeToMicroseconds(loafSpan.duration)).toBeCloseTo(duration * 1000, 0)
	})

	test('does not report longtask when LoAF is enabled and supported', async ({ recordPage }) => {
		await skipIfLoafUnsupported(recordPage)

		await recordPage.goTo('/loaf/index.ejs')
		await recordPage.locator('#btnLoaf').click()
		await recordPage.waitForTestToFinish()
		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === LOAF_SPAN_NAME))
		await recordPage.waitForTimeoutAndFlushData(1000)

		expect(recordPage.receivedSpans.filter((span) => span.name === 'longtask')).toHaveLength(0)
	})

	test('preserves longtask behavior when LoAF is disabled', async ({ recordPage }) => {
		await skipIfLongtaskUnsupported(recordPage)

		await recordPage.goTo('/long-task/index.ejs')
		await recordPage.locator('#btnLongtask').click()
		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === LONGTASK_SPAN_NAME))

		expect(
			recordPage.receivedSpans.filter((span) => span.name === LONGTASK_SPAN_NAME).length,
		).toBeGreaterThanOrEqual(1)
	})
})

async function skipIfLoafUnsupported(recordPage: RecordPage): Promise<void> {
	const supportedEntryTypes = await recordPage.evaluate(() => window.PerformanceObserver?.supportedEntryTypes ?? [])
	if (!isLongAnimationFrameSupported(supportedEntryTypes)) {
		test.skip()
	}
}

async function skipIfLongtaskUnsupported(recordPage: RecordPage): Promise<void> {
	const supportedEntryTypes = await recordPage.evaluate(() => window.PerformanceObserver?.supportedEntryTypes ?? [])
	if (!supportedEntryTypes.includes(LONGTASK_SPAN_NAME)) {
		test.skip()
	}
}

function getLoafSpans(recordPage: RecordPage) {
	return recordPage.receivedSpans.filter((span) => span.name === LOAF_SPAN_NAME)
}

function getExportedScriptIndexes(attributes: Record<string, unknown>, scriptCount: number): number[] {
	return Array.from({ length: scriptCount }, (_, index) => index).filter(
		(index) => attributes[`${RumSemConv.LOAF_SCRIPT}[${index}].duration`] !== undefined,
	)
}
