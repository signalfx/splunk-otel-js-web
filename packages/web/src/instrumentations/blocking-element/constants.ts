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

export const BLOCKING_ELEMENT_MODULE_NAME = 'splunk-blocking-element'
export const BLOCKING_ELEMENT_SPAN_NAME = 'blockingElement'

export const BROWSER_ELEMENT_SELECTOR_ATTRIBUTE = RumSemConv.BROWSER_ELEMENT_SELECTOR
export const BROWSER_ELEMENT_ID_ATTRIBUTE = RumSemConv.BROWSER_ELEMENT_ID
export const BROWSER_ELEMENT_CLASS_ATTRIBUTE = RumSemConv.BROWSER_ELEMENT_CLASS
export const BROWSER_ELEMENT_TAG_ATTRIBUTE = RumSemConv.BROWSER_ELEMENT_TAG
export const BROWSER_ELEMENT_XPATH_ATTRIBUTE = RumSemConv.BROWSER_ELEMENT_XPATH
export const BROWSER_ELEMENT_COMPLETION_ATTRIBUTE = RumSemConv.BROWSER_ELEMENT_COMPLETION
export const BROWSER_ELEMENT_COMPLETION_COMPLETED = 'completed'
export const BROWSER_ELEMENT_COMPLETION_INTERRUPTED = 'interrupted'
export const BROWSER_ELEMENT_COMPLETION_TIMEOUT = 'timeout'
export const BROWSER_ELEMENT_COMPLETION_VISIBILITY_HIDDEN = 'visibility_hidden'

// TODO: revisit whether 1000 is the right cap — may be too high.
/** Sanity cap on concurrently open element spans; startSpan no-ops past this. */
export const MAX_OPEN_ELEMENT_SPANS = 1000

/** Default for maxElementSpanDuration: forcibly ends a span open this long with completion="timeout". */
export const DEFAULT_MAX_ELEMENT_SPAN_DURATION = 180_000
