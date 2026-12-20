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

import { Span } from '@opentelemetry/api'
import * as OtelSemConv from '@opentelemetry/semantic-conventions'
import * as OtelIncubatingSemConv from '@opentelemetry/semantic-conventions/incubating'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import type { LCPMetricWithAttribution } from 'web-vitals/attribution'

import { isFiniteNumber } from '../../types'
import { setAttributes, setNumberAttribute, setStringAttribute } from '../../utils/span-attributes'
import { getResolvedWebVitalsAttributionConfig } from './attribution-config'
import { WebVitalsAttributionConfig, WebVitalsAttributionOptions } from './types'

type ResourceTimingWithResponseStatus = PerformanceResourceTiming & {
	responseStatus?: number
}

export function sanitizeLCPUrl(url?: string): string | undefined {
	if (!url) {
		return undefined
	}

	try {
		const parsedUrl = new URL(url, window.location.href)
		if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
			return undefined
		}

		return `${parsedUrl.origin}${parsedUrl.pathname}`
	} catch {
		return undefined
	}
}

export function getLCPUrlForAttribution(
	url: string | undefined,
	config?: WebVitalsAttributionConfig,
): string | undefined {
	const urlMode = getResolvedWebVitalsAttributionConfig(config).lcpUrl
	if (urlMode === 'off') {
		return undefined
	}

	if (urlMode === 'raw') {
		return url
	}

	return sanitizeLCPUrl(url)
}

export function getLCPResourceTimingAttributes(entry: PerformanceResourceTiming): Record<string, number | string> {
	const attributes: Record<string, number | string> = {}
	const resourceEntry = entry as ResourceTimingWithResponseStatus

	setFiniteAttribute(attributes, RumSemConv.LCP_RESOURCE_TRANSFER_SIZE, resourceEntry.transferSize)
	setFiniteAttribute(attributes, OtelIncubatingSemConv.ATTR_HTTP_RESPONSE_BODY_SIZE, resourceEntry.encodedBodySize)
	setFiniteAttribute(attributes, RumSemConv.HTTP_RESPONSE_BODY_UNCOMPRESSED_SIZE, resourceEntry.decodedBodySize)
	setFiniteAttribute(attributes, OtelSemConv.ATTR_HTTP_RESPONSE_STATUS_CODE, resourceEntry.responseStatus)
	setStringRecordAttribute(attributes, OtelSemConv.ATTR_NETWORK_PROTOCOL_NAME, resourceEntry.nextHopProtocol)
	setStringRecordAttribute(attributes, RumSemConv.LCP_RESOURCE_INITIATOR_TYPE, resourceEntry.initiatorType)

	return attributes
}

export function setLCPAttributionAttributes(
	span: Span,
	metric: LCPMetricWithAttribution,
	options: WebVitalsAttributionOptions,
): void {
	const { attribution } = metric

	setStringAttribute(span, RumSemConv.LCP_TARGET, options.getTarget(attribution.target))

	setStringAttribute(span, RumSemConv.LCP_URL, options.getLCPUrl(attribution.url))
	setNumberAttribute(span, RumSemConv.LCP_TIME_TO_FIRST_BYTE, attribution.timeToFirstByte)
	setNumberAttribute(span, RumSemConv.LCP_RESOURCE_LOAD_DELAY, attribution.resourceLoadDelay)
	setNumberAttribute(span, RumSemConv.LCP_RESOURCE_LOAD_DURATION, attribution.resourceLoadDuration)
	setNumberAttribute(span, RumSemConv.LCP_ELEMENT_RENDER_DELAY, attribution.elementRenderDelay)

	if (attribution.lcpResourceEntry) {
		setAttributes(span, getLCPResourceTimingAttributes(attribution.lcpResourceEntry))
	}
}

function setFiniteAttribute(
	attributes: Record<string, number | string>,
	name: string,
	value: number | undefined,
): void {
	if (isFiniteNumber(value)) {
		attributes[name] = value
	}
}

function setStringRecordAttribute(
	attributes: Record<string, number | string>,
	name: string,
	value: string | undefined,
): void {
	if (typeof value === 'string' && value.length > 0) {
		attributes[name] = value
	}
}
