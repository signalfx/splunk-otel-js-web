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

import * as RumSemConv from '@splunk/rum-semantic-conventions'

declare global {
	interface Window {
		syntheticsRunId: string | undefined
		syntheticsTestId: string | undefined
	}
}

export const SYNTHETICS_RUN_ID_ATTRIBUTE = RumSemConv.SYNTHETICS_RUN_ID

export function getSyntheticsRunId(): string | undefined {
	return window.syntheticsRunId
}

export const SYNTHETICS_TEST_ID_ATTRIBUTE = RumSemConv.SYNTHETICS_TEST_ID

export function getSyntheticsTestId(): string | undefined {
	return window.syntheticsTestId
}
