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

import * as OtelSemConv from '@opentelemetry/semantic-conventions'
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import { describe, expect, it, vi } from 'vitest'
import {
	CLSMetricWithAttribution,
	FCPMetricWithAttribution,
	INPMetricWithAttribution,
	LCPMetricWithAttribution,
	TTFBMetricWithAttribution,
} from 'web-vitals/attribution'

import { HTTP_TEST_SERVER_URL } from '../../../../../tests/servers/http-constants'
import { createSpanMock } from '../../../tests/utils/span-mock'
import { setCLSAttributionAttributes } from './cls'
import { setFCPAttributionAttributes } from './fcp'
import { setINPAttributionAttributes } from './inp'
import { setLCPAttributionAttributes } from './lcp'
import { setTTFBAttributionAttributes } from './ttfb'
import { WebVitalsAttributionOptions } from './types'

const TEST_IMAGE_URL = `${HTTP_TEST_SERVER_URL}/test-image.png`

describe('webvitals attribution attribute setters', () => {
	describe('setCLSAttributionAttributes', () => {
		it('emits CLS attribution attributes including target and source rects', () => {
			const { attributes, span } = createSpanMock()

			setCLSAttributionAttributes(span, createCLSMetric(), createAttributionOptions())

			expect(attributes).toEqual({
				[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_HEIGHT]: 45,
				[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_WIDTH]: 35,
				[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_X]: 15,
				[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_CURRENT_RECT_Y]: 25,
				[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_HEIGHT]: 40,
				[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_WIDTH]: 30,
				[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_X]: 10,
				[RumSemConv.CLS_LARGEST_SHIFT_SOURCE_PREVIOUS_RECT_Y]: 20,
				[RumSemConv.CLS_LARGEST_SHIFT_TARGET]: 'main>button',
				[RumSemConv.CLS_LARGEST_SHIFT_TIME]: 123,
				[RumSemConv.CLS_LARGEST_SHIFT_VALUE]: 0.25,
				[RumSemConv.CLS_LOAD_STATE]: 'complete',
			})
		})

		it('omits CLS target and source rect attributes when unavailable or disabled', () => {
			const { attributes, span } = createSpanMock()

			setCLSAttributionAttributes(
				span,
				createCLSMetric({
					largestShiftSource: undefined,
				}),
				createAttributionOptions({ getTarget: omitTarget }),
			)

			expect(attributes).toEqual({
				[RumSemConv.CLS_LARGEST_SHIFT_TIME]: 123,
				[RumSemConv.CLS_LARGEST_SHIFT_VALUE]: 0.25,
				[RumSemConv.CLS_LOAD_STATE]: 'complete',
			})
		})
	})

	describe('setINPAttributionAttributes', () => {
		it('emits INP attribution attributes including target and longest script fields', () => {
			const { attributes, span } = createSpanMock()

			setINPAttributionAttributes(span, createINPMetric(), createAttributionOptions())

			expect(attributes).toEqual({
				[RumSemConv.INP_INPUT_DELAY]: 30,
				[RumSemConv.INP_INTERACTION_TARGET]: 'main>button',
				[RumSemConv.INP_INTERACTION_TIME]: 100,
				[RumSemConv.INP_INTERACTION_TYPE]: 'pointer',
				[RumSemConv.INP_LOAD_STATE]: 'complete',
				[RumSemConv.INP_LONGEST_SCRIPT_DURATION]: 50,
				[RumSemConv.INP_LONGEST_SCRIPT_EXECUTION_START]: 105,
				[RumSemConv.INP_LONGEST_SCRIPT_INTERSECTING_DURATION]: 12,
				[RumSemConv.INP_LONGEST_SCRIPT_INVOKER]: 'https://example.com/app.js?secret=1#hash',
				[RumSemConv.INP_LONGEST_SCRIPT_INVOKER_TYPE]: 'event-listener',
				[RumSemConv.INP_LONGEST_SCRIPT_PAUSE_DURATION]: 3,
				[RumSemConv.INP_LONGEST_SCRIPT_SOURCE_CHAR_POSITION]: 42,
				[RumSemConv.INP_LONGEST_SCRIPT_SOURCE_FUNCTION_NAME]: 'clickHandler',
				[RumSemConv.INP_LONGEST_SCRIPT_SOURCE_URL]: 'https://example.com/chunk.js?secret=1#hash',
				[RumSemConv.INP_LONGEST_SCRIPT_START_TIME]: 110,
				[RumSemConv.INP_LONGEST_SCRIPT_SUBPART]: 'script',
				[RumSemConv.INP_LONGEST_SCRIPT_WINDOW_ATTRIBUTION]: 'self',
				[RumSemConv.INP_NEXT_PAINT_TIME]: 160,
				[RumSemConv.INP_PRESENTATION_DELAY]: 20,
				[RumSemConv.INP_PROCESSING_DURATION]: 40,
				[RumSemConv.INP_TOTAL_PAINT_DURATION]: 5,
				[RumSemConv.INP_TOTAL_SCRIPT_DURATION]: 70,
				[RumSemConv.INP_TOTAL_STYLE_AND_LAYOUT_DURATION]: 10,
				[RumSemConv.INP_TOTAL_UNATTRIBUTED_DURATION]: 3,
			})
		})

		it('omits INP target and optional longest script attributes when unavailable or disabled', () => {
			const { attributes, span } = createSpanMock()

			setINPAttributionAttributes(
				span,
				createINPMetric({
					longestScript: undefined,
				}),
				createAttributionOptions({ getTarget: omitTarget }),
			)

			expect(attributes).toEqual({
				[RumSemConv.INP_INPUT_DELAY]: 30,
				[RumSemConv.INP_INTERACTION_TIME]: 100,
				[RumSemConv.INP_INTERACTION_TYPE]: 'pointer',
				[RumSemConv.INP_LOAD_STATE]: 'complete',
				[RumSemConv.INP_NEXT_PAINT_TIME]: 160,
				[RumSemConv.INP_PRESENTATION_DELAY]: 20,
				[RumSemConv.INP_PROCESSING_DURATION]: 40,
				[RumSemConv.INP_TOTAL_PAINT_DURATION]: 5,
				[RumSemConv.INP_TOTAL_SCRIPT_DURATION]: 70,
				[RumSemConv.INP_TOTAL_STYLE_AND_LAYOUT_DURATION]: 10,
				[RumSemConv.INP_TOTAL_UNATTRIBUTED_DURATION]: 3,
			})
		})
	})

	describe('setFCPAttributionAttributes', () => {
		it('emits FCP scalar attribution attributes', () => {
			const { attributes, span } = createSpanMock()

			setFCPAttributionAttributes(span, createFCPMetric())

			expect(attributes).toEqual({
				[RumSemConv.FCP_FIRST_BYTE_TO_FCP]: 90,
				[RumSemConv.FCP_LOAD_STATE]: 'dom-interactive',
				[RumSemConv.FCP_TIME_TO_FIRST_BYTE]: 10,
			})
		})
	})

	describe('setLCPAttributionAttributes', () => {
		it('emits LCP attribution attributes including sanitized URL and resource timing', () => {
			const { attributes, span } = createSpanMock()
			const getLCPUrl = vi.fn((url: string | undefined) => (url ? `sanitized:${url}` : undefined))

			setLCPAttributionAttributes(span, createLCPMetric(), createAttributionOptions({ getLCPUrl }))

			expect(getLCPUrl).toHaveBeenCalledWith(`${TEST_IMAGE_URL}?secret=1`)
			expect(attributes).toEqual({
				[OtelIncubatingSemConv.ATTR_HTTP_RESPONSE_BODY_SIZE]: 2000,
				[OtelSemConv.ATTR_HTTP_RESPONSE_STATUS_CODE]: 200,
				[OtelSemConv.ATTR_NETWORK_PROTOCOL_NAME]: 'h2',
				[RumSemConv.HTTP_RESPONSE_BODY_UNCOMPRESSED_SIZE]: 3000,
				[RumSemConv.LCP_ELEMENT_RENDER_DELAY]: 40,
				[RumSemConv.LCP_RESOURCE_INITIATOR_TYPE]: 'img',
				[RumSemConv.LCP_RESOURCE_LOAD_DELAY]: 20,
				[RumSemConv.LCP_RESOURCE_LOAD_DURATION]: 30,
				[RumSemConv.LCP_RESOURCE_TRANSFER_SIZE]: 1000,
				[RumSemConv.LCP_TARGET]: 'main>img',
				[RumSemConv.LCP_TIME_TO_FIRST_BYTE]: 10,
				[RumSemConv.LCP_URL]: `sanitized:${TEST_IMAGE_URL}?secret=1`,
			})
		})

		it('omits LCP target, URL, and invalid resource timing attributes when unavailable or disabled', () => {
			const { attributes, span } = createSpanMock()
			const getLCPUrl = vi.fn((): string | undefined => undefined)

			setLCPAttributionAttributes(
				span,
				createLCPMetric({
					lcpResourceEntry: {
						decodedBodySize: Number.POSITIVE_INFINITY,
						encodedBodySize: Number.NaN,
						initiatorType: '',
						nextHopProtocol: '',
						responseStatus: Number.NEGATIVE_INFINITY,
						transferSize: Number.NaN,
					} as PerformanceResourceTiming & { responseStatus: number },
				}),
				createAttributionOptions({ getLCPUrl, getTarget: omitTarget }),
			)

			expect(getLCPUrl).toHaveBeenCalledWith(`${TEST_IMAGE_URL}?secret=1`)
			expect(attributes).toEqual({
				[RumSemConv.LCP_ELEMENT_RENDER_DELAY]: 40,
				[RumSemConv.LCP_RESOURCE_LOAD_DELAY]: 20,
				[RumSemConv.LCP_RESOURCE_LOAD_DURATION]: 30,
				[RumSemConv.LCP_TIME_TO_FIRST_BYTE]: 10,
			})
		})
	})

	describe('setTTFBAttributionAttributes', () => {
		it('emits TTFB scalar attribution attributes', () => {
			const { attributes, span } = createSpanMock()

			setTTFBAttributionAttributes(span, createTTFBMetric())

			expect(attributes).toEqual({
				[RumSemConv.TTFB_CACHE_DURATION]: 20,
				[RumSemConv.TTFB_CONNECTION_DURATION]: 40,
				[RumSemConv.TTFB_DNS_DURATION]: 30,
				[RumSemConv.TTFB_REQUEST_DURATION]: 50,
				[RumSemConv.TTFB_WAITING_DURATION]: 10,
			})
		})
	})
})

