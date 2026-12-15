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
import { expect, test } from '@playwright/test'

const baseUrl = 'http://localhost:3000'
const traceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'

test('echoes only the boolean fixture field as JSON', async ({ request }) => {
	const response = await request.post(`${baseUrl}/echo`, {
		data: { label: 'fixture metadata', test: false },
	})

	expect(response.ok()).toBe(true)
	expect(response.headers()['content-type']).toMatch(/^application\/json\b/)
	expect(response.headers()['x-content-type-options']).toBe('nosniff')
	expect(await response.json()).toEqual({ test: false })
})

test('rejects an echo body without a boolean fixture field', async ({ request }) => {
	const response = await request.post(`${baseUrl}/echo`, {
		data: { test: 'fixture text' },
	})

	expect(response.status()).toBe(400)
	expect(response.headers()['content-type']).toMatch(/^application\/json\b/)
	expect(await response.json()).toEqual({ error: 'Expected a JSON object with a boolean test property' })
})

test('echoes a valid traceparent as JSON', async ({ request }) => {
	const response = await request.get(`${baseUrl}/echo-traceparent`, { headers: { traceparent } })

	expect(response.ok()).toBe(true)
	expect(response.headers()['content-type']).toMatch(/^application\/json\b/)
	expect(response.headers()['x-content-type-options']).toBe('nosniff')
	expect(await response.json()).toEqual({ traceparent })
})

test('returns null for a malformed or missing traceparent', async ({ request }) => {
	const malformed = await request.get(`${baseUrl}/echo-traceparent`, {
		headers: { traceparent: `${traceparent.slice(0, -1)}z` },
	})
	const missing = await request.get(`${baseUrl}/echo-traceparent`)

	expect(malformed.ok()).toBe(true)
	expect(await malformed.json()).toEqual({ traceparent: null })
	expect(missing.ok()).toBe(true)
	expect(await missing.json()).toEqual({ traceparent: null })
})
