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
import { parseOtlpPayload } from '@test-utils/otlp-types.js'

test('correlates recorder uploads with the Browser RUM session', async ({ page }) => {
	const traceUploads: ReturnType<typeof parseOtlpPayload> = []
	await page.route('**/api/v2/spans', async (route) => {
		const body = route.request().postData()
		if (body) {
			traceUploads.push(...parseOtlpPayload(body))
		}

		await route.fulfill({ status: 200 })
	})
	const replayResponse = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/rumreplay',
	)
	await page.goto('http://localhost:3000/session-recorder/session-recorder.ejs')
	const upload = await replayResponse
	expect(upload.ok()).toBe(true)
	const recordingSpan = () => traceUploads.find((span) => span.name === 'splunk.sessionReplay.isRecording')
	await expect.poll(recordingSpan).toBeDefined()

	const sessionId = recordingSpan()?.attributes['splunk.rumSessionId']
	expect(sessionId).toEqual(expect.any(String))
	expect(await upload.json()).toEqual({ sessionId })
})
