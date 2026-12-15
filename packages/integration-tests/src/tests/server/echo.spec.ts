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

test('echoes a JSON request as a string in the response body field', async ({ request }) => {
	const response = await request.post(`${baseUrl}/echo`, {
		data: { label: 'fixture metadata', test: false },
	})

	expect(response.ok()).toBe(true)
	expect(response.headers()['content-type']).toMatch(/^application\/json\b/)
	expect(response.headers()['x-content-type-options']).toBe('nosniff')
	expect(await response.json()).toEqual({ body: '{"label":"fixture metadata","test":false}' })
})

test('preserves quotes and line breaks in an echoed text request', async ({ request }) => {
	const text = 'fixture "text"\nsecond line'
	const response = await request.post(`${baseUrl}/echo`, {
		data: text,
		headers: { 'content-type': 'text/plain' },
	})

	expect(response.ok()).toBe(true)
	expect(response.headers()['content-type']).toMatch(/^application\/json\b/)
	expect(response.headers()['x-content-type-options']).toBe('nosniff')
	expect(await response.json()).toEqual({ body: text })
})

test('echoes the traceparent header as supplied', async ({ request }) => {
	const traceparent = 'fixture trace header'
	const response = await request.get(`${baseUrl}/echo-traceparent`, { headers: { traceparent } })

	expect(response.ok()).toBe(true)
	expect(response.headers()['content-type']).toMatch(/^application\/json\b/)
	expect(response.headers()['x-content-type-options']).toBe('nosniff')
	expect(await response.json()).toEqual({ traceparent })
})

test('returns null when traceparent is absent', async ({ request }) => {
	const response = await request.get(`${baseUrl}/echo-traceparent`)

	expect(response.ok()).toBe(true)
	expect(await response.json()).toEqual({ traceparent: null })
})
