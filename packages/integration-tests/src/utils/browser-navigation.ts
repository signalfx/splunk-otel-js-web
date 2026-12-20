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
import type { ExportedTestSpan } from '@test-utils/test-span.js'

export const BROWSER_NAVIGATION_ATTRIBUTES = {
	completionSource: RumSemConv.BROWSER_NAVIGATION_PAGE_COMPLETION_SOURCE,
	detectedResourceCount: RumSemConv.BROWSER_NAVIGATION_DETECTED_RESOURCE_COUNT,
	lastLoadedResources: RumSemConv.BROWSER_NAVIGATION_LAST_LOADED_RESOURCES,
	loadingResourceCount: RumSemConv.BROWSER_NAVIGATION_LOADING_RESOURCE_COUNT,
	loadingResourceUrls: RumSemConv.BROWSER_NAVIGATION_LOADING_RESOURCE_URLS,
	longestLoadedResource: RumSemConv.BROWSER_NAVIGATION_LONGEST_LOADED_RESOURCE,
	operation: RumSemConv.BROWSER_NAVIGATION_OPERATION,
	pageCompletionTime: RumSemConv.BROWSER_NAVIGATION_PAGE_COMPLETION_TIME,
	pageSpanId: RumSemConv.BROWSER_NAVIGATION_PAGE_SPAN_ID,
	pctRelevant: RumSemConv.BROWSER_NAVIGATION_PCT_RELEVANT,
	quietTimerResetCount: RumSemConv.BROWSER_NAVIGATION_QUIET_TIMER_RESET_COUNT,
	status: RumSemConv.BROWSER_NAVIGATION_STATUS,
} as const

type BrowserNavigationAttributeExpectations = {
	completionSource?: 'automatic' | 'manual'
	detectedResourceCount?: number
	pageCompletionTime?: number
	quietTimerResetCount?: number
	status?: 'completed' | 'interrupted' | 'timeout'
}

export function expectBrowserNavigationAttributes(
	span: ExportedTestSpan,
	{
		completionSource,
		detectedResourceCount,
		pageCompletionTime,
		quietTimerResetCount,
		status,
	}: BrowserNavigationAttributeExpectations,
): void {
	expect(span).toHaveNumericAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageCompletionTime)
	expect(span).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.status)
	expect(span).toHaveNumericAttribute(BROWSER_NAVIGATION_ATTRIBUTES.detectedResourceCount)
	expect(span).toHaveNumericAttribute(BROWSER_NAVIGATION_ATTRIBUTES.quietTimerResetCount)
	if (completionSource !== undefined) {
		expect(span).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.completionSource, completionSource)
	}

	if (status !== undefined) {
		expect(span).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.status, status)
	}

	if (pageCompletionTime !== undefined) {
		expect(span).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.pageCompletionTime, pageCompletionTime)
	}

	if (detectedResourceCount !== undefined) {
		expect(span).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.detectedResourceCount, detectedResourceCount)
	}

	if (quietTimerResetCount !== undefined) {
		expect(span).toHaveSpanAttribute(BROWSER_NAVIGATION_ATTRIBUTES.quietTimerResetCount, quietTimerResetCount)
	}
}
