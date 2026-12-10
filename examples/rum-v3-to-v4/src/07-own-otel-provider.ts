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

import { context, propagation, trace } from '@opentelemetry/api'
import { CompositePropagator, W3CBaggagePropagator, W3CTraceContextPropagator } from '@opentelemetry/core'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { registerInstrumentations } from '@opentelemetry/instrumentation'
import { XMLHttpRequestInstrumentation } from '@opentelemetry/instrumentation-xml-http-request'
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources'
import { BatchSpanProcessor, StackContextManager, TracerProvider } from '@opentelemetry/sdk-trace'

import { loadCheckout } from './checkout'

export function init() {
	const exporter = new OTLPTraceExporter({ url: 'https://collector.example.invalid/v1/traces' })
	const provider = new TracerProvider({
		resource: defaultResource().merge(resourceFromAttributes({ 'service.name': 'checkout-example' })),
		spanProcessors: [new BatchSpanProcessor({ exporter, scheduledDelayMillis: 1000 })],
	})
	const propagator = new CompositePropagator({
		propagators: [new W3CTraceContextPropagator(), new W3CBaggagePropagator()],
	})
	// The application owns the globals on this page, so it initializes its own provider.
	trace.setGlobalTracerProvider(provider)
	context.setGlobalContextManager(new StackContextManager().enable())
	propagation.setGlobalPropagator(propagator)
	registerInstrumentations({ instrumentations: [new XMLHttpRequestInstrumentation()], tracerProvider: provider })

	const tracer = trace.getTracer('checkout')
	return () =>
		tracer.startActiveSpan('checkout.submit', async (span) => {
			try {
				return await loadCheckout()
			} finally {
				span.end()
			}
		})
}
