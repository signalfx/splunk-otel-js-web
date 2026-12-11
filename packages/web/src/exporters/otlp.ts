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

import { ExportResult, ExportResultCode } from '@opentelemetry/core'
import { JsonTraceSerializer } from '@opentelemetry/otlp-transformer'
import { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace'

import {
	filterSessionSpans,
	getExportAttributes,
	NATIVE_BEACON_SENDER,
	NATIVE_XHR_SENDER,
	type SplunkExporterConfig,
} from './common'

export class SplunkOTLPTraceExporter implements SpanExporter {
	private _shutdown = false

	constructor(private readonly _options: SplunkExporterConfig) {}

	get url(): string {
		return this._options.url
	}

	export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
		if (this._shutdown) {
			resultCallback({ code: ExportResultCode.FAILED, error: new Error('The trace exporter has shut down.') })
			return
		}

		const items = filterSessionSpans(spans)
		if (items.length > 0) {
			try {
				this._send(items)
			} catch (error) {
				resultCallback({
					code: ExportResultCode.FAILED,
					error: error instanceof Error ? error : new Error(String(error)),
				})
				return
			}
		}

		resultCallback({ code: ExportResultCode.SUCCESS })
	}

	forceFlush(): Promise<void> {
		return Promise.resolve()
	}

	shutdown(): Promise<void> {
		this._shutdown = true
		return Promise.resolve()
	}

	private _send(spans: ReadableSpan[]): void {
		const {
			beaconSender = NATIVE_BEACON_SENDER,
			onAttributesSerializing,
			url,
			xhrSender = NATIVE_XHR_SENDER,
		} = this._options
		// ReadableSpan implementations can expose telemetry through prototype getters.
		const items = onAttributesSerializing
			? spans.map<ReadableSpan>((span) => ({
					attributes: getExportAttributes(span, onAttributesSerializing),
					droppedAttributesCount: span.droppedAttributesCount,
					droppedEventsCount: span.droppedEventsCount,
					droppedLinksCount: span.droppedLinksCount,
					duration: span.duration,
					ended: span.ended,
					endTime: span.endTime,
					events: span.events,
					instrumentationScope: span.instrumentationScope,
					kind: span.kind,
					links: span.links,
					name: span.name,
					parentSpanContext: span.parentSpanContext,
					resource: span.resource,
					spanContext: span.spanContext.bind(span),
					startTime: span.startTime,
					status: span.status,
				}))
			: spans
		const bytes = JsonTraceSerializer.serializeRequest(items)
		if (!bytes) {
			return
		}

		const body = new TextDecoder().decode(bytes)
		if (document.hidden && beaconSender && bytes.length <= 64_000) {
			beaconSender(url, body, { type: 'application/json' })
		} else {
			xhrSender(url, body, { 'Accept': 'application/json', 'Content-Type': 'application/json' })
		}
	}
}
