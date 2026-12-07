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

import type { HrTime, Span } from '@opentelemetry/api'
import { timeInputToHrTime } from '@opentelemetry/core'
import { describe, expect, it, vi } from 'vitest'

import { overrideSpanEndTimeWithResponseEnd } from './fetch-span-end-time'

describe('overrideSpanEndTimeWithResponseEnd', () => {
	it('ends the span at the resource timing responseEnd and restores the original end method', () => {
		const end = vi.fn()
		const span = { end } as unknown as Span

		overrideSpanEndTimeWithResponseEnd(span, 1234.5)
		span.end([1_700_000_000, 0])

		expect(end).toHaveBeenCalledWith(timeInputToHrTime(1234.5))
		expect(span.end).toBe(end)
	})

	it.each([undefined, -1, 0, Number.NaN, Number.POSITIVE_INFINITY])(
		'leaves the upstream end time unchanged when responseEnd is %s',
		(responseEnd) => {
			const end = vi.fn()
			const span = { end } as unknown as Span
			const upstreamEnd: HrTime = [1_700_000_000, 123]

			overrideSpanEndTimeWithResponseEnd(span, responseEnd)
			span.end(upstreamEnd)

			expect(end).toHaveBeenCalledWith(upstreamEnd)
			expect(span.end).toBe(end)
		},
	)
})
