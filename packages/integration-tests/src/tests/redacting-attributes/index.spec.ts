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

import { test } from '../../utils/test'

test.describe('redacting-attributes', () => {
	test('with custom exporter', async ({ recordPage }) => {
		await recordPage.goTo('/redacting-attributes/index.ejs')

		await recordPage.locator('#btnClick').click()

		await recordPage.waitForSpans((spans) => spans.some((s) => s.name === 'click'))
		const receivedSpans = recordPage.receivedSpans
		const clickSpans = receivedSpans.filter((span) => span.name === 'click')

		expect(clickSpans.every((s) => s.attributes['http.url'] === '[redacted]')).toBe(true)
	})

	test('keeps legacy URL redaction and preserves the application response body', async ({ recordPage }) => {
		await recordPage.goTo('/redacting-attributes/index.ejs')
		const body = await recordPage.evaluate(async () => {
			const response = await fetch('/timing-resource?private=redaction-probe')
			return response.json()
		})
		expect(body).toEqual({ resource: 'timing-test' })

		await recordPage.waitForSpans((spans) => spans.some((span) => span.attributes.component === 'fetch'))
		const fetchSpan = recordPage.receivedSpans.find((span) => span.attributes.component === 'fetch')
		expect(fetchSpan?.attributes['http.url']).toBe('[redacted]')
		expect(fetchSpan?.attributes['test.fetch.response.status']).toBe(200)
		expect(fetchSpan?.attributes).not.toHaveProperty('url.full')
		expect(JSON.stringify(fetchSpan)).not.toContain('redaction-probe')
	})
})
