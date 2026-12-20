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

import { hrTimeToMilliseconds } from '@opentelemetry/core'
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import { expect } from '@playwright/test'
import * as RumSemConv from '@splunk/rum-semantic-conventions'

import { BROWSER_NAVIGATION_ATTRIBUTES, expectBrowserNavigationAttributes } from '../../utils/browser-navigation'
import { expectDefined, test } from '../../utils/test'
import { timesMakeSense } from '../../utils/time-make-sense'

test.describe('docload', () => {
	test('documentLoad uses the manual completion timestamp without changing its load duration', async ({
		recordPage,
	}) => {
		await recordPage.goTo('/docload/docload-manual-completion.ejs')
		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === 'documentLoad'))

		const documentLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'documentLoad')
		const pageLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'pageLoad')
		expectDefined(documentLoadSpan)
		expectDefined(pageLoadSpan)
		expectBrowserNavigationAttributes(documentLoadSpan, {
			completionSource: 'manual',
			status: 'completed',
		})
		expectBrowserNavigationAttributes(pageLoadSpan, {
			completionSource: 'manual',
			status: 'completed',
		})
		const browserLoadDuration = await recordPage.evaluate(() => {
			const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
			return navigation.loadEventEnd - navigation.fetchStart
		})
		expect(Number(documentLoadSpan.attributes[BROWSER_NAVIGATION_ATTRIBUTES.pageCompletionTime])).toBeGreaterThan(
			200,
		)
		expect(Math.abs(hrTimeToMilliseconds(documentLoadSpan.duration) - browserLoadDuration)).toBeLessThan(5)
		expect(await recordPage.evaluate(() => (window as any).manualDocumentLoadResult)).toBe(true)
	})

	test('hidden pages flush interrupted manual document-load spans', async ({ recordPage }) => {
		await recordPage.goTo('/docload/docload-manual-interruption.ejs')
		await recordPage.changeVisibilityInTab('hidden', true)
		await recordPage.changeVisibilityInTab('visible')

		await recordPage.waitForSpans(
			(spans) =>
				['documentFetch', 'documentLoad', 'pageLoad'].every((name) =>
					spans.some((span) => span.name === name),
				) &&
				spans.some((span) => span.name === 'resourceFetch' && span.attributes.component === 'document-load'),
		)

		for (const name of ['documentLoad', 'pageLoad']) {
			const span = recordPage.receivedSpans.find((candidate) => candidate.name === name)
			expectDefined(span)
			expectBrowserNavigationAttributes(span, {
				completionSource: 'manual',
				status: 'interrupted',
			})
		}

		const pageLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'pageLoad')
		const documentFetchSpan = recordPage.receivedSpans.find((span) => span.name === 'documentFetch')
		const resourceFetchSpan = recordPage.receivedSpans.find(
			(span) =>
				span.name === 'resourceFetch' &&
				span.attributes.component === 'document-load' &&
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('splunk-black.png?delay=300'),
		)

		expectDefined(pageLoadSpan)
		expectDefined(documentFetchSpan)
		expectDefined(resourceFetchSpan)
		for (const span of [documentFetchSpan, resourceFetchSpan]) {
			expect(span).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, pageLoadSpan.spanId)
			expect(span).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pctRelevant, true)
		}
	})

	test('resources before load event are correctly captured', async ({ recordPage }) => {
		await recordPage.goTo('/docload/docload-all.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'documentLoad').length === 1)
		const docLoadSpans = recordPage.receivedSpans.filter((span) => span.name === 'documentLoad')
		const docFetchSpan = recordPage.receivedSpans.find((span) => span.name === 'documentFetch')

		expect(docLoadSpans).toHaveLength(1)
		expectDefined(docFetchSpan)
		expect(docFetchSpan.attributes[BROWSER_NAVIGATION_ATTRIBUTES.pctRelevant]).toBeUndefined()

		const resources = ['css-font-img.css', 'splunk-black.png?delay=300', 'iframe.ejs', 'splunk.woff']
		for (const urlEnd of resources) {
			const resourceSpan = recordPage.receivedSpans.find(
				(span) =>
					span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] &&
					String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith(urlEnd),
			)

			expect(resourceSpan, `${urlEnd} span should exist`).toBeDefined()
			expect(docLoadSpans[0].traceId, `${urlEnd} has correct traceId`).toBe(resourceSpan!.traceId)
			expect(resourceSpan!.attributes[BROWSER_NAVIGATION_ATTRIBUTES.pctRelevant]).toBeUndefined()
		}

		const ignoredResources = ['/some-data', '/some-data?delay=1', '/api/v2/spans']
		for (const urlEnd of ignoredResources) {
			const resourceSpans = recordPage.receivedSpans.filter(
				(span) =>
					span.attributes[RumSemConv.COMPONENT] === 'document-load' &&
					typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
					String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith(urlEnd),
			)

			expect(resourceSpans, `${urlEnd} is not captured`).toHaveLength(0)
		}
	})

	test('documentFetch, resourceFetch, and documentLoad spans', async ({ browserName, recordPage }) => {
		await recordPage.goTo('/docload/docload.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'documentLoad').length === 1)
		const docLoadSpans = recordPage.receivedSpans.filter((span) => span.name === 'documentLoad')
		const docFetchSpans = recordPage.receivedSpans.filter((span) => span.name === 'documentFetch')
		const pageLoadSpans = recordPage.receivedSpans.filter((span) => span.name === 'pageLoad')

		const scriptFetchSpans = recordPage.receivedSpans.filter(
			(span) =>
				span.name === 'resourceFetch' &&
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).includes('splunk-otel-web.js'),
		)
		const brokenImageFetchSpans = recordPage.receivedSpans.filter(
			(span) =>
				span.name === 'resourceFetch' &&
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).includes('/nosuchimage.jpg'),
		)

		expect(scriptFetchSpans).toHaveLength(1)

		// Firefox and Webkit reports broken image resource twice
		if (browserName === 'firefox' || browserName === 'webkit') {
			expect(brokenImageFetchSpans.length).toBeGreaterThanOrEqual(1)
		} else {
			expect(brokenImageFetchSpans).toHaveLength(1)
		}

		expect(docFetchSpans).toHaveLength(1)
		expect(docLoadSpans).toHaveLength(1)
		expect(pageLoadSpans).toHaveLength(1)
		expect(docLoadSpans[0].traceId.match(/[a-f0-9]+/), 'Checking sanity of traceId').toBeTruthy()
		expect(docLoadSpans[0].spanId.match(/[a-f0-9]+/), 'Checking sanity of spanId').toBeTruthy()
		expect(docFetchSpans[0].traceId).toBe(docLoadSpans[0].traceId)
		expect(docFetchSpans[0].parentSpanId).toBe(docLoadSpans[0].spanId)
		expect(docLoadSpans[0]).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.operation, 'documentLoad')
		expect(docFetchSpans[0]).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.operation, 'documentLoad')
		expect(docFetchSpans[0]).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, pageLoadSpans[0].spanId)
		expect(docFetchSpans[0]).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pctRelevant, true)
		expect(docFetchSpans[0].startTime).toEqual(docLoadSpans[0].startTime)
		expect(pageLoadSpans[0].startTime).toEqual(docLoadSpans[0].startTime)
		expect(recordPage.receivedSpans.indexOf(pageLoadSpans[0])).toBeLessThan(
			recordPage.receivedSpans.indexOf(docLoadSpans[0]),
		)
		expect(hrTimeToMilliseconds(pageLoadSpans[0].duration)).toBeCloseTo(
			Number(pageLoadSpans[0].attributes[BROWSER_NAVIGATION_ATTRIBUTES.pageCompletionTime]),
			5,
		)
		expect(pageLoadSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'document-load')
		expectBrowserNavigationAttributes(pageLoadSpans[0], { status: 'completed' })
		for (const attributeName of Object.values(BROWSER_NAVIGATION_ATTRIBUTES)) {
			expect(pageLoadSpans[0].attributes[attributeName]).toEqual(docLoadSpans[0].attributes[attributeName])
		}

		expect(scriptFetchSpans).toHaveLength(1)
		expect(scriptFetchSpans[0].traceId).toBe(docLoadSpans[0].traceId)
		expect(scriptFetchSpans[0].parentSpanId).toBe(docLoadSpans[0].spanId)
		expect(scriptFetchSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'document-load')
		expect(scriptFetchSpans[0]).toHaveSpanAttribute(
			RumSemConv.LOCATION_HREF,
			'http://localhost:3000/docload/docload.ejs',
		)
		expect(scriptFetchSpans[0]).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.operation, 'documentLoad')
		expect(scriptFetchSpans[0]).toHaveSpanAttribute(
			BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId,
			pageLoadSpans[0].spanId,
		)
		// All fetch spans emitted by document-load instrumentation belong to its page-load PCT batch.
		expect(scriptFetchSpans[0]).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pctRelevant, true)
		if (browserName !== 'webkit') {
			// Webkit does not support https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/responseStatus
			expect(
				Number.parseInt(String(scriptFetchSpans[0].attributes[OtelIncubatingSemConv.ATTR_HTTP_STATUS_CODE])),
			).toBe(200)
			expect(scriptFetchSpans[0]).toHaveSpanAttribute(RumSemConv.HTTP_CACHE_HIT, false)
		}

		expect(brokenImageFetchSpans.length).toBeGreaterThanOrEqual(1)
		expect(brokenImageFetchSpans[0].traceId).toBe(docLoadSpans[0].traceId)
		expect(brokenImageFetchSpans[0].parentSpanId).toBe(docLoadSpans[0].spanId)
		expect(brokenImageFetchSpans[0]).toHaveSpanAttribute(
			RumSemConv.LOCATION_HREF,
			'http://localhost:3000/docload/docload.ejs',
		)
		expect(brokenImageFetchSpans[0]).toHaveSpanAttribute(
			BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId,
			pageLoadSpans[0].spanId,
		)
		expect(brokenImageFetchSpans[0]).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pctRelevant, true)
		if (browserName !== 'webkit') {
			// Webkit does not support https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/responseStatus
			expect(
				Number.parseInt(
					String(brokenImageFetchSpans[0].attributes[OtelIncubatingSemConv.ATTR_HTTP_STATUS_CODE]),
				),
			).toBe(404)
		}

		expect(docFetchSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'document-load')
		expect(docFetchSpans[0]).toHaveSpanAttribute(
			OtelIncubatingSemConv.ATTR_HTTP_URL,
			'http://localhost:3000/docload/docload.ejs',
		)
		expect(docFetchSpans[0]).toHaveSpanAttribute(
			RumSemConv.LOCATION_HREF,
			'http://localhost:3000/docload/docload.ejs',
		)
		expect(docLoadSpans[0]).toHaveSpanAttribute(
			OtelIncubatingSemConv.ATTR_HTTP_URL,
			'http://localhost:3000/docload/docload.ejs',
		)
		expect(docLoadSpans[0]).toHaveSpanAttribute(
			RumSemConv.LOCATION_HREF,
			'http://localhost:3000/docload/docload.ejs',
		)

		timesMakeSense(docFetchSpans[0].events, 'domainLookupStart', 'domainLookupEnd')
		timesMakeSense(docFetchSpans[0].events, 'connectStart', 'connectEnd')
		timesMakeSense(docFetchSpans[0].events, 'requestStart', 'responseStart')
		timesMakeSense(docFetchSpans[0].events, 'responseStart', 'responseEnd')
		timesMakeSense(docFetchSpans[0].events, 'fetchStart', 'responseEnd')

		expect(docFetchSpans[0]).toHaveSpanAttribute(RumSemConv.LINK_TRACE_ID)
		expect(docFetchSpans[0]).toHaveSpanAttribute(RumSemConv.LINK_SPAN_ID)
		if (browserName !== 'webkit') {
			// Webkit does not support https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/responseStatus
			expect(
				Number.parseInt(String(docFetchSpans[0].attributes[OtelIncubatingSemConv.ATTR_HTTP_STATUS_CODE])),
			).toBe(200)
		}

		expect(
			Number.parseInt(
				String(scriptFetchSpans[0].attributes[OtelIncubatingSemConv.ATTR_HTTP_RESPONSE_CONTENT_LENGTH]),
			),
		).toBeGreaterThan(0)

		expect(docLoadSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'document-load')
		expect(docLoadSpans[0]).toHaveSpanAttribute(
			RumSemConv.LOCATION_HREF,
			'http://localhost:3000/docload/docload.ejs',
		)
		expect(docLoadSpans[0]).toHaveSpanAttributeMatching(RumSemConv.SCREEN_XY, /[0-9]+x[0-9]+/)

		if (browserName !== 'webkit') {
			// WebKit reports domInteractive, domContentLoadedEventStart/End, and domComplete as 0
			// in PerformanceNavigationTiming, so the OTel SDK skips adding them as span events
			// (they appear before fetchStart, failing the perfTime >= refTime check).
			timesMakeSense(docLoadSpans[0].events, 'domContentLoadedEventStart', 'domContentLoadedEventEnd')
			timesMakeSense(docLoadSpans[0].events, 'fetchStart', 'domInteractive')
			timesMakeSense(docLoadSpans[0].events, 'fetchStart', 'domComplete')
		}

		timesMakeSense(docLoadSpans[0].events, 'loadEventStart', 'loadEventEnd')

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('fetch started before the load event receives the pageLoad span ID', async ({ recordPage }) => {
		const fetchUrl = 'http://localhost:3000/some-data?delay=100&resource=early-fetch'
		await recordPage.goTo('/docload/docload-early-fetch.ejs')

		await recordPage.waitForSpans(
			(spans) =>
				spans.some((span) => span.name === 'pageLoad') &&
				spans.some((span) => span.name === 'documentLoad') &&
				spans.some(
					(span) =>
						span.attributes.component === 'fetch' &&
						span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === fetchUrl,
				),
		)

		const readyStateAtFetch = await recordPage.evaluate(
			() => (window as typeof window & { earlyFetchReadyState?: DocumentReadyState }).earlyFetchReadyState,
		)
		const navigationEntryReadsDuringInit = await recordPage.evaluate(
			() =>
				(window as typeof window & { navigationEntryReadsDuringInit?: number }).navigationEntryReadsDuringInit,
		)
		const pageLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'pageLoad')
		const documentLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'documentLoad')
		const fetchSpan = recordPage.receivedSpans.find(
			(span) =>
				span.attributes.component === 'fetch' &&
				span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === fetchUrl,
		)

		expect(readyStateAtFetch).toBe('loading')
		expect(navigationEntryReadsDuringInit).toBeGreaterThan(0)
		expectDefined(pageLoadSpan)
		expectDefined(documentLoadSpan)
		expectDefined(fetchSpan)
		expect(fetchSpan).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, pageLoadSpan.spanId)
		expect(fetchSpan).not.toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, documentLoadSpan.spanId)
	})

	test('ignoring resource URLs', async ({ recordPage }) => {
		await recordPage.goTo('/docload/docload-ignored.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'documentFetch').length === 1)
		const ignoredResourceFetchSpans = recordPage.receivedSpans.filter(
			(span) =>
				span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] ===
				'http://localhost:3000/non-impactful-resource.jpg',
		)

		expect(ignoredResourceFetchSpans).toHaveLength(0)
	})

	test('PCT-ignored document-load resources retain their page span ID and relevance', async ({ recordPage }) => {
		await recordPage.goTo('/docload/docload-pct-ignored.ejs')

		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === 'documentLoad'))
		const docLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'documentLoad')
		const pageLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'pageLoad')
		const ignoredResourceSpan = recordPage.receivedSpans.find(
			(span) =>
				span.name === 'resourceFetch' &&
				span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] ===
					'http://localhost:3000/non-impactful-resource.jpg',
		)

		expectDefined(docLoadSpan)
		expectDefined(pageLoadSpan)
		expectDefined(ignoredResourceSpan)
		expect(ignoredResourceSpan).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, pageLoadSpan.spanId)
		expect(ignoredResourceSpan).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pctRelevant, true)
	})

	test('document resources retain their starting navigation across overlapping navigations', async ({
		recordPage,
	}) => {
		const resourceUrl =
			'http://localhost:3001/user-interaction/assets/splunk-black.png?delay=1500&noCache&resource=document-load-overlap'
		await recordPage.goTo('/docload/docload-overlapping-navigation.ejs')

		await recordPage.waitForSpans(
			(spans) =>
				spans.some((span) => span.name === 'documentLoad') &&
				spans.some((span) => span.name === 'routeChange') &&
				spans.some(
					(span) =>
						span.name === 'resourceFetch' &&
						span.attributes[RumSemConv.COMPONENT] === 'document-load' &&
						span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === resourceUrl,
				),
		)

		const docLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'documentLoad')
		const pageLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'pageLoad')
		const routeChangeSpan = recordPage.receivedSpans.find((span) => span.name === 'routeChange')
		const resourceSpan = recordPage.receivedSpans.find(
			(span) =>
				span.name === 'resourceFetch' &&
				span.attributes[RumSemConv.COMPONENT] === 'document-load' &&
				span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === resourceUrl,
		)

		expectDefined(docLoadSpan)
		expectDefined(pageLoadSpan)
		expectDefined(routeChangeSpan)
		expectDefined(resourceSpan)
		expect(resourceSpan).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, pageLoadSpan.spanId)
		expect(resourceSpan).not.toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, routeChangeSpan.spanId)
	})

	test('document fetch retains its starting navigation when the response crosses a route navigation', async ({
		recordPage,
	}) => {
		await recordPage.goTo('/docload/docload-streamed-navigation.ejs')

		await recordPage.waitForSpans(
			(spans) =>
				spans.some((span) => span.name === 'documentLoad') &&
				spans.some((span) => span.name === 'documentFetch') &&
				spans.some((span) => span.name === 'routeChange'),
		)

		const docLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'documentLoad')
		const pageLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'pageLoad')
		const docFetchSpan = recordPage.receivedSpans.find((span) => span.name === 'documentFetch')
		const routeChangeSpan = recordPage.receivedSpans.find((span) => span.name === 'routeChange')

		expectDefined(docLoadSpan)
		expectDefined(pageLoadSpan)
		expectDefined(docFetchSpan)
		expectDefined(routeChangeSpan)
		expect(docFetchSpan).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, pageLoadSpan.spanId)
		expect(docFetchSpan).not.toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageSpanId, routeChangeSpan.spanId)
	})

	test('documentLoad span has docLoad duration on empty page', async ({ recordPage }) => {
		await recordPage.goTo('/docload/docload-empty.ejs')

		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === 'documentLoad'))

		const docLoadSpan = recordPage.receivedSpans.find((span) => span.name === 'documentLoad')
		expectDefined(docLoadSpan)
		expectBrowserNavigationAttributes(docLoadSpan, { status: 'completed' })

		const pct = Number(docLoadSpan.attributes[BROWSER_NAVIGATION_ATTRIBUTES.pageCompletionTime])
		expect(pct).toBeGreaterThan(0)

		// pct and the documentLoad span use the same navigation timing values, but Firefox can
		// expose snapshots that differ by a few milliseconds while the load event is settling.
		const durationMs = hrTimeToMilliseconds(docLoadSpan.duration)
		expect(Math.abs(pct - durationMs)).toBeLessThanOrEqual(5)
	})

	test('module can be disabled', async ({ recordPage }) => {
		await recordPage.goTo('/docload/docload.ejs?disableInstrumentation=document')

		await recordPage.waitForTimeoutAndFlushData(1000)
		const documentSpans = recordPage.receivedSpans.filter(
			(span) => span.attributes[RumSemConv.COMPONENT] === 'document-load',
		)

		expect(documentSpans).toHaveLength(0)
		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})
})
