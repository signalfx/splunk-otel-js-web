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

// https://github.com/omrilotan/isbot

import { createIsBotFromList, list } from 'isbot'

function createBotDetector() {
	try {
		// Keep Splunk Synthetics traffic eligible for collection when filtering is enabled.
		return createIsBotFromList(list.filter((pattern) => pattern !== 'synthetic'))
	} catch {
		// Older browsers may reject regular expressions that use lookbehind.
		return null
	}
}

const detectBot = createBotDetector()

export function isBot(userAgent?: string | null): boolean {
	if (!userAgent) {
		return false
	}

	return detectBot?.(userAgent) ?? false
}
