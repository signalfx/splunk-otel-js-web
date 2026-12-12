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
import type { CLSMetricWithAttribution } from 'web-vitals/attribution'

import { setNumberAttribute, setStringAttribute } from '../../utils/span-attributes'
import { setRectAttributes } from './span-attributes'
import { WebVitalsAttributionOptions } from './types'

export function setCLSAttributionAttributes(
	span: Span,
	metric: CLSMetricWithAttribution,
	options: WebVitalsAttributionOptions,
): void {
	const { attribution } = metric

	setStringAttribute(span, RumSemConv.CLS_LARGEST_SHIFT_TARGET, options.getTarget(attribution.largestShiftTarget))

	setNumberAttribute(span, RumSemConv.CLS_LARGEST_SHIFT_TIME, attribution.largestShiftTime)
	setNumberAttribute(span, RumSemConv.CLS_LARGEST_SHIFT_VALUE, attribution.largestShiftValue)
	setStringAttribute(span, RumSemConv.CLS_LOAD_STATE, attribution.loadState)
	setRectAttributes(
		span,
		{
			height: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_HEIGHT,
			width: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_WIDTH,
			x: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_X,
			y: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_Y,
		},
		attribution.largestShiftSource?.previousRect,
	)
	setRectAttributes(
		span,
		{
			height: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_HEIGHT,
			width: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_WIDTH,
			x: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_X,
			y: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_Y,
		},
		attribution.largestShiftSource?.currentRect,
	)
}
