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

import { context } from '@opentelemetry/api'
import { suppressTracing } from '@opentelemetry/core'
import * as RumSemConv from '@splunk/rum-semantic-conventions'
import type { JsonObject, JsonValue } from 'type-fest'

import { SplunkRumRecorderConfig } from '../index'
import { log } from '../log'
import { isBoolean, isString } from '../type-guards'
import { Log, LogExporter } from '../types'
import { VERSION } from '../version'
import {
	PendingSegmentData,
	Segment,
	SessionReplay,
	SessionReplayBinarySegment,
	SessionReplayConfig,
	SessionReplayPlainSegment,
} from './cdn-module'
import { getSplunkRecorderConfig } from './config'

const MAX_CHUNK_SIZE = 4000 * 1024 // ~4000 KB

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function convert(body: JsonValue | Uint8Array, timeUnixNano: number, attributes?: JsonObject): Log {
	return { attributes, body, timeUnixNano }
}

type SessionReplaySegmentPayload = SessionReplayBinarySegment | SessionReplayPlainSegment

function isBinarySegment(segment: SessionReplaySegmentPayload): segment is SessionReplayBinarySegment {
	return segment.metadata.format === 'binary' || segment.metadata.format === 'binary-deflate'
}

interface SessionReplayEmitContext {
	data: SessionReplaySegmentPayload
	startTime: number
}

export type RecorderPublicConfig = Omit<SessionReplayConfig, 'onSegment'>

export class Recorder {
	private readonly config: RecorderPublicConfig & {
		originalFetch: (...args: Parameters<typeof fetch>) => Promise<Response>
	}

	private eventCounter = 1

	private readonly exporter: LogExporter

	private isStoppedManually: boolean = true

	private isVisibilityListenerAttached: boolean = false

	private logCounter = 1

	private sessionReplay: SessionReplay

	private readonly useBinarySegments: boolean

	constructor({
		exporter,
		initRecorderConfig,
		persistSegments,
		sessionId,
		useBinarySegments,
	}: {
		exporter: LogExporter
		initRecorderConfig: Omit<SplunkRumRecorderConfig, 'realm' | 'recorder' | 'rumAccessToken' | 'beaconEndpoint'>
		persistSegments: boolean
		sessionId: string
		useBinarySegments: boolean
	}) {
		this.exporter = exporter
		this.useBinarySegments = useBinarySegments
		this.config = {
			originalFetch: (...args) =>
				new Promise((resolve, reject) => {
					context.with(suppressTracing(context.active()), () => {
						window
							.fetch(...args)
							.then(resolve)
							.catch(reject)
					})
				}),
			...getSplunkRecorderConfig(initRecorderConfig),
		}

		let backgroundServiceSrc = this.config.features?.backgroundServiceSrc
		const backgroundService = this.config.features?.backgroundService
		if (backgroundService !== undefined) {
			if (isBoolean(backgroundService)) {
				backgroundServiceSrc = backgroundService
					? `https://cdn.observability.splunkcloud.com/o11y-gdi-rum/v${VERSION}/background-service.html`
					: undefined
			} else if (isString(backgroundService)) {
				backgroundServiceSrc = backgroundService
			}
		}

		this.sessionReplay = new SessionReplay({
			bindingKey: sessionId,
			features: {
				backgroundServiceSrc: backgroundServiceSrc,
				cacheAssets: this.config.features?.cacheAssets ?? true,
				canvas: this.config.features?.canvas ?? false,
				iframes: this.config.features?.iframes ?? false,
				packAssets: this.config.features?.packAssets ?? { hashAssetContent: true, styles: true },
				persistSegments,
				segmentFlushThresholdKb: MAX_CHUNK_SIZE / 1024,
				video: this.config.features?.video ?? false,
			},
			logLevel: this.config.logLevel ?? 'error',
			maskAllInputs: this.config.maskAllInputs ?? true,
			maskAllText: this.config.maskAllText ?? true,
			maxExportIntervalMs: this.config.maxExportIntervalMs ?? (persistSegments ? 10_000 : 5000),
			onSegment: this.onSegment,
			originalFetch: this.config.originalFetch,
			sensitivityRules: this.config.sensitivityRules ?? [],
		})
	}

	static clear() {
		if (SessionReplay) {
			log.debug('Recorder: Clearing assets')
			SessionReplay.clear()
		}
	}

	destroy() {
		log.debug('Recorder destroy')
		this.sessionReplay.destroy()
		Recorder.clear()
	}

