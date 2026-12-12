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

import { Span } from '@opentelemetry/api'
import * as RumSemConv from '@splunk/rum-semantic-conventions'

import { setNumberAttribute, setRoundedNumberAttribute, setStringAttribute } from '../../utils/span-attributes'
import { LOAF_MODULE_NAME } from './constants'
import { getLoafScriptSummaries } from './script-summary'
import { getLoafScriptTimingOffsets } from './script-timing-offsets'
import { type PerformanceLongAnimationFrameTiming } from './types'

const getAttributeKey = (index: number, field: string) => `${RumSemConv.LOAF_SCRIPT}[${index}].${field}`

export function setLoafEntryAttributes(span: Span, entry: PerformanceLongAnimationFrameTiming): void {
	span.setAttribute(RumSemConv.COMPONENT, LOAF_MODULE_NAME)
	setStringAttribute(span, RumSemConv.LOAF_NAME, entry.name)
	setStringAttribute(span, RumSemConv.LOAF_ENTRY_TYPE, entry.entryType)
	setRoundedNumberAttribute(span, RumSemConv.LOAF_DURATION, entry.duration)
	setRoundedNumberAttribute(span, RumSemConv.LOAF_BLOCKING_DURATION, entry.blockingDuration)
	setRoundedNumberAttribute(span, RumSemConv.LOAF_PAINT_TIME, entry.paintTime)
	setRoundedNumberAttribute(span, RumSemConv.LOAF_PRESENTATION_TIME, entry.presentationTime)
	setRoundedNumberAttribute(span, RumSemConv.LOAF_RENDER_START, entry.renderStart)
	setRoundedNumberAttribute(span, RumSemConv.LOAF_STYLE_AND_LAYOUT_START, entry.styleAndLayoutStart)
	setRoundedNumberAttribute(span, RumSemConv.LOAF_FIRST_UI_EVENT_TIMESTAMP, entry.firstUIEventTimestamp)
	setRoundedNumberAttribute(span, RumSemConv.LOAF_ENTRY_START_TIME, entry.startTime)

	const scripts = Array.isArray(entry.scripts) ? entry.scripts : []
	setRoundedNumberAttribute(span, RumSemConv.LOAF_SCRIPT_COUNT, scripts.length)

	getLoafScriptSummaries(scripts).forEach((script, index) => {
		const offsets = getLoafScriptTimingOffsets(script, entry)
		setNumberAttribute(span, getAttributeKey(index, 'end_offset_micros'), offsets?.endOffsetMicros)
		setNumberAttribute(span, getAttributeKey(index, 'start_offset_micros'), offsets?.startOffsetMicros)
		setRoundedNumberAttribute(span, getAttributeKey(index, 'duration'), script.duration)
		setRoundedNumberAttribute(span, getAttributeKey(index, 'execution_start'), script.executionStart)
		setStringAttribute(span, getAttributeKey(index, 'invoker'), script.invoker)
		setStringAttribute(span, getAttributeKey(index, 'invoker_type'), script.invokerType)
		setRoundedNumberAttribute(span, getAttributeKey(index, 'pause_duration'), script.pauseDuration)
		setRoundedNumberAttribute(span, getAttributeKey(index, 'source_char_position'), script.sourceCharPosition)
		setStringAttribute(span, getAttributeKey(index, 'source_url'), script.sourceURL)
		setStringAttribute(span, getAttributeKey(index, 'source_function_name'), script.sourceFunctionName)
		setRoundedNumberAttribute(
			span,
			getAttributeKey(index, 'forced_style_and_layout_duration'),
			script.forcedStyleAndLayoutDuration,
		)
		setRoundedNumberAttribute(span, getAttributeKey(index, 'start_time'), script.startTime)
		setStringAttribute(span, getAttributeKey(index, 'window_attribution'), script.windowAttribution)
	})
}
