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

import { createSpanMock } from '../../../tests/utils/span-mock'
import { setRectAttributes } from './span-attributes'

describe('webvitals span attribute helpers', () => {
	it('expands layout shift rectangles into prefixed attributes', () => {
		const { attributes, span } = createSpanMock()

		setRectAttributes(
			span,
			{
				height: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_HEIGHT,
				width: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_WIDTH,
				x: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_X,
				y: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_Y,
			},
			{
				height: 40,
				width: 30,
				x: 10,
				y: 20,
			},
		)
		setRectAttributes(
			span,
			{
				height: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_HEIGHT,
				width: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_WIDTH,
				x: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_X,
				y: RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_Y,
			},
			undefined,
		)

		expect(attributes).toEqual({
			[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_HEIGHT]: 40,
			[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_WIDTH]: 30,
			[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_X]: 10,
			[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_Y]: 20,
		})
	})
})
