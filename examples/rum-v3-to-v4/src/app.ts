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

import { bindCheckout } from './checkout'

const scenarios = new Map<string, () => Promise<{ init: () => void | (() => Promise<unknown>) }>>([
	['agent', () => import('./01-agent-only')],
	['collector', () => import('./08-zipkin-collector')],
	['exporter', async () => ({ init: (await import('./08-zipkin-collector')).initWithDirectExporter })],
	['extensions', () => import('./03-custom-sdk-extensions')],
	['fetch', () => import('./05-fetch-response-hook')],
	['limits', () => import('./06-agent-provider-and-limits')],
	['manual', () => import('./02-manual-tracing')],
	['redaction', () => import('./04-export-redaction')],
	['replay', async () => ({ init: (await import('./01-agent-only')).initWithReplay })],
	['standalone', () => import('./07-own-otel-provider')],
])

const scenario = new URLSearchParams(window.location.search).get('scenario')
const loadScenario = scenario ? scenarios.get(scenario) : undefined

if (loadScenario) {
	void loadScenario()
		.then(({ init }) => bindCheckout(init() || undefined))
		.catch(() => {
			document.querySelector<HTMLOutputElement>('#status')!.value = 'Check the scenario configuration and dependencies.'
		})
}
