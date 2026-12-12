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

test.describe('history', () => {
	test('handles hash navigation', async ({ recordPage }) => {
		await recordPage.goTo('/user-interaction/history.ejs')

		await recordPage.locator('#btnGoToPage').click()

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'routeChange').length === 1)
		const navigationSpans = recordPage.receivedSpans.filter((span) => span.name === 'routeChange')

		expect(navigationSpans).toHaveLength(1)
		expect(navigationSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'user-interaction')
		expect(navigationSpans[0]).toHaveSpanAttribute(
			RumSemConv.PREV_HREF,
			'http://localhost:3000/user-interaction/history.ejs',
		)
		expect(navigationSpans[0]).toHaveSpanAttribute(
			RumSemConv.LOCATION_HREF,
			'http://localhost:3000/user-interaction/history.ejs#another-page',
		)
		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('handles quick hash changes', async ({ recordPage }) => {
		const url = 'http://localhost:3000/user-interaction/history.ejs'
		await recordPage.goTo('/user-interaction/history.ejs')

		await recordPage.evaluate(() => {
			location.hash = '#a'
			location.hash = '#b'
		})

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'routeChange').length === 2)
		const navigationSpans = recordPage.receivedSpans.filter((span) => span.name === 'routeChange')

		expect(navigationSpans).toHaveLength(2)
		expect(navigationSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'user-interaction')
		expect(navigationSpans[0]).toHaveSpanAttribute(RumSemConv.PREV_HREF, url)
		expect(navigationSpans[0]).toHaveSpanAttribute(RumSemConv.LOCATION_HREF, `${url}#a`)
		expect(navigationSpans[1]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'user-interaction')
		expect(navigationSpans[1]).toHaveSpanAttribute(RumSemConv.PREV_HREF, `${url}#a`)
		expect(navigationSpans[1]).toHaveSpanAttribute(RumSemConv.LOCATION_HREF, `${url}#b`)
		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('handles history navigation', async ({ recordPage }) => {
		await recordPage.goTo('/user-interaction/history.ejs')

		await recordPage.locator('#btnGoToPage').click()
		await recordPage.locator('#btnGoBack').click()
		await recordPage.locator('#btnGoForward').click()

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'routeChange').length === 3)
		const navigationSpans = recordPage.receivedSpans.filter((span) => span.name === 'routeChange')

		expect(navigationSpans).toHaveLength(3)
		expect(navigationSpans[1]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'user-interaction')
		expect(navigationSpans[1]).toHaveSpanAttribute(
			RumSemConv.PREV_HREF,
			'http://localhost:3000/user-interaction/history.ejs#another-page',
		)
		expect(navigationSpans[1]).toHaveSpanAttribute(
			RumSemConv.LOCATION_HREF,
			'http://localhost:3000/user-interaction/history.ejs',
		)
		expect(navigationSpans[2]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'user-interaction')
		expect(navigationSpans[2]).toHaveSpanAttribute(
			RumSemConv.PREV_HREF,
			'http://localhost:3000/user-interaction/history.ejs',
		)
		expect(navigationSpans[2]).toHaveSpanAttribute(
			RumSemConv.LOCATION_HREF,
			'http://localhost:3000/user-interaction/history.ejs#another-page',
		)
	})
})
