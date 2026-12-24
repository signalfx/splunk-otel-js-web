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

import { context, type ContextManager, propagation, type TextMapPropagator, trace } from '@opentelemetry/api'
import { TracerProvider } from '@opentelemetry/sdk-trace'

export class SplunkWebTracerProvider extends TracerProvider {
	private _unregisterGlobals?: () => void

	registerGlobalApis({
		contextManager,
		propagator,
	}: {
		contextManager: ContextManager
		propagator: TextMapPropagator
	}): void {
		if (this._unregisterGlobals) {
			return
		}

		const registeredTrace = trace.setGlobalTracerProvider(this)
		const registeredProvider = trace.getTracerProvider()
		const registeredContext = context.setGlobalContextManager(contextManager)
		const registeredPropagation = propagation.setGlobalPropagator(propagator)

		if (registeredContext) {
			contextManager.enable()
		}

		if (!registeredTrace || !registeredContext || !registeredPropagation) {
			// OTel also logs registration errors when the existing API accepts our diagnostic logger.
			console.warn(
				'[Splunk]: Some OpenTelemetry globals could not be registered. Check for an existing provider or a conflicting OpenTelemetry API version.',
			)
		}

		this._unregisterGlobals = () => {
			if (registeredPropagation) {
				propagation.disable()
			}

			if (registeredContext) {
				context.disable()
			}

			if (registeredTrace && trace.getTracerProvider() === registeredProvider) {
				trace.disable()
			}
		}
	}

	shutdown(): Promise<void> {
		this._unregisterGlobals?.()
		this._unregisterGlobals = undefined
		return super.shutdown()
	}
}
