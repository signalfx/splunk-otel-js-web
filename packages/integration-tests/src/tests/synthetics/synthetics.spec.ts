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

import { expect } from '@playwright/test'
import * as RumSemConv from '@splunk/rum-semantic-conventions'

import { test } from '../../utils/test'

test.describe('synthetics', () => {
	test('applies synthetics run Id attribute on all spans', async ({ recordPage }) => {
		const syntheticsRunId = 'abcd1234'.repeat(4)
		await recordPage.goTo('/synthetics/index.ejs?syntheticsRunId=' + syntheticsRunId)

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'guard-span').length === 1)
		const receivedSpans = recordPage.receivedSpans

		expect(
			receivedSpans.every((span) => span.attributes[RumSemConv.SYNTHETICS_RUN_ID] === syntheticsRunId),
		).toBeTruthy()
	})

	test('applies synthetics run id attribute on all spans', async ({ recordPage }) => {
		await recordPage.goTo('/synthetics/index.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'guard-span').length === 1)
		const receivedSpans = recordPage.receivedSpans

		expect(receivedSpans.every((span) => span.attributes[RumSemConv.SYNTHETICS_RUN_ID] === undefined)).toBeTruthy()
	})
})
