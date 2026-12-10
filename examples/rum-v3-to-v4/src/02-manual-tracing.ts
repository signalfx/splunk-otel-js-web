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

import { SpanStatusCode, trace } from '@opentelemetry/api'
import { SplunkRum } from '@splunk/otel-web'

import { loadCheckout } from './checkout'
import { rumConfig } from './config'

export function init() {
	SplunkRum.init(rumConfig())
	SplunkRum.setGlobalAttributes({ 'checkout.flow': 'standard' })
	const tracer = trace.getTracer('checkout')

	return () =>
		tracer.startActiveSpan('checkout.submit', async (span) => {
			try {
				const result = await loadCheckout()
				span.setAttribute('checkout.result', result)
			} catch (error) {
				span.setStatus({ code: SpanStatusCode.ERROR })
				await SplunkRum.reportError(new Error('Checkout failed.'), span.spanContext())
				throw error
			} finally {
				span.end()
			}
		})
}
