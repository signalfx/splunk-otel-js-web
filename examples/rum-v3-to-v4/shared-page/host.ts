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

import type { SplunkOtelWebType } from '@splunk/otel-web'

import { bindCheckout, loadCheckout } from '../src/checkout'
import { rumConfig } from '../src/config'

// This page's CDN agent owns the global tracer provider. The separately built widget creates spans with it.
export async function initHost(agent: SplunkOtelWebType) {
	// Initialize the API 1.10 registry before loading the independently built widget.
	// Deploy matching API versions and keep the CDN agent as the only provider owner.
	agent.init(rumConfig())
	const { configureWidgetDiagnostics, getWidgetTracer } = await import('./widget/tracing')
	configureWidgetDiagnostics()
	const tracer = getWidgetTracer()

	bindCheckout(() =>
		tracer.startActiveSpan('checkout.widget.submit', async (span) => {
			try {
				return await loadCheckout()
			} finally {
				span.end()
			}
		}),
	)
}

void initHost(window.SplunkRum)
