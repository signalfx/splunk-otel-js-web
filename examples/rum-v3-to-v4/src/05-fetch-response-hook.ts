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

import { SplunkRum } from '@splunk/otel-web'

import { rumConfig } from './config'

export function init() {
	SplunkRum.init({
		...rumConfig(),
		instrumentations: {
			fetch: {
				applyCustomAttributesOnSpan(span, _request, response) {
					if (!(response instanceof Response)) return
					span.setAttribute('checkout.http_ok', response.ok)

					// The successful body path in the v3 agent hands this hook a separate response clone.
					if (new URL(response.url).pathname.endsWith('/checkout.json')) {
						void response.json().then(
							(body) => span.setAttribute('checkout.result', body?.result === 'accepted' ? 'accepted' : 'unknown'),
							() => undefined,
						)
					}
				},
			},
		},
	})
}
