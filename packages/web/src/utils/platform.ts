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

import { Attributes } from '@opentelemetry/api'
import * as OtelSemConv from '@opentelemetry/semantic-conventions'
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import * as RumSemConv from '@splunk/rum-semantic-conventions'

import { isValidAttributeValue } from './attributes'
import { isBot } from './is-bot'

type PlatformInfoOptions = {
	includeDebugInfo?: boolean
}

type BrandVersion = {
	brand: string
	version: string
}

type StorageEstimateWithDetails = StorageEstimate & {
	usageDetails?: Record<string, number | undefined>
}

const HIGH_ENTROPY_HINTS = [
	'architecture',
	'bitness',
	'fullVersionList',
	'model',
	'platformVersion',
	'uaFullVersion',
	'wow64',
]

function serializeDebugAttributeValue(value: unknown): unknown {
	return Array.isArray(value) ? JSON.stringify(value) : value
}

function setDebugAttribute(attributes: Attributes, key: string, getValue: () => unknown): void {
	let value: unknown

	try {
		value = serializeDebugAttributeValue(getValue())
	} catch {
		// Skip unavailable browser debug fields without dropping the whole attribute set.
		return
	}

	if (isValidAttributeValue(value)) {
		attributes[key] = value
	}
}

function formatBrandVersions(brandVersions: BrandVersion[] | undefined): string[] | undefined {
	return brandVersions?.map(({ brand, version }) => `${brand}/${version}`)
}

function toSnakeCase(value: string): string {
	return value.replaceAll(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
}

function getBasicBrowserDebugInfo(): Attributes {
	const attributes: Attributes = {}

	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_HARDWARE_CONCURRENCY, () => navigator.hardwareConcurrency)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_DEVICE_MEMORY_GB, () => navigator.deviceMemory)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_MAX_TOUCH_POINTS, () => navigator.maxTouchPoints)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_COOKIE_ENABLED, () => navigator.cookieEnabled)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_DO_NOT_TRACK, () => navigator.doNotTrack)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_LANGUAGES, () =>
		navigator.languages ? [...navigator.languages] : undefined,
	)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_VENDOR, () => navigator.vendor)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_PDF_VIEWER_ENABLED, () => navigator.pdfViewerEnabled)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_ONLINE, () => navigator.onLine)

	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_CONNECTION_TYPE, () => navigator.connection?.type)
	setDebugAttribute(
		attributes,
		RumSemConv.BROWSER_DEBUG_CONNECTION_EFFECTIVE_TYPE,
		() => navigator.connection?.effectiveType,
	)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_CONNECTION_DOWNLINK, () => navigator.connection?.downlink)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_CONNECTION_RTT, () => navigator.connection?.rtt)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_CONNECTION_SAVE_DATA, () => navigator.connection?.saveData)

	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_UA_BRANDS, () =>
		formatBrandVersions(navigator.userAgentData?.brands),
	)

	return attributes
}

function getHighEntropyBrowserDebugInfo(
	highEntropy: Awaited<ReturnType<NonNullable<Navigator['userAgentData']>['getHighEntropyValues']>>,
): Attributes {
	const attributes: Attributes = {}

	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_UA_ARCHITECTURE, () => highEntropy?.architecture)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_UA_BITNESS, () => highEntropy?.bitness)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_UA_FULL_VERSION, () => highEntropy?.uaFullVersion)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_UA_FULL_VERSION_LIST, () =>
		formatBrandVersions(highEntropy?.fullVersionList),
	)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_UA_MODEL, () => highEntropy?.model)
	setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_UA_WOW64, () => highEntropy?.wow64)

	return attributes
}

async function getStorageDebugInfo(): Promise<Attributes> {
	const attributes: Attributes = {}

	try {
		if (!navigator.storage?.estimate) {
			return attributes
		}

		const estimate = (await navigator.storage.estimate()) as StorageEstimateWithDetails

		setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_STORAGE_QUOTA, () => estimate.quota)
		setDebugAttribute(attributes, RumSemConv.BROWSER_DEBUG_STORAGE_USAGE, () => estimate.usage)

		for (const [key, value] of Object.entries(estimate.usageDetails ?? {})) {
			setDebugAttribute(
				attributes,
				`${RumSemConv.BROWSER_DEBUG_STORAGE_USAGE_DETAILS}.${toSnakeCase(key)}`,
				() => value,
			)
		}
	} catch (error) {
		console.warn('[Splunk]: Could not get browser storage debug information:', error)
	}

	return attributes
}

export function getBasicPlatformInfo(options: PlatformInfoOptions = {}) {
	const userAgentData = navigator.userAgentData
	const basicInfo = {
		[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_NAME]: userAgentData?.platform || navigator.platform,
		[OtelSemConv.ATTR_USER_AGENT_ORIGINAL]: navigator.userAgent,
		[RumSemConv.USER_AGENT_IS_AUTOMATED]: !!navigator.webdriver,
		[RumSemConv.USER_AGENT_IS_BOT]: isBot(navigator.userAgent),
		[RumSemConv.USER_AGENT_LANGUAGE]: navigator.language,
		[RumSemConv.USER_AGENT_MOBILE]: userAgentData?.mobile,
	}

	if (!options.includeDebugInfo) {
		return basicInfo
	}

	return {
		...basicInfo,
		...getBasicBrowserDebugInfo(),
	}
}

/**
 * Gets enhanced platform information using User Agent Client Hints API
 * Falls back to basic info if the API is not available
 */
export async function getEnhancedPlatformInfo(options: PlatformInfoOptions = {}) {
	const basicInfo = getBasicPlatformInfo(options)
	const storageDebugInfo = options.includeDebugInfo ? await getStorageDebugInfo() : {}

	// Check if User Agent Client Hints API is available
	if (!navigator.userAgentData?.getHighEntropyValues) {
		return {
			...basicInfo,
			...storageDebugInfo,
		}
	}

	try {
		const highEntropy = await navigator.userAgentData.getHighEntropyValues(
			options.includeDebugInfo ? HIGH_ENTROPY_HINTS : ['platformVersion'],
		)
		const enhancedInfo = {
			...basicInfo,
			...storageDebugInfo,
			...(options.includeDebugInfo ? getHighEntropyBrowserDebugInfo(highEntropy) : {}),
		}

		if (highEntropy?.platformVersion) {
			return {
				...enhancedInfo,
				[OtelIncubatingSemConv.ATTR_USER_AGENT_OS_VERSION]: highEntropy.platformVersion,
			}
		}

		return enhancedInfo
	} catch (error) {
		// If high entropy values fail (e.g., user denied permission), return basic info
		console.warn('[Splunk]: Could not get enhanced platform information:', error)
		return {
			...basicInfo,
			...storageDebugInfo,
		}
	}
}
