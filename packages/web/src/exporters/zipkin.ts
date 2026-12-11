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

import { SpanKind, SpanStatusCode } from '@opentelemetry/api'
import { ExportResult, ExportResultCode, hrTimeToMicroseconds } from '@opentelemetry/core'
import { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace'

import { hasToString } from '../types'
import { limitLen } from '../utils'
import {
	filterSessionSpans,
	getExportAttributes,
	NATIVE_BEACON_SENDER,
	NATIVE_XHR_SENDER,
	type SplunkExporterConfig,
} from './common'

const MAX_VALUE_LIMIT = 4096
const ZIPKIN_SPAN_KIND: Record<SpanKind, ZipkinSpan['kind']> = {
	[SpanKind.CLIENT]: 'CLIENT',
	[SpanKind.CONSUMER]: 'CONSUMER',
	[SpanKind.INTERNAL]: undefined,
	[SpanKind.PRODUCER]: 'PRODUCER',
	[SpanKind.SERVER]: 'SERVER',
}

// TODO: upstream proper exports from ZipkinExporter
export interface ZipkinAnnotation {
	timestamp: number
	value: string
}

// TODO: upstream proper exports from ZipkinExporter
export interface ZipkinEndpoint {
	ipv4?: string
	port?: number
	serviceName?: string
}

// TODO: upstream proper exports from ZipkinExporter
export interface ZipkinTags {
	[tagKey: string]: unknown
}

// TODO: upstream proper exports from ZipkinExporter
export interface ZipkinSpan {
	annotations?: ZipkinAnnotation[]
	debug?: boolean
	duration: number
	id: string
	kind?: 'CLIENT' | 'SERVER' | 'CONSUMER' | 'PRODUCER'
	localEndpoint?: ZipkinEndpoint
	name: string
	parentId?: string
	shared?: boolean
	tags: ZipkinTags
	timestamp: number
	traceId: string
}

/**
 * SplunkExporter is based on Zipkin V2. It includes Splunk-specific modifications.
 */
export class SplunkZipkinExporter implements SpanExporter {
	// TODO: a test which relies on beaconUrl needs to be fixed first
	public readonly beaconUrl: string

	private readonly _beaconSender: SplunkExporterConfig['beaconSender']

	private readonly _onAttributesSerializing: SplunkExporterConfig['onAttributesSerializing']

	private readonly _xhrSender: SplunkExporterConfig['xhrSender']

	constructor({
		beaconSender = NATIVE_BEACON_SENDER,
		onAttributesSerializing,
		url,
		xhrSender = NATIVE_XHR_SENDER,
	}: SplunkExporterConfig) {
		this.beaconUrl = url
		this._onAttributesSerializing = onAttributesSerializing
		this._xhrSender = xhrSender
		this._beaconSender = beaconSender
	}

	export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
		spans = filterSessionSpans(spans)

		if (spans.length === 0) {
			resultCallback({ code: ExportResultCode.SUCCESS })
			return
		}

		const zspans = spans.map((span) => this._mapToZipkinSpan(span))
		const zJson = JSON.stringify(zspans)
		if (document.hidden && this._beaconSender && zJson.length <= 64_000) {
			this._beaconSender(this.beaconUrl, zJson)
		} else if (this._xhrSender) {
			this._xhrSender(this.beaconUrl, zJson, {
				'Accept': '*/*',
				'Content-Type': 'text/plain;charset=UTF-8',
			})
		}

		resultCallback({ code: ExportResultCode.SUCCESS })
	}

	shutdown(): Promise<void> {
		return Promise.resolve()
	}

	private _mapToZipkinSpan(span: ReadableSpan): ZipkinSpan {
		const attributes = getExportAttributes(span, this._onAttributesSerializing)
		const tags = this._toTags(attributes, span)
		const { spanId, traceId } = span.spanContext()
		return this._postTranslateSpan({
			annotations:
				span.events.length > 0
					? span.events.map((event) => ({
							timestamp: Math.round(hrTimeToMicroseconds(event.time)),
							value: event.name,
						}))
					: undefined,
			duration: Math.round(hrTimeToMicroseconds(span.duration)),
			id: spanId,
			kind: ZIPKIN_SPAN_KIND[span.kind],
			name: span.name,
			parentId: span.parentSpanContext?.spanId,
			tags,
			timestamp: hrTimeToMicroseconds(span.startTime),
			traceId,
		})
	}

	private _postTranslateSpan(span: ZipkinSpan) {
		span.name = limitLen(span.name, MAX_VALUE_LIMIT)
		for (const [key, value] of Object.entries(span.tags)) {
			if (hasToString(value)) {
				span.tags[key] = limitLen(value.toString(), MAX_VALUE_LIMIT)
			}
		}
		// Remove inaccurate CORS timings
		const zero = performance.timeOrigin * 1000
		if (
			span.tags['http.url'] &&
			!(span.tags['http.url'] as string).startsWith(location.origin) &&
			span.timestamp > zero &&
			span.annotations
		) {
			span.annotations = span.annotations.filter(
				({ timestamp }) =>
					// Chrome has increased precision on timeOrigin but otel may round it
					// Due to multiple roundings and truncs it can be less than timeOrigin
					timestamp > zero,
			)
		}

		return span
	}

	private _toTags(attributes: ZipkinTags, span: ReadableSpan): ZipkinTags {
		const { droppedAttributesCount, droppedEventsCount, droppedLinksCount, resource, status } = span
		const tags = {
			...attributes,
			...(status.code !== SpanStatusCode.UNSET && { 'otel.status_code': SpanStatusCode[status.code] }),
			...(status.code === SpanStatusCode.ERROR && status.message && { error: status.message }),
			...(droppedAttributesCount && { 'otel.dropped_attributes_count': droppedAttributesCount }),
			...(droppedEventsCount && { 'otel.dropped_events_count': droppedEventsCount }),
			...(droppedLinksCount && { 'otel.dropped_links_count': droppedLinksCount }),
			...resource.attributes,
		}
		return Object.fromEntries(Object.entries(tags).map(([key, value]) => [key, String(value)]))
	}
}
