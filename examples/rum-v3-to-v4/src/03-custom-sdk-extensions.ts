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

import { type Attributes, type Context, type Link, type SpanKind, trace } from '@opentelemetry/api'
import { type ExportResult, ExportResultCode } from '@opentelemetry/core'
import {
	BatchSpanProcessor,
	type IdGenerator,
	RandomIdGenerator,
	type ReadableSpan,
	type Sampler,
	SamplingDecision,
	SimpleSpanProcessor,
	type Span,
	type SpanExporter,
	type SpanProcessor,
} from '@opentelemetry/sdk-trace'
import { SplunkRum } from '@splunk/otel-web'

import { loadCheckout } from './checkout'
import { rumConfig } from './config'

// Export only synthetic checkout metadata to the demo app. A production exporter can have its own transport.
class CheckoutExporter implements SpanExporter {
	export(spans: ReadableSpan[], done: (result: ExportResult) => void) {
		const completed = spans.filter((span) => span.instrumentationScope.name === 'checkout')
		document.body.dataset.checkoutSpanCount = String(completed.length)
		done({ code: ExportResultCode.SUCCESS })
	}

	shutdown() {
		return Promise.resolve()
	}
}

class CheckoutProcessor implements SpanProcessor {
	onStart(span: Span, _parent: Context) {
		if (span.instrumentationScope.name === 'checkout') {
			span.setAttribute('checkout.instrumented', true)
		}
	}

	onEnd(span: ReadableSpan) {
		document.body.dataset.lastSpanHasParent = String(Boolean(span.parentSpanContext?.spanId))
	}

	forceFlush() {
		return Promise.resolve()
	}

	shutdown() {
		return Promise.resolve()
	}
}

// The interface is the same. Rebuild and retype SDK-bound extensions for the selected SDK.
const randomIds = new RandomIdGenerator()
const idGenerator: IdGenerator = {
	generateSpanId: () => randomIds.generateSpanId(),
	generateTraceId: () => randomIds.generateTraceId(),
}

const sampler: Sampler = {
	shouldSample(
		_context: Context,
		_traceId: string,
		_name: string,
		_kind: SpanKind,
		attributes: Attributes,
		_links: Link[],
	) {
		const flow = attributes['checkout.flow']
		return {
			decision:
				typeof flow === 'string' && flow.startsWith('internal')
					? SamplingDecision.NOT_RECORD
					: SamplingDecision.RECORD_AND_SAMPLED,
		}
	},
	toString: () => 'CheckoutSampler',
}

export function init() {
	const batch = new BatchSpanProcessor({ exporter: new CheckoutExporter(), scheduledDelayMillis: 1000 })
	const immediate = new SimpleSpanProcessor({ exporter: new CheckoutExporter() })
	SplunkRum.init({
		...rumConfig(),
		// These are independent examples of built-in processors. Choose one for each destination.
		spanProcessors: [new CheckoutProcessor(), immediate, batch],
		tracer: { idGenerator, sampler },
	})

	const tracer = trace.getTracer('checkout')
	return () => {
		const span = tracer.startSpan('checkout.submit', { attributes: { 'checkout.flow': 'standard' } })
		return loadCheckout().finally(() => span.end())
	}
}
