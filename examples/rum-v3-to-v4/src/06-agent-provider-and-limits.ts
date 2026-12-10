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

import { ConsoleSpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace'
import { SplunkRum } from '@splunk/otel-web'

import { loadCheckout } from './checkout'
import { rumConfig } from './config'

export function init() {
	const extraProcessor = new SimpleSpanProcessor({ exporter: new ConsoleSpanExporter() })
	SplunkRum.init({
		...rumConfig(),
		spanProcessors: [extraProcessor],
		tracer: {
			// This candidate assumes the agent preserves resource default opt-out as a Splunk option.
			mergeResourceWithDefaults: false,
			// Fold general limits and browser defaults in. The existing span attribute count takes precedence.
			spanLimits: { attributeCountLimit: 32, attributeValueLengthLimit: 128, eventCountLimit: 16 },
		},
	})

	document.body.dataset.agentResourceAvailable = String(Boolean(SplunkRum.resource?.attributes))

	return async () => {
		await loadCheckout()
		// To flush only the app's destination, call extraProcessor.forceFlush().
		await flushBeforeNavigation()
	}
}

// A separate action can flush the entire provider before a navigation.
export function flushBeforeNavigation() {
	return SplunkRum.provider?.forceFlush({ timeoutMillis: 1500 })
}