function createAttributionOptions(overrides: Partial<WebVitalsAttributionOptions> = {}): WebVitalsAttributionOptions {
	return {
		getLCPUrl: (url) => url,
		getTarget: (target) => target,
		...overrides,
	}
}

function omitTarget(): string | undefined {
	return
}

function createCLSMetric(
	attributionOverrides: Partial<CLSMetricWithAttribution['attribution']> = {},
): CLSMetricWithAttribution {
	return {
		attribution: {
			largestShiftSource: {
				currentRect: {
					height: 45,
					width: 35,
					x: 15,
					y: 25,
				},
				previousRect: {
					height: 40,
					width: 30,
					x: 10,
					y: 20,
				},
			},
			largestShiftTarget: 'main>button',
			largestShiftTime: 123,
			largestShiftValue: 0.25,
			loadState: 'complete',
			...attributionOverrides,
		},
	} as unknown as CLSMetricWithAttribution
}

function createINPMetric(
	attributionOverrides: Partial<INPMetricWithAttribution['attribution']> = {},
): INPMetricWithAttribution {
	return {
		attribution: {
			inputDelay: 30,
			interactionTarget: 'main>button',
			interactionTime: 100,
			interactionType: 'pointer',
			loadState: 'complete',
			longestScript: {
				entry: {
					duration: 50,
					entryType: 'script',
					executionStart: 105,
					forcedStyleAndLayoutDuration: 4,
					invoker: 'https://example.com/app.js?secret=1#hash',
					invokerType: 'event-listener',
					name: 'script',
					pauseDuration: 3,
					sourceCharPosition: 42,
					sourceFunctionName: 'clickHandler',
					sourceURL: 'https://example.com/chunk.js?secret=1#hash',
					startTime: 110,
					toJSON: () => ({}),
					windowAttribution: 'self',
				},
				intersectingDuration: 12,
				subpart: 'script',
			},
			nextPaintTime: 160,
			presentationDelay: 20,
			processingDuration: 40,
			totalPaintDuration: 5,
			totalScriptDuration: 70,
			totalStyleAndLayoutDuration: 10,
			totalUnattributedDuration: 3,
			...attributionOverrides,
		},
	} as unknown as INPMetricWithAttribution
}

