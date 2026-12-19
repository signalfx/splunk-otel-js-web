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

import { PerformanceEntries } from '@opentelemetry/sdk-trace-web'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import { describe, expect, it } from 'vitest'

import { captureTraceParent, captureTraceParentFromPerformanceEntries } from '../src/servertiming'
import { createSpan } from './utils'

const SPAN_ID = '7e1c10b3c482edbe'
const TRACE_ID = '000000000000000078499d3266d75d5f'

describe('server timing', () => {
	it('captureTraceParent() - should deal with simple value', () => {
		const span = createSpan('test')

		captureTraceParent('traceparent;desc="00-000000000000000078499d3266d75d5f-7e1c10b3c482edbe-01"', span)

		expect(span).toHaveSpanAttribute(RumSemConv.LINK_TRACE_ID, '000000000000000078499d3266d75d5f')
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_SPAN_ID, '7e1c10b3c482edbe')
	})

	it('captureTraceParent() - should handle random and sampled trace flags', () => {
		const span = createSpan('test')

		captureTraceParent(`traceparent;desc="00-${TRACE_ID}-${SPAN_ID}-03"`, span)

		expect(span).toHaveSpanAttribute(RumSemConv.LINK_TRACE_ID, TRACE_ID)
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_SPAN_ID, SPAN_ID)
	})

	it('captureTraceParent() - should deal with multiple values', () => {
		const span = createSpan('test')

		captureTraceParent(
			'other;dur=1234, traceparent;desc="00-000000000000000078499d3266d75d5f-7e1c10b3c482edbe-01",misc;desc="stuff"',
			span,
		)
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_TRACE_ID, '000000000000000078499d3266d75d5f')
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_SPAN_ID, '7e1c10b3c482edbe')
	})

	it('captureTraceParent() - should ignore an invalid traceparent', () => {
		const span = createSpan('test')

		captureTraceParent(`traceparent;desc="00-${TRACE_ID}-${SPAN_ID}-0g"`, span)

		expect(span).toNotHaveSpanAttribute(RumSemConv.LINK_TRACE_ID)
		expect(span).toNotHaveSpanAttribute(RumSemConv.LINK_SPAN_ID)
	})

	it('should deal with single quotes', () => {
		const span = createSpan('test')

		captureTraceParent("traceparent;desc='00-000000000000000078499d3266d75d5f-7e1c10b3c482edbe-01'", span)
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_TRACE_ID, '000000000000000078499d3266d75d5f')
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_SPAN_ID, '7e1c10b3c482edbe')
	})

	it('captureTraceParentFromPerformanceEntries() - should handle absence of serverTiming', () => {
		const entries = {}
		const span = createSpan('test')

		captureTraceParentFromPerformanceEntries(entries, span)
		expect(span).toNotHaveSpanAttribute(RumSemConv.LINK_TRACE_ID)
	})

	it('should deal with multiple entries', () => {
		const entries = {
			serverTiming: [
				{ name: 'nomatch' },
				{ description: '00-000000000000000078499d3266d75d5f-7e1c10b3c482edbe-01', name: 'traceparent' },
			],
		}
		const span = createSpan('test')

		captureTraceParentFromPerformanceEntries(entries as PerformanceEntries, span)
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_TRACE_ID, '000000000000000078499d3266d75d5f')
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_SPAN_ID, '7e1c10b3c482edbe')
	})

	it('captureTraceParentFromPerformanceEntries() - should handle random and sampled trace flags', () => {
		const entries = {
			serverTiming: [{ description: `00-${TRACE_ID}-${SPAN_ID}-03`, name: 'traceparent' }],
		}
		const span = createSpan('test')

		captureTraceParentFromPerformanceEntries(entries as PerformanceEntries, span)

		expect(span).toHaveSpanAttribute(RumSemConv.LINK_TRACE_ID, TRACE_ID)
		expect(span).toHaveSpanAttribute(RumSemConv.LINK_SPAN_ID, SPAN_ID)
	})
})
