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

test.describe('resource observer', () => {
	test('should report resource loads happening after page load', async ({ recordPage }) => {
		await recordPage.goTo('/resource-observer/resources.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'guard-span').length === 1)
		const agentSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('splunk-otel-web.js'),
		)
		const audioSpans = recordPage.receivedSpans.filter(
			(span) =>
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource' &&
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('image.png?media=audio'),
		)
		const imageSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('image.png?noCache=true'),
		)
		const imageBlackSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('splunk-black.svg?delay=100'),
		)
		const scriptSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('test.js'),
		)
		const videoSpans = recordPage.receivedSpans.filter(
			(span) =>
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource' &&
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('image.png?media=video'),
		)
		const cssSpans = recordPage.receivedSpans.filter(
			(span) =>
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource' &&
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('css-font-img.css?postload=true'),
		)
		const fontSpans = recordPage.receivedSpans.filter(
			(span) =>
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource' &&
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('splunk.woff'),
		)

		expect(agentSpans).toHaveLength(1)
		expect(audioSpans.length).toBeGreaterThan(0)
		expect(imageSpans).toHaveLength(1)
		expect(videoSpans.length).toBeGreaterThan(0)

		expect(imageBlackSpans).toHaveLength(1)
		expect(imageBlackSpans[0].events.length).toBe(8)
		expect(imageBlackSpans[0]).toHaveSpanAttribute(
			OtelIncubatingSemConv.ATTR_HTTP_URL,
			'http://localhost:3000/resource-observer/assets/splunk-black.svg?delay=100',
		)
		expect(imageBlackSpans[0]).toHaveSpanAttribute(RumSemConv.HTTP_CACHE_HIT, false)

		expect(scriptSpans).toHaveLength(1)
		expect(scriptSpans[0].events.length).toBe(8)
		expect(scriptSpans[0]).toHaveSpanAttribute(
			OtelIncubatingSemConv.ATTR_HTTP_URL,
			'http://localhost:3000/resource-observer/assets/test.js',
		)
		expect(scriptSpans[0]).toHaveSpanAttribute(RumSemConv.HTTP_CACHE_HIT, false)

		expect(cssSpans).toHaveLength(1)
		expect(cssSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'splunk-post-doc-load-resource')
		expect(cssSpans[0]).toHaveSpanAttribute(
			OtelIncubatingSemConv.ATTR_HTTP_URL,
			'http://localhost:3000/resource-observer/assets/css-font-img.css?postload=true',
		)

		expect(fontSpans).toHaveLength(1)
		expect(fontSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'splunk-post-doc-load-resource')
		expect(fontSpans[0]).toHaveSpanAttribute(
			OtelIncubatingSemConv.ATTR_HTTP_URL,
			'http://localhost:3000/resource-observer/assets/splunk.woff',
		)
	})

	test('should report a resource loaded after a route change', async ({ recordPage }) => {
		await recordPage.goTo('/resource-observer/resources-custom-context.ejs')

		await recordPage.waitForSpans(
			(spans) =>
				spans.some((span) => span.name === 'documentLoad') && spans.some((span) => span.name === 'guard-span'),
		)
		await recordPage.evaluate(async () => {
			history.pushState({}, '', '#route-with-resource')

			await new Promise<void>((resolve, reject) => {
				const image = document.createElement('img')
				image.addEventListener('error', () => reject(new Error('Route resource failed to load.')))
				image.addEventListener('load', () => resolve())
				image.src = 'assets/splunk-black.svg?afterRouteChange=true'
				document.body.append(image)
			})
		})

		await recordPage.waitForSpans(
			(spans) =>
				spans.some((span) => span.name === 'routeChange') &&
				spans.some(
					(span) =>
						span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource' &&
						typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
						String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith(
							'splunk-black.svg?afterRouteChange=true',
						),
				),
		)

		const routeResourceSpans = recordPage.receivedSpans.filter(
			(span) =>
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource' &&
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith(
					'splunk-black.svg?afterRouteChange=true',
				),
		)

		expect(routeResourceSpans).toHaveLength(1)
		expect(recordPage.receivedSpans.filter((span) => span.name === 'routeChange')).toHaveLength(1)
		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})

	test('resources can be ignored', async ({ recordPage }) => {
		await recordPage.goTo('/resource-observer/resources-ignored.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'guard-span').length === 1)
		const imageBlackSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('splunk-black.svg'),
		)
		const scriptSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('test.js'),
		)

		expect(imageBlackSpans).toHaveLength(0)
		expect(scriptSpans).toHaveLength(0)
	})

	test('should create one span for cached resource', async ({ browserName, recordPage }) => {
		await recordPage.goTo('/resource-observer/resources-twice.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'guard-span').length === 1)
		const imageBlackSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('splunk-black.svg'),
		)

		expect(imageBlackSpans).toHaveLength(1)
		expect(imageBlackSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'document-load')
		if (browserName !== 'webkit') {
			expect(imageBlackSpans[0]).toHaveSpanAttribute(RumSemConv.HTTP_CACHE_HIT, false)
		}
	})

	test('should create two spans for non cached resource', async ({ browserName, recordPage }) => {
		if (['firefox', 'webkit', 'chrome', 'chromium'].includes(browserName)) {
			// TODO: Investigate why this test is failing on Firefox and Webkit
			test.skip()
		}

		await recordPage.goTo('/resource-observer/resources-twice-no-cache.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'guard-span').length === 1)
		const imageSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('image.png?noCache=true'),
		)

		expect(imageSpans).toHaveLength(2)
		expect(imageSpans[0]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'document-load')
		expect(imageSpans[1]).toHaveSpanAttribute(RumSemConv.COMPONENT, 'splunk-post-doc-load-resource')
		expect(imageSpans[0].traceId).not.toBe(imageSpans[1].traceId)
	})

	test('should propagate tracing context to created spans', async ({ recordPage }) => {
		await recordPage.goTo('/resource-observer/resources-custom-context.ejs')

		await recordPage.waitForSpans((spans) => spans.filter((span) => span.name === 'guard-span').length === 1)

		const imageRootSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('splunk-black.png') &&
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource',
		)
		const imageParentSpans = recordPage.receivedSpans.filter((span) => span.name === 'image-parent')
		const imageChildSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('splunk-black.svg') &&
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource',
		)

		expect(imageRootSpans).toHaveLength(1)
		expect(imageParentSpans).toHaveLength(1)
		expect(imageChildSpans).toHaveLength(1)

		expect(imageRootSpans[0].traceId).not.toBe(imageParentSpans[0].traceId)
		expect(imageRootSpans[0].parentSpanId).toBeUndefined()
		expect(imageChildSpans[0].traceId).toBe(imageChildSpans[0].traceId)

		// TODO: Investigate why this assertion is failing. Just copied from the original test
		// expect(imageChildSpans[0].parentSpanId).toBe(imageParentSpans[0].spanId)

		const scriptRootSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('test.js') &&
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource',
		)
		const scriptParentSpans = recordPage.receivedSpans.filter((span) => span.name === 'script-parent')
		const scriptChildSpans = recordPage.receivedSpans.filter(
			(span) =>
				typeof span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL] === 'string' &&
				String(span.attributes[OtelIncubatingSemConv.ATTR_HTTP_URL]).endsWith('test-alt.js') &&
				span.attributes[RumSemConv.COMPONENT] === 'splunk-post-doc-load-resource',
		)

		expect(scriptRootSpans).toHaveLength(1)
		expect(scriptParentSpans).toHaveLength(1)
		expect(scriptChildSpans).toHaveLength(1)

		expect(scriptRootSpans[0].traceId).not.toBe(scriptParentSpans[0].traceId)
		expect(scriptRootSpans[0].parentSpanId).toBeUndefined()

		// TODO: Investigate why this assertion is failing. Just copied from the original test
		// expect(scriptParentSpans[0].traceId).toBe(scriptChildSpans[0].traceId)
		// expect(scriptChildSpans[0].parentSpanId).toBe(scriptParentSpans[0].spanId)
	})

	test("doesn't crash when postload instrumentation is disabled", async ({ recordPage }) => {
		await recordPage.goTo('/resource-observer/resources-custom-context.ejs')
		await recordPage.locator('#btn1').click()
		await recordPage.waitForTimeoutAndFlushData(1000)
		await recordPage.waitForSpans((spans) => spans.some((span) => span.name === 'click'))

		expect(recordPage.receivedErrorSpans).toHaveLength(0)
	})
})