function createFCPMetric(
	attributionOverrides: Partial<FCPMetricWithAttribution['attribution']> = {},
): FCPMetricWithAttribution {
	return {
		attribution: {
			fcpEntry: {} as PerformancePaintTiming,
			firstByteToFCP: 90,
			loadState: 'dom-interactive',
			navigationEntry: {} as PerformanceNavigationTiming,
			timeToFirstByte: 10,
			...attributionOverrides,
		},
	} as unknown as FCPMetricWithAttribution
}

function createLCPMetric(
	attributionOverrides: Partial<LCPMetricWithAttribution['attribution']> = {},
): LCPMetricWithAttribution {
	return {
		attribution: {
			elementRenderDelay: 40,
			lcpResourceEntry: {
				decodedBodySize: 3000,
				encodedBodySize: 2000,
				initiatorType: 'img',
				nextHopProtocol: 'h2',
				responseStatus: 200,
				transferSize: 1000,
			},
			resourceLoadDelay: 20,
			resourceLoadDuration: 30,
			target: 'main>img',
			timeToFirstByte: 10,
			url: `${TEST_IMAGE_URL}?secret=1`,
			...attributionOverrides,
		},
	} as unknown as LCPMetricWithAttribution
}

function createTTFBMetric(
	attributionOverrides: Partial<TTFBMetricWithAttribution['attribution']> = {},
): TTFBMetricWithAttribution {
	return {
		attribution: {
			cacheDuration: 20,
			connectionDuration: 40,
			dnsDuration: 30,
			navigationEntry: {} as PerformanceNavigationTiming,
			requestDuration: 50,
			waitingDuration: 10,
			...attributionOverrides,
		},
	} as unknown as TTFBMetricWithAttribution
}
