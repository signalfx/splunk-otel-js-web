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

import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import { expect } from '@playwright/test'
import * as RumSemConv from '@splunk/rum-semantic-conventions'

import { test } from '../../utils/test'
import { timesMakeSense } from '../../utils/time-make-sense'

test.describe('fetch', () => {
	test('ends the span at Resource Timing responseEnd when response processing is delayed', async ({ recordPage }) => {
		await recordPage.goTo('/fetch/fetch.ejs')

		const { blockedUntil, body, responseEnd, url } = await recordPage.evaluate(async () => {
			const requestUrl = new URL(`/fetch/delayed-body?cacheBust=${Date.now()}`, location.href).href
			const response = await fetch(requestUrl)
			const busyUntil = performance.now() + 500
			while (performance.now() < busyUntil) {
				// Keep the main thread busy while the final response bytes arrive.
			}

			const responseBody = await response.text()
			const entry = performance
				.getEntriesByName(requestUrl)
				.find((candidate): candidate is PerformanceResourceTiming => candidate.entryType === 'resource')

			return {
				blockedUntil: performance.timeOrigin + busyUntil,
				body: responseBody,
				responseEnd: entry && performance.timeOrigin + entry.responseEnd,
				url: requestUrl,
			}
		})

		expect(body).toBe('first-last')
		expect(responseEnd).toBeDefined()
		expect(responseEnd).toBeLessThan(blockedUntil - 250)

		await recordPage.waitForSpans((spans) => spans.some((span) => span.attributes['http.url'] === url))
		const fetchSpan = recordPage.receivedSpans.find((span) => span.attributes['http.url'] === url)
		expect(fetchSpan).toBeDefined()
		const spanEnd = fetchSpan!.endTime[0] * 1000 + fetchSpan!.endTime[1] / 1_000_000
		expect(Math.abs(spanEnd - responseEnd!)).toBeLessThan(2)
		expect(spanEnd).toBeLessThan(blockedUntil - 250)
	})

	test('span created for fetch includes all properties', async ({ recordPage }) => {
		await recordPage.goTo('/fetch/fetch.ejs')

		await recordPage.waitForSpans(
			(spans) =>
				spans.filter(
					(span) =>
						span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'http://localhost:3000/some-data',
				).length === 1,
		)
		const fetchSpans = recordPage.receivedSpans.filter(
			(span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'http://localhost:3000/some-data',
		)

		expect(fetchSpans).toHaveLength(1)
		expect(fetchSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'fetch')
		expect(fetchSpans[0]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_STATUS_CODE, 200)
		expect(fetchSpans[0]).toHaveSpanAttribute(RumSemConv.HTTP_STATUS_TEXT, 'OK')
		expect(fetchSpans[0]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_METHOD, 'GET')
		expect(fetchSpans[0]).toHaveSpanAttribute(
			OtelIncubatingSemConv.ATTR_HTTP_URL,
			'http://localhost:3000/some-data',
		)
		expect(fetchSpans[0]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_RESPONSE_CONTENT_LENGTH, 49)
		expect(fetchSpans[0].attributes['browser.resource.cross_origin_timing_restricted']).toBeUndefined()
		expect(fetchSpans[0]).toHaveSpanAttribute(RumSemConv.LINK_TRACE_ID)
		expect(fetchSpans[0]).toHaveSpanAttribute(RumSemConv.LINK_SPAN_ID)

		timesMakeSense(fetchSpans[0].events, 'domainLookupStart', 'domainLookupEnd')
		timesMakeSense(fetchSpans[0].events, 'connectStart', 'connectEnd')
		timesMakeSense(fetchSpans[0].events, 'requestStart', 'responseStart')
		timesMakeSense(fetchSpans[0].events, 'responseStart', 'responseEnd')
		timesMakeSense(fetchSpans[0].events, 'fetchStart', 'responseEnd')

		// TODO: secure server is not available in our test environment
		// timesMakeSense(fetchSpans[0].events, 'secureConnectionStart', 'connectEnd')

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('classifies timing restrictions for cross-origin fetch resources', async ({ recordPage }) => {
		await recordPage.goTo('/fetch/fetch.ejs')

		const resourceUrls = await recordPage.evaluate(async () => {
			const cacheKey = Date.now()
			const urls = ['off', 'on'].map(
				(tao) => `http://localhost:3001/timing-resource?tao=${tao}&noCache=${cacheKey}`,
			)

			await Promise.all(urls.map((url) => fetch(url).then((response) => response.arrayBuffer())))

			return urls
		})

		await recordPage.waitForSpans((spans) =>
			resourceUrls.every((url) =>
				spans.some((span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === url),
			),
		)
		const timingEntries = await recordPage.evaluate(
			(urls) =>
				urls.map((url) => {
					const entry = performance.getEntriesByName(url)[0] as PerformanceResourceTiming | undefined
					return (
						entry && {
							decodedBodySize: entry.decodedBodySize,
							encodedBodySize: entry.encodedBodySize,
							requestStart: entry.requestStart,
							responseStart: entry.responseStart,
							transferSize: entry.transferSize,
						}
					)
				}),
			resourceUrls,
		)
		const resourceSpans = recordPage.receivedSpans.filter((span) =>
			resourceUrls.includes(String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL])),
		)
		expect(resourceSpans).toHaveLength(2)

		const timingRestrictedSpan = resourceSpans.find(
			(span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === resourceUrls[0],
		)
		const timingExposedSpan = resourceSpans.find(
			(span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === resourceUrls[1],
		)
		const [restrictedEntry, exposedEntry] = timingEntries
		expect(restrictedEntry?.requestStart).toBe(0)
		expect(restrictedEntry?.responseStart).toBe(0)
		expect(exposedEntry?.requestStart).toBeGreaterThan(0)
		expect(exposedEntry?.responseStart).toBeGreaterThan(0)

		const restrictedSizes = [
			restrictedEntry?.transferSize,
			restrictedEntry?.encodedBodySize,
			restrictedEntry?.decodedBodySize,
		]
		expect(restrictedSizes.every((size) => typeof size === 'number' && Number.isFinite(size))).toBe(true)
		const expectedRestrictedValue = restrictedSizes.every((size) => size === 0) ? true : undefined
		expect(timingRestrictedSpan?.attributes['browser.resource.cross_origin_timing_restricted']).toBe(
			expectedRestrictedValue,
		)
		const timingUnavailableReason = timingRestrictedSpan?.attributes['browser.resource.timing_unavailable_reason']
		if (expectedRestrictedValue) {
			expect(timingUnavailableReason).toBe('cross_origin_timing_restricted')
		} else {
			expect([
				'resource_timing_buffer_full',
				'resource_timing_entry_missing',
				'timing_details_missing',
			]).toContain(timingUnavailableReason)
		}

		expect(timingExposedSpan?.attributes['browser.resource.cross_origin_timing_restricted']).toBeUndefined()
	})

	test('identifies opaque no-cors responses as unavailable timing evidence', async ({ recordPage }) => {
		await recordPage.goTo('/fetch/fetch.ejs')

		const { opaqueUrl, responseType } = await recordPage.evaluate(async () => {
			const url = `http://localhost:3001/timing-resource?noCache=${Date.now()}`
			const response = await fetch(url, { mode: 'no-cors' })
			return { opaqueUrl: url, responseType: response.type }
		})
		expect(responseType).toBe('opaque')

		await recordPage.waitForSpans((spans) =>
			spans.some((span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === opaqueUrl),
		)
		const opaqueSpan = recordPage.receivedSpans.find(
			(span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === opaqueUrl,
		)
		expect(opaqueSpan?.attributes['browser.resource.timing_unavailable_reason']).toBe('opaque_response')
	})

	test('fetch request can be ignored', async ({ recordPage }) => {
		await recordPage.goTo('/fetch/fetch-ignored.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'guard-span').length === 1)

		const fetchSpans = recordPage.receivedSpans.filter((span) =>
			['http://localhost:3000/some-data', 'http://localhost:3000/no-server-timings'].includes(
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]),
			),
		)
		const guardSpans = recordPage.receivedSpans.filter((span) => span.name === 'guard-span')

		expect(fetchSpans).toHaveLength(0)
		expect(guardSpans).toHaveLength(1)
	})

	test('can be disabled (with xhr switch)', async ({ recordPage }) => {
		await recordPage.goTo('/fetch/fetch.ejs?disableInstrumentation=xhr,fetch')
		await recordPage.waitForTimeout(1000)

		const xhrSpans = recordPage.receivedSpans.filter(
			(span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'http://localhost:3000/some-data',
		)

		expect(xhrSpans).toHaveLength(0)
	})

	test('request body exists in request object (open-telemetry/opentelemetry-js#2411)', async ({ recordPage }) => {
		await recordPage.goTo('/fetch/fetch-post.ejs')
		await recordPage.waitForSpans(
			(spans) =>
				spans.filter(
					(span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'http://localhost:3000/echo',
				).length === 1,
		)

		const resultElementText = await recordPage.locator('#result').textContent()

		expect(resultElementText).toBe('{"test":true}')
	})

	test('fetch reported over CORS', async ({ recordPage }) => {
		const url = new URL('/fetch/fetch.ejs', 'http://localhost:3001')
		url.searchParams.set('beaconEndpoint', 'http://localhost:3000/api/v2/spans')

		await recordPage.goTo(url.toString())
		await recordPage.waitForSpans(
			(spans) =>
				spans.filter(
					(span) =>
						span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'http://localhost:3001/some-data',
				).length === 1,
		)

		const fetchSpans = recordPage.receivedSpans.filter(
			(span) => span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'http://localhost:3001/some-data',
		)

		expect(fetchSpans).toHaveLength(1)
		expect(fetchSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'fetch')
		expect(fetchSpans[0]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_STATUS_CODE, 200)
		expect(fetchSpans[0]).toHaveSpanAttribute(RumSemConv.HTTP_STATUS_TEXT, 'OK')
		expect(fetchSpans[0]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_METHOD, 'GET')
		expect(fetchSpans[0]).toHaveSpanAttribute(OtelIncubatingSemConv.ATTR_HTTP_HOST, 'localhost:3001')

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})
})
