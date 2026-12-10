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

import { ConsoleSpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'
import { SplunkRum } from '@splunk/otel-web'

import { loadCheckout } from './checkout'
import { rumConfig } from './config'

export function init() {
	// This browser SDK global provides a fallback for a limit the app does not otherwise set.
	Object.assign(window, { OTEL_SPAN_EVENT_COUNT_LIMIT: 16 })
	SplunkRum.init({
		...rumConfig(),
		tracer: {
			forceFlushTimeoutMillis: 1500,
			generalLimits: { attributeCountLimit: 64, attributeValueLengthLimit: 128 },
			mergeResourceWithDefaults: false,
			spanLimits: { attributeCountLimit: 32 },
		},
	})

	const extraProcessor = new SimpleSpanProcessor(new ConsoleSpanExporter())
	const provider = SplunkRum.provider
	provider?.addSpanProcessor(extraProcessor)
	const activeProcessor = provider?.getActiveSpanProcessor()
	document.body.dataset.agentResourceAvailable = String(Boolean(provider?.resource.attributes))

	return async () => {
		await loadCheckout()
		await activeProcessor?.forceFlush()
	}
}

// A separate action can flush the entire provider before a navigation.
export function flushBeforeNavigation() {
	return SplunkRum.provider?.forceFlush()
}
