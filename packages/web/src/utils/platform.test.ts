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

import * as OtelSemConv from '@opentelemetry/semantic-conventions'
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockNavigator } from '../../tests/utils'
import { getBasicPlatformInfo, getEnhancedPlatformInfo } from './platform'

// Mock console.warn to avoid noise in tests
const originalConsoleWarn = console.warn
beforeEach(() => {
	console.warn = vi.fn()
})

afterEach(() => {
	console.warn = originalConsoleWarn
})

describe('platform utilities', () => {
	describe('getBasicPlatformInfo', () => {
		it('should return basic platform info when userAgentData is available', () => {
			mockNavigator({
				language: 'en-US',
				platform: 'Win32',
				userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
				userAgentData: {
					mobile: false,
					platform: 'Windows',
				},
			})

			const result = getBasicPlatformInfo()
			expect(result).toEqual({
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_NAME]: 'Windows',
				[OtelSemConv.ATTR_USER_AGENT_ORIGINAL]: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
				[RumSemConv.USER_AGENT_IS_AUTOMATED]: false,
				[RumSemConv.USER_AGENT_IS_BOT]: false,
				[RumSemConv.USER_AGENT_LANGUAGE]: 'en-US',
				[RumSemConv.USER_AGENT_MOBILE]: false,
			})
		})

		it('should fallback to navigator.platform when userAgentData is not available', () => {
			mockNavigator({
				language: 'en-GB',
				platform: 'MacIntel',
				userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
			})

			const result = getBasicPlatformInfo()
			expect(result).toEqual({
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_NAME]: 'MacIntel',
				[OtelSemConv.ATTR_USER_AGENT_ORIGINAL]:
					'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
				[RumSemConv.USER_AGENT_IS_AUTOMATED]: false,
				[RumSemConv.USER_AGENT_IS_BOT]: false,
				[RumSemConv.USER_AGENT_LANGUAGE]: 'en-GB',
				[RumSemConv.USER_AGENT_MOBILE]: undefined,
			})
		})

		it('should detect bot user agents', () => {
			mockNavigator({
				language: 'en-US',
				platform: 'Win32',
				userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
			})

			const result = getBasicPlatformInfo()
			expect(result[RumSemConv.USER_AGENT_IS_BOT]).toBe(true)
			expect(result[RumSemConv.USER_AGENT_IS_AUTOMATED]).toBe(false)
		})

		it('should detect automated browsers via navigator.webdriver', () => {
			mockNavigator({
				language: 'en-US',
				platform: 'Win32',
				userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
				webdriver: true,
			})

			const result = getBasicPlatformInfo()
			expect(result[RumSemConv.USER_AGENT_IS_BOT]).toBe(false)
			expect(result[RumSemConv.USER_AGENT_IS_AUTOMATED]).toBe(true)
		})

		it('should include experimental browser debug attributes only when requested', () => {
			mockNavigator({
				connection: {
					downlink: 10,
					effectiveType: '4g',
					rtt: 50,
					saveData: false,
				},
				deviceMemory: 8,
				hardwareConcurrency: 12,
				languages: ['en-US', 'cs-CZ'],
				maxTouchPoints: 5,
				userAgentData: {
					brands: [{ brand: 'Chromium', version: '123' }],
					mobile: false,
					platform: 'Windows',
				},
				vendor: 'Google Inc.',
			})

			expect(getBasicPlatformInfo()).not.toHaveProperty(RumSemConv.BROWSER_DEBUG_HARDWARE_CONCURRENCY)

			const result = getBasicPlatformInfo({ includeDebugInfo: true })
			expect(result).toMatchObject({
				[RumSemConv.BROWSER_DEBUG_CONNECTION_DOWNLINK]: 10,
				[RumSemConv.BROWSER_DEBUG_CONNECTION_EFFECTIVE_TYPE]: '4g',
				[RumSemConv.BROWSER_DEBUG_CONNECTION_RTT]: 50,
				[RumSemConv.BROWSER_DEBUG_CONNECTION_SAVE_DATA]: false,
				[RumSemConv.BROWSER_DEBUG_DEVICE_MEMORY_GB]: 8,
				[RumSemConv.BROWSER_DEBUG_HARDWARE_CONCURRENCY]: 12,
				[RumSemConv.BROWSER_DEBUG_LANGUAGES]: '["en-US","cs-CZ"]',
				[RumSemConv.BROWSER_DEBUG_MAX_TOUCH_POINTS]: 5,
				[RumSemConv.BROWSER_DEBUG_UA_BRANDS]: '["Chromium/123"]',
				[RumSemConv.BROWSER_DEBUG_VENDOR]: 'Google Inc.',
			})
			expect(result).not.toHaveProperty('browser.debug.feature.local_storage')
			expect(result).not.toHaveProperty('browser.debug.viewport.width')
		})

		it('should skip failing experimental browser debug getters', () => {
			mockNavigator({
				connection: {
					effectiveType: '4g',
				},
				deviceMemory: 8,
				hardwareConcurrency: 12,
			})

			Object.defineProperty(navigator, 'connection', {
				configurable: true,
				get() {
					throw new Error('connection unavailable')
				},
			})
			Object.defineProperty(navigator, 'deviceMemory', {
				configurable: true,
				get() {
					throw new Error('device memory unavailable')
				},
			})

			const result = getBasicPlatformInfo({ includeDebugInfo: true })
			expect(result).toHaveProperty(RumSemConv.BROWSER_DEBUG_HARDWARE_CONCURRENCY, 12)
			expect(result).not.toHaveProperty(RumSemConv.BROWSER_DEBUG_CONNECTION_EFFECTIVE_TYPE)
			expect(result).not.toHaveProperty(RumSemConv.BROWSER_DEBUG_DEVICE_MEMORY_GB)
		})
	})

	describe('getEnhancedPlatformInfo', () => {
		it('should return enhanced platform info when User Agent Client Hints API is available', async () => {
			mockNavigator({
				language: 'en-US',
				platform: 'Win32',
				userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
				userAgentData: {
					getHighEntropyValues: vi.fn().mockResolvedValue({
						platformVersion: '10.0.0',
					}),
					mobile: undefined,
					platform: 'Windows',
				},
			})

			const result = await getEnhancedPlatformInfo()
			expect(result).toEqual({
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_NAME]: 'Windows',
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_VERSION]: '10.0.0',
				[OtelSemConv.ATTR_USER_AGENT_ORIGINAL]: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
				[RumSemConv.USER_AGENT_IS_AUTOMATED]: false,
				[RumSemConv.USER_AGENT_IS_BOT]: false,
				[RumSemConv.USER_AGENT_LANGUAGE]: 'en-US',
				[RumSemConv.USER_AGENT_MOBILE]: undefined,
			})
			expect(navigator.userAgentData?.getHighEntropyValues).toHaveBeenCalledWith(['platformVersion'])
		})

		it('should return only available fields when some high entropy values are missing', async () => {
			mockNavigator({
				language: 'en-US',
				platform: 'MacIntel',
				userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
				userAgentData: {
					getHighEntropyValues: vi.fn().mockResolvedValue({
						platformVersion: '14.0.0',
					}),
					mobile: undefined,
					platform: 'macOS',
				},
			})

			const result = await getEnhancedPlatformInfo()
			expect(result).toEqual({
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_NAME]: 'macOS',
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_VERSION]: '14.0.0',
				[OtelSemConv.ATTR_USER_AGENT_ORIGINAL]:
					'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
				[RumSemConv.USER_AGENT_IS_AUTOMATED]: false,
				[RumSemConv.USER_AGENT_IS_BOT]: false,
				[RumSemConv.USER_AGENT_LANGUAGE]: 'en-US',
				[RumSemConv.USER_AGENT_MOBILE]: undefined,
			})
		})

		it('should fallback to basic info when high entropy values fail', async () => {
			mockNavigator({
				language: 'en-US',
				platform: 'Linux',
				userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
				userAgentData: {
					getHighEntropyValues: vi.fn().mockRejectedValue(new Error('Permission denied')),
					mobile: undefined,
					platform: 'Linux',
				},
			})

			const result = await getEnhancedPlatformInfo()
			expect(result).toEqual({
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_NAME]: 'Linux',
				[OtelSemConv.ATTR_USER_AGENT_ORIGINAL]: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
				[RumSemConv.USER_AGENT_IS_AUTOMATED]: false,
				[RumSemConv.USER_AGENT_IS_BOT]: false,
				[RumSemConv.USER_AGENT_LANGUAGE]: 'en-US',
				[RumSemConv.USER_AGENT_MOBILE]: undefined,
			})
			expect(console.warn).toHaveBeenCalledWith(
				'[Splunk]: Could not get enhanced platform information:',
				expect.any(Error),
			)
		})

		it('should return basic info when User Agent Client Hints API is not available', async () => {
			mockNavigator({
				language: 'en-US',
				platform: 'iPhone',
				userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
			})

			const result = await getEnhancedPlatformInfo()
			expect(result).toEqual({
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_NAME]: 'iPhone',
				[OtelSemConv.ATTR_USER_AGENT_ORIGINAL]:
					'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
				[RumSemConv.USER_AGENT_IS_AUTOMATED]: false,
				[RumSemConv.USER_AGENT_IS_BOT]: false,
				[RumSemConv.USER_AGENT_LANGUAGE]: 'en-US',
				[RumSemConv.USER_AGENT_MOBILE]: undefined,
			})
		})

		it('should include enhanced experimental browser debug attributes when requested', async () => {
			const getHighEntropyValues = vi.fn().mockResolvedValue({
				architecture: 'arm',
				bitness: '64',
				fullVersionList: [{ brand: 'Chromium', version: '123.0.1' }],
				model: 'Pixel 8',
				platformVersion: '15.0.0',
				uaFullVersion: '123.0.1',
				wow64: false,
			})
			const estimate = vi.fn().mockResolvedValue({
				quota: 1000,
				usage: 250,
				usageDetails: {
					caches: 150,
					indexedDB: 100,
				},
			})

			mockNavigator({
				deviceMemory: 8,
				hardwareConcurrency: 12,
				storage: { estimate },
				userAgentData: {
					getHighEntropyValues,
					mobile: false,
					platform: 'Android',
				},
			})

			const result = await getEnhancedPlatformInfo({ includeDebugInfo: true })
			expect(result).toMatchObject({
				[`${RumSemConv.BROWSER_DEBUG_STORAGE_USAGE_DETAILS}.caches`]: 150,
				[`${RumSemConv.BROWSER_DEBUG_STORAGE_USAGE_DETAILS}.indexed_db`]: 100,
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_NAME]: 'Android',
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_VERSION]: '15.0.0',
				[RumSemConv.BROWSER_DEBUG_DEVICE_MEMORY_GB]: 8,
				[RumSemConv.BROWSER_DEBUG_HARDWARE_CONCURRENCY]: 12,
				[RumSemConv.BROWSER_DEBUG_STORAGE_QUOTA]: 1000,
				[RumSemConv.BROWSER_DEBUG_STORAGE_USAGE]: 250,
				[RumSemConv.BROWSER_DEBUG_UA_ARCHITECTURE]: 'arm',
				[RumSemConv.BROWSER_DEBUG_UA_BITNESS]: '64',
				[RumSemConv.BROWSER_DEBUG_UA_FULL_VERSION]: '123.0.1',
				[RumSemConv.BROWSER_DEBUG_UA_FULL_VERSION_LIST]: '["Chromium/123.0.1"]',
				[RumSemConv.BROWSER_DEBUG_UA_MODEL]: 'Pixel 8',
				[RumSemConv.BROWSER_DEBUG_UA_WOW64]: false,
			})
			expect(getHighEntropyValues).toHaveBeenCalledWith([
				'architecture',
				'bitness',
				'fullVersionList',
				'model',
				'platformVersion',
				'uaFullVersion',
				'wow64',
			])
			expect(estimate).toHaveBeenCalled()
		})
	})
})
