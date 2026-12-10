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

declare global {
	interface Window {
		SplunkRum: SplunkOtelWebType
		checkoutRumConfig?: { realm: string; rumAccessToken: string }
	}
}

export function rumConfig() {
	const { realm, rumAccessToken } = window.checkoutRumConfig ?? {}

	if (!realm || !rumAccessToken) {
		throw new Error('Set the checkout app’s browser RUM configuration first.')
	}

	return {
		applicationName: 'checkout-example',
		deploymentEnvironment: 'demo',
		realm,
		rumAccessToken,
		user: { trackingMode: 'noTracking' as const },
	}
}
