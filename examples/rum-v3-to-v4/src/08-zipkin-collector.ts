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

import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace'
import { SplunkRum } from '@splunk/otel-web'

import { rumConfig } from './config'

// Conditional on agent v4 dropping Splunk's Zipkin support. The collector must accept browser OTLP here.
const otlpEndpoint = 'https://collector.example.invalid/v1/traces'

export function init() {
	SplunkRum.init({
		applicationName: 'checkout-example',
		beaconEndpoint: otlpEndpoint,
		exporter: { otlp: true },
	})
}

export function initWithDirectExporter() {
	SplunkRum.init({
		...rumConfig(),
		spanProcessors: [new BatchSpanProcessor({ exporter: new OTLPTraceExporter({ url: otlpEndpoint }) })],
	})
}
