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

import * as RumSemConv from '@splunk/rum-semantic-conventions'
import { describe, expect, it } from 'vitest'

import { createLoafEntry, createScript } from '../../../tests/utils/loaf'
import { createSpanMock } from '../../../tests/utils/span-mock'
import { setLoafEntryAttributes } from './span-attributes'

describe('LoAF span attributes', () => {
	it('sets frame attributes and script count when no scripts are present', () => {
		const { attributes, span } = createSpanMock()

		setLoafEntryAttributes(span, createLoafEntry({ scripts: [] }))

		expect(attributes).toEqual({
			[RumSemConv.COMPONENT]: 'splunk-loaf',
			[RumSemConv.LOAF_BLOCKING_DURATION]: 111.4,
			[RumSemConv.LOAF_DURATION]: 161.38,
			[RumSemConv.LOAF_ENTRY_START_TIME]: 527.3,
			[RumSemConv.LOAF_ENTRY_TYPE]: 'long-animation-frame',
			[RumSemConv.LOAF_FIRST_UI_EVENT_TIMESTAMP]: 0,
			[RumSemConv.LOAF_NAME]: 'long-animation-frame',
			[RumSemConv.LOAF_PAINT_TIME]: 0,
			[RumSemConv.LOAF_PRESENTATION_TIME]: 0,
			[RumSemConv.LOAF_RENDER_START]: 0,
			[RumSemConv.LOAF_SCRIPT_COUNT]: 0,
			[RumSemConv.LOAF_STYLE_AND_LAYOUT_START]: 0,
		})
	})

	it('sets capped script summary attributes', () => {
		const { attributes, span } = createSpanMock()

		setLoafEntryAttributes(
			span,
			createLoafEntry({
				scripts: [
					createScript({ duration: 5, sourceURL: '/small.js?token=secret#hash', startTime: 151 }),
					createScript({
						duration: 100.3,
						executionStart: 162.455,
						invoker: 'http://localhost:3030/splunk-otel-web.js?token=secret#hash',
						invokerType: 'classic-script',
						pauseDuration: 1.234,
						sourceCharPosition: 234,
						sourceFunctionName: '',
						sourceURL: 'http://localhost:3030/splunk-otel-web.js',
						startTime: 160.111,
						windowAttribution: 'self',
					}),
					createScript({
						duration: 20,
						sourceURL: 'blob:https://example.com/id?kept=true#kept',
						startTime: 260,
					}),
					createScript({ duration: 30, sourceURL: '<anonymous>', startTime: 220 }),
				],
				startTime: 150,
			}),
		)

		expect(attributes).toMatchObject({
			[`${RumSemConv.LOAF_SCRIPT}[0].duration`]: 100.3,
			[`${RumSemConv.LOAF_SCRIPT}[0].end_offset_micros`]: 110_411,
			[`${RumSemConv.LOAF_SCRIPT}[0].execution_start`]: 162.46,
			[`${RumSemConv.LOAF_SCRIPT}[0].forced_style_and_layout_duration`]: 0,
			[`${RumSemConv.LOAF_SCRIPT}[0].invoker_type`]: 'classic-script',
			[`${RumSemConv.LOAF_SCRIPT}[0].invoker`]: 'http://localhost:3030/splunk-otel-web.js?token=secret#hash',
			[`${RumSemConv.LOAF_SCRIPT}[0].pause_duration`]: 1.23,
			[`${RumSemConv.LOAF_SCRIPT}[0].source_char_position`]: 234,
			[`${RumSemConv.LOAF_SCRIPT}[0].source_function_name`]: '',
			[`${RumSemConv.LOAF_SCRIPT}[0].source_url`]: 'http://localhost:3030/splunk-otel-web.js',
			[`${RumSemConv.LOAF_SCRIPT}[0].start_offset_micros`]: 10_111,
			[`${RumSemConv.LOAF_SCRIPT}[0].start_time`]: 160.11,
			[`${RumSemConv.LOAF_SCRIPT}[0].window_attribution`]: 'self',
			[`${RumSemConv.LOAF_SCRIPT}[1].duration`]: 30,
			[`${RumSemConv.LOAF_SCRIPT}[1].end_offset_micros`]: 100_000,
			[`${RumSemConv.LOAF_SCRIPT}[1].source_url`]: '<anonymous>',
			[`${RumSemConv.LOAF_SCRIPT}[1].start_offset_micros`]: 70_000,
			[`${RumSemConv.LOAF_SCRIPT}[1].start_time`]: 220,
			[`${RumSemConv.LOAF_SCRIPT}[2].duration`]: 20,
			[`${RumSemConv.LOAF_SCRIPT}[2].end_offset_micros`]: 130_000,
			[`${RumSemConv.LOAF_SCRIPT}[2].source_url`]: 'blob:https://example.com/id?kept=true#kept',
			[`${RumSemConv.LOAF_SCRIPT}[2].start_offset_micros`]: 110_000,
			[`${RumSemConv.LOAF_SCRIPT}[2].start_time`]: 260,
			[RumSemConv.LOAF_ENTRY_START_TIME]: 150,
			[RumSemConv.LOAF_SCRIPT_COUNT]: 4,
		})
		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[3].duration`]).toBeUndefined()
	})

	it('omits non-finite numeric attributes while preserving empty strings', () => {
		const { attributes, span } = createSpanMock()

		setLoafEntryAttributes(
			span,
			createLoafEntry({
				blockingDuration: Number.POSITIVE_INFINITY,
				duration: Number.NaN,
				paintTime: Number.POSITIVE_INFINITY,
				presentationTime: Number.NaN,
				renderStart: Number.NEGATIVE_INFINITY,
				scripts: [
					createScript({
						duration: Number.NaN,
						executionStart: Number.NaN,
						pauseDuration: Number.POSITIVE_INFINITY,
						sourceCharPosition: Number.NaN,
						sourceFunctionName: '',
						sourceURL: '',
						startTime: Number.NEGATIVE_INFINITY,
					}),
				],
			}),
		)

		expect(attributes).toEqual({
			[`${RumSemConv.LOAF_SCRIPT}[0].forced_style_and_layout_duration`]: 0,
			[`${RumSemConv.LOAF_SCRIPT}[0].invoker_type`]: 'event-listener',
			[`${RumSemConv.LOAF_SCRIPT}[0].invoker`]: 'event-listener',
			[`${RumSemConv.LOAF_SCRIPT}[0].source_function_name`]: '',
			[`${RumSemConv.LOAF_SCRIPT}[0].source_url`]: '',
			[`${RumSemConv.LOAF_SCRIPT}[0].window_attribution`]: 'self',
			[RumSemConv.COMPONENT]: 'splunk-loaf',
			[RumSemConv.LOAF_ENTRY_START_TIME]: 527.3,
			[RumSemConv.LOAF_ENTRY_TYPE]: 'long-animation-frame',
			[RumSemConv.LOAF_FIRST_UI_EVENT_TIMESTAMP]: 0,
			[RumSemConv.LOAF_NAME]: 'long-animation-frame',
			[RumSemConv.LOAF_SCRIPT_COUNT]: 1,
			[RumSemConv.LOAF_STYLE_AND_LAYOUT_START]: 0,
		})
	})

	it('preserves script start time even when it precedes the entry start time', () => {
		const { attributes, span } = createSpanMock()

		setLoafEntryAttributes(
			span,
			createLoafEntry({
				scripts: [createScript({ startTime: 100 })],
				startTime: 150,
			}),
		)

		expect(attributes[RumSemConv.LOAF_ENTRY_START_TIME]).toBe(150)
		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[0].offset`]).toBeUndefined()
		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[0].start_offset_micros`]).toBeUndefined()
		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[0].end_offset_micros`]).toBeUndefined()
		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[0].start_time`]).toBe(100)
	})

	it('emits bounded integer offsets for scripts crossing both frame boundaries', () => {
		const { attributes, span } = createSpanMock()
		const frameDurationMicros = 50_000

		setLoafEntryAttributes(
			span,
			createLoafEntry({
				duration: 50,
				scripts: [
					createScript({ duration: 20, startTime: 90 }),
					createScript({ duration: 20, startTime: 145 }),
				],
				startTime: 100,
			}),
		)

		for (let index = 0; index < 2; index += 1) {
			const startOffset = attributes[`${RumSemConv.LOAF_SCRIPT}[${index}].start_offset_micros`] as number
			const endOffset = attributes[`${RumSemConv.LOAF_SCRIPT}[${index}].end_offset_micros`] as number

			expect(Number.isInteger(startOffset)).toBe(true)
			expect(Number.isInteger(endOffset)).toBe(true)
			expect(startOffset).toBeGreaterThanOrEqual(0)
			expect(startOffset).toBeLessThan(endOffset)
			expect(endOffset).toBeLessThanOrEqual(frameDurationMicros)
		}

		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[0].start_offset_micros`]).toBe(0)
		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[0].end_offset_micros`]).toBe(10_000)
		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[1].start_offset_micros`]).toBe(45_000)
		expect(attributes[`${RumSemConv.LOAF_SCRIPT}[1].end_offset_micros`]).toBe(50_000)
	})

	it('omits offsets for negative script or frame start times', () => {
		const scriptResult = createSpanMock()
		const frameResult = createSpanMock()

		setLoafEntryAttributes(
			scriptResult.span,
			createLoafEntry({
				duration: 50,
				scripts: [createScript({ duration: 20, startTime: -5 })],
				startTime: 0,
			}),
		)
		setLoafEntryAttributes(
			frameResult.span,
			createLoafEntry({
				duration: 50,
				scripts: [createScript({ duration: 20, startTime: 0 })],
				startTime: -5,
			}),
		)

		expect(scriptResult.attributes[`${RumSemConv.LOAF_SCRIPT}[0].start_offset_micros`]).toBeUndefined()
		expect(scriptResult.attributes[`${RumSemConv.LOAF_SCRIPT}[0].end_offset_micros`]).toBeUndefined()
		expect(frameResult.attributes[`${RumSemConv.LOAF_SCRIPT}[0].start_offset_micros`]).toBeUndefined()
		expect(frameResult.attributes[`${RumSemConv.LOAF_SCRIPT}[0].end_offset_micros`]).toBeUndefined()
	})

	it('omits offsets for malformed or non-overlapping script timing values', () => {
		const { attributes, span } = createSpanMock()

		setLoafEntryAttributes(
			span,
			createLoafEntry({
				scripts: [
					createScript({ duration: Number.NaN, startTime: 150 }),
					createScript({ duration: 10, startTime: Number.POSITIVE_INFINITY }),
					createScript({ duration: 10, startTime: 900 }),
				],
				startTime: 150,
			}),
		)

		for (let index = 0; index < 3; index += 1) {
			expect(attributes[`${RumSemConv.LOAF_SCRIPT}[${index}].start_offset_micros`]).toBeUndefined()
			expect(attributes[`${RumSemConv.LOAF_SCRIPT}[${index}].end_offset_micros`]).toBeUndefined()
		}
	})

	it('falls back for malformed runtime entry shapes', () => {
		const { attributes, span } = createSpanMock()

		// This test intentionally bypasses the stable type to exercise malformed browser/runtime data.
		setLoafEntryAttributes(span, {
			...createLoafEntry(),
			// @ts-expect-error Wrong type
			entryType: 1,
			// @ts-expect-error Wrong type
			name: 2,
			// @ts-expect-error Wrong type
			scripts: 'not scripts',
		})

		expect(attributes).toEqual({
			[RumSemConv.COMPONENT]: 'splunk-loaf',
			[RumSemConv.LOAF_BLOCKING_DURATION]: 111.4,
			[RumSemConv.LOAF_DURATION]: 161.38,
			[RumSemConv.LOAF_ENTRY_START_TIME]: 527.3,
			[RumSemConv.LOAF_FIRST_UI_EVENT_TIMESTAMP]: 0,
			[RumSemConv.LOAF_PAINT_TIME]: 0,
			[RumSemConv.LOAF_PRESENTATION_TIME]: 0,
			[RumSemConv.LOAF_RENDER_START]: 0,
			[RumSemConv.LOAF_SCRIPT_COUNT]: 0,
			[RumSemConv.LOAF_STYLE_AND_LAYOUT_START]: 0,
		})
	})
})