	dismissPendingSegment(segmentId: string): Promise<void> {
		return this.sessionReplay.dismissPendingSegment(segmentId)
	}

	emitPendingSegment(segment: Segment, onSuccess: () => void) {
		this.emitSegmentPayload(this.getSegmentPayload(segment), onSuccess)
	}

	getPendingSegments(): Promise<PendingSegmentData[]> {
		return this.sessionReplay.getPendingSegments()
	}

	resume() {
		log.debug('Recorder resume')
		this.start()
	}

	start() {
		log.debug('Recorder started')
		if (document.visibilityState === 'visible') {
			void this.sessionReplay.start()
		}

		if (!this.isVisibilityListenerAttached) {
			document.addEventListener('visibilitychange', this.visibilityChangeHandler)
			this.isVisibilityListenerAttached = true
		}

		this.isStoppedManually = false
	}

	stop() {
		log.debug('Recorder stopped')
		this.sessionReplay.stop()

		if (this.isVisibilityListenerAttached) {
			document.removeEventListener('visibilitychange', this.visibilityChangeHandler)
			this.isVisibilityListenerAttached = false
		}

		this.isStoppedManually = true
	}

	private emitSegmentPayload(segmentPayloadPromise: Promise<SessionReplaySegmentPayload>, onSuccess?: () => void) {
		void this.resolveAndEmitSegmentPayload(segmentPayloadPromise, onSuccess).catch((error) => {
			log.error('Could not emit session replay segment', error)
		})
	}

	private async getSegmentPayload(segment: Segment): Promise<SessionReplaySegmentPayload> {
		return this.useBinarySegments ? await segment.toBinary({ tryCompress: false }) : segment.toPlain()
	}

	private onEmit = async (emitContext: SessionReplayEmitContext, onSuccess?: () => void) => {
		const time = Math.floor(emitContext.startTime)
		const eventI = this.eventCounter

		this.eventCounter += 1

		const isBinary = isBinarySegment(emitContext.data)
		let body: Uint8Array
		if (isBinary) {
			const segmentData = (emitContext.data as SessionReplayBinarySegment).data
			body = new Uint8Array(await segmentData.arrayBuffer())
		} else {
			const segmentData = (emitContext.data as SessionReplayPlainSegment).data
			body = encoder.encode(JSON.stringify(segmentData))
		}

		const totalC = Math.ceil(body.byteLength / MAX_CHUNK_SIZE)

		for (let i = 0; i < totalC; i++) {
			const start = i * MAX_CHUNK_SIZE
			const end = (i + 1) * MAX_CHUNK_SIZE

			const dataToConvert: Record<string, any> = {
				[RumSemConv.RR_WEB_CHUNK]: i + 1,
				[RumSemConv.RR_WEB_EVENT]: eventI,
				[RumSemConv.RR_WEB_OFFSET]: this.logCounter,
				[RumSemConv.RR_WEB_TOTAL_CHUNKS]: totalC,
				[RumSemConv.SEGMENT_METADATA]: JSON.stringify(emitContext.data.metadata),
			}

			const bodyChunk = body.slice(start, end)
			const logData = convert(isBinary ? bodyChunk : decoder.decode(bodyChunk), time, dataToConvert)

			this.logCounter += 1

			log.debug('Emitting log', logData)

			this.exporter.export([logData], i === totalC - 1 ? onSuccess : undefined)
		}
	}

	private onSegment = (segment: Segment, acknowledge: () => void) => {
		log.debug('Session replay segment: ', segment)
		this.emitSegmentPayload(this.getSegmentPayload(segment), acknowledge)
	}

	private async resolveAndEmitSegmentPayload(
		segmentPayloadPromise: Promise<SessionReplaySegmentPayload>,
		onSuccess?: () => void,
	) {
		const segmentPayload = await segmentPayloadPromise

		await this.onEmit(
			{
				data: segmentPayload,
				startTime: segmentPayload.metadata.startUnixMs,
			},
			onSuccess,
		)
	}

	private startOnVisibilityChange = () => {
		this.start()
	}

	private stopOnVisibilityChange = () => {
		this.sessionReplay.stop()
	}

	private visibilityChangeHandler = () => {
		if (document.visibilityState === 'visible') {
			if (!this.sessionReplay.isStarted && !this.isStoppedManually) {
				this.startOnVisibilityChange()
			}
		} else {
			if (this.sessionReplay.isStarted) {
				this.stopOnVisibilityChange()
			}
		}
	}
}
