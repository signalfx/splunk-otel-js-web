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

import { InstrumentationBase, InstrumentationConfig } from '@opentelemetry/instrumentation'
import * as RumSemConv from '@splunk/rum-semantic-conventions'

import { NavigationMetricsManager, SessionManager } from '../managers'
import { setBrowserNavigationPageAttributes } from '../managers/navigation-metrics-manager/navigation-relevance'
import { SplunkOtelWebConfig } from '../types'
import { VERSION } from '../version'
import { isLoafInstrumentationEnabled, isLongAnimationFrameSupported } from './loaf'

const LONGTASK_PERFORMANCE_TYPE = 'longtask'
const MODULE_NAME = 'splunk-longtask'

const getIndexedAttributeKey = (attributeKey: string, attribution: any, index: number) => {
	const prefixLength = RumSemConv.LONGTASK_ATTRIBUTION_NAME.lastIndexOf('.')
	const prefix = attributeKey.slice(0, prefixLength)
	return attribution > 1 ? `${prefix}[${index}]${attributeKey.slice(prefixLength)}` : attributeKey
}

/**
 * @deprecated Prefer SplunkLongAnimationFrameInstrumentation via `instrumentations.loaf`.
 * Keep longtask enabled only as fallback coverage for browsers without LoAF support.
 */
export class SplunkLongTaskInstrumentation extends InstrumentationBase {
	private _longtaskObserver: PerformanceObserver | undefined

	private initOptions: SplunkOtelWebConfig

	constructor(
		config: InstrumentationConfig = {},
		initOptions: SplunkOtelWebConfig,
		public sessionManager?: SessionManager,
		public navigationMetricsManager?: NavigationMetricsManager,
	) {
		super(MODULE_NAME, VERSION, Object.assign({}, config))

		this.initOptions = initOptions
	}

	disable(): void {
		if (!this.isSupported()) {
			return
		}

		this._longtaskObserver?.disconnect()
	}

	enable(): void {
		if (!this.isSupported()) {
			return
		}

		if (this.shouldSuppressForLoaf()) {
			return
		}

		this._longtaskObserver = new PerformanceObserver((list) => {
			list.getEntries().forEach((entry) => this._createSpanFromEntry(entry))
		})
		this._longtaskObserver.observe({ buffered: true, type: LONGTASK_PERFORMANCE_TYPE })
	}

	init(): void {}

	private _createSpanFromEntry(entry: PerformanceEntry) {
		const span = this.tracer.startSpan(LONGTASK_PERFORMANCE_TYPE, {
			startTime: entry.startTime,
		})

		span.setAttribute(RumSemConv.COMPONENT, MODULE_NAME)
		setBrowserNavigationPageAttributes(span, this.navigationMetricsManager, entry.startTime)
		span.setAttribute(RumSemConv.LONGTASK_NAME, entry.name)
		span.setAttribute(RumSemConv.LONGTASK_ENTRY_TYPE, entry.entryType)
		span.setAttribute(RumSemConv.LONGTASK_DURATION, entry.duration)

		const attributionList = (entry as any).attribution
		if (Array.isArray(attributionList)) {
			attributionList.forEach((attribution, index) => {
				span.setAttribute(
					getIndexedAttributeKey(RumSemConv.LONGTASK_ATTRIBUTION_NAME, attribution, index),
					attribution.name,
				)
				span.setAttribute(
					getIndexedAttributeKey(RumSemConv.LONGTASK_ATTRIBUTION_ENTRY_TYPE, attribution, index),
					attribution.entryType,
				)
				span.setAttribute(
					getIndexedAttributeKey(RumSemConv.LONGTASK_ATTRIBUTION_START_TIME, attribution, index),
					attribution.startTime,
				)
				span.setAttribute(
					getIndexedAttributeKey(RumSemConv.LONGTASK_ATTRIBUTION_DURATION, attribution, index),
					attribution.duration,
				)
				span.setAttribute(
					getIndexedAttributeKey(RumSemConv.LONGTASK_ATTRIBUTION_CONTAINER_TYPE, attribution, index),
					attribution.containerType,
				)
				span.setAttribute(
					getIndexedAttributeKey(RumSemConv.LONGTASK_ATTRIBUTION_CONTAINER_SRC, attribution, index),
					attribution.containerSrc,
				)
				span.setAttribute(
					getIndexedAttributeKey(RumSemConv.LONGTASK_ATTRIBUTION_CONTAINER_ID, attribution, index),
					attribution.containerId,
				)
				span.setAttribute(
					getIndexedAttributeKey(RumSemConv.LONGTASK_ATTRIBUTION_CONTAINER_NAME, attribution, index),
					attribution.containerName,
				)
			})
		}

		span.end(entry.startTime + entry.duration)
	}

	// TODO: change name, _isSupported is taken by parent
	private isSupported(): boolean {
		// note: PerformanceObserver.supportedEntryTypes has better browser support than LongTask
		return (window.PerformanceObserver?.supportedEntryTypes ?? []).includes(LONGTASK_PERFORMANCE_TYPE)
	}

	private shouldSuppressForLoaf(): boolean {
		return isLoafInstrumentationEnabled(this.initOptions.instrumentations?.loaf) && isLongAnimationFrameSupported()
	}
}
