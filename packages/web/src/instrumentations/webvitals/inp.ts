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
import type { INPMetricWithAttribution } from 'web-vitals/attribution'

import { setNumberAttribute, setStringAttribute } from '../../utils/span-attributes'
import { WebVitalsAttributionOptions } from './types'

type INPLongestScriptEntry = NonNullable<INPMetricWithAttribution['attribution']['longestScript']>['entry']

export function setINPAttributionAttributes(
	span: Span,
	metric: INPMetricWithAttribution,
	options: WebVitalsAttributionOptions,
): void {
	const { attribution } = metric

	setStringAttribute(span, RumSemConv.INP_INTERACTION_TARGET, options.getTarget(attribution.interactionTarget))

	setNumberAttribute(span, RumSemConv.INP_INTERACTION_TIME, attribution.interactionTime)
	setStringAttribute(span, RumSemConv.INP_INTERACTION_TYPE, attribution.interactionType)
	setNumberAttribute(span, RumSemConv.INP_NEXT_PAINT_TIME, attribution.nextPaintTime)
	setNumberAttribute(span, RumSemConv.INP_INPUT_DELAY, attribution.inputDelay)
	setNumberAttribute(span, RumSemConv.INP_PROCESSING_DURATION, attribution.processingDuration)
	setNumberAttribute(span, RumSemConv.INP_PRESENTATION_DELAY, attribution.presentationDelay)
	setStringAttribute(span, RumSemConv.INP_LOAD_STATE, attribution.loadState)
	setNumberAttribute(span, RumSemConv.INP_TOTAL_SCRIPT_DURATION, attribution.totalScriptDuration)
	setNumberAttribute(span, RumSemConv.INP_TOTAL_STYLE_AND_LAYOUT_DURATION, attribution.totalStyleAndLayoutDuration)
	setNumberAttribute(span, RumSemConv.INP_TOTAL_PAINT_DURATION, attribution.totalPaintDuration)
	setNumberAttribute(span, RumSemConv.INP_TOTAL_UNATTRIBUTED_DURATION, attribution.totalUnattributedDuration)
	setStringAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_SUBPART, attribution.longestScript?.subpart)
	setNumberAttribute(
		span,
		RumSemConv.INP_LONGEST_SCRIPT_INTERSECTING_DURATION,
		attribution.longestScript?.intersectingDuration,
	)

	const longestScript = attribution.longestScript?.entry
	if (!longestScript) {
		return
	}

	setINPLongestScriptAttributes(span, longestScript)
}

function setINPLongestScriptAttributes(span: Span, script: INPLongestScriptEntry): void {
	setNumberAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_DURATION, script.duration)
	setNumberAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_EXECUTION_START, script.executionStart)
	setStringAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_INVOKER, script.invoker)
	setStringAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_INVOKER_TYPE, script.invokerType)
	setNumberAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_PAUSE_DURATION, script.pauseDuration)
	setNumberAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_SOURCE_CHAR_POSITION, script.sourceCharPosition)
	setStringAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_SOURCE_FUNCTION_NAME, script.sourceFunctionName)
	setStringAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_SOURCE_URL, script.sourceURL)
	setNumberAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_START_TIME, script.startTime)
	setStringAttribute(span, RumSemConv.INP_LONGEST_SCRIPT_WINDOW_ATTRIBUTION, script.windowAttribution)
}
