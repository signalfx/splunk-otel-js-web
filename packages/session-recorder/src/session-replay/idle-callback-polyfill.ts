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

/**
 * A bounded `requestIdleCallback` for browsers that do not implement it (Safari on macOS and iOS).
 *
 * The session replay module installs its own fallback on `window` when `window.requestIdleCallback` is
 * undefined. That fallback re-schedules every pending callback on each animation frame and, while the main
 * thread stays busy, never runs callbacks registered without a `timeout`. A page that calls
 * `requestIdleCallback` without a timeout can then build up an unbounded backlog of pending callbacks.
 *
 * This polyfill is installed under the same condition, before the session replay module loads, so the
 * fallback is never installed. Browsers with a native implementation are left untouched.
 */

/** Age at which callbacks can run past the idle budget, subject to the drain cap. */
export const MAX_WAIT_MS = 1000

/** Time given to callbacks in each run of the queue while none of them is overdue. */
export const IDLE_BUDGET_MS = 8

/** Upper bound for a single run of the queue, so a backlog of overdue callbacks cannot block the page. */
export const MAX_DRAIN_MS = 50

/** Set on the installed `requestIdleCallback` so the polyfill can be recognised. */
export const POLYFILL_MARKER = '__splunkIdleCallbackPolyfill'

interface PendingCallback {
	callback: IdleRequestCallback | undefined
	handle: number
	/** The callback may run past the idle budget once this time is reached. */
	runBy: number
	/** Caller deadline, or Infinity when no timeout was supplied. */
	timeoutAt: number
	timeoutIndex: number
}

export interface IdleCallbackPolyfill {
	cancelIdleCallback: (handle: number) => void
	pendingCount: () => number
	requestIdleCallback: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
}

export interface IdleCallbackTarget {
	cancelIdleCallback?: (handle: number) => void
	requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
}

export function createIdleCallbackPolyfill(): IdleCallbackPolyfill {
	// Ordinary callbacks run in request order. A min-heap lets expired timeouts run first
	// without scanning the queue or scheduling a separate timer for each callback.
	let queue: Array<PendingCallback | undefined> = []
	const callbacksByHandle = new Map<number, PendingCallback>()
	const timeouts: PendingCallback[] = []
	let nextHandle = 1
	let queueHead = 0
	let isDrainScheduled = false

	const expiresBefore = (left: PendingCallback, right: PendingCallback) =>
		left.timeoutAt < right.timeoutAt || (left.timeoutAt === right.timeoutAt && left.handle < right.handle)

	const placeTimeout = (pending: PendingCallback, startIndex: number) => {
		let index = startIndex
		while (index > 0) {
			const parentIndex = Math.floor((index - 1) / 2)
			const parent = timeouts[parentIndex]
			if (!expiresBefore(pending, parent)) {
				break
			}

			timeouts[index] = parent
			parent.timeoutIndex = index
			index = parentIndex
		}

		while (index * 2 + 1 < timeouts.length) {
			let childIndex = index * 2 + 1
			const rightIndex = childIndex + 1
			if (rightIndex < timeouts.length && expiresBefore(timeouts[rightIndex], timeouts[childIndex])) {
				childIndex = rightIndex
			}

			const child = timeouts[childIndex]
			if (!expiresBefore(child, pending)) {
				break
			}

			timeouts[index] = child
			child.timeoutIndex = index
			index = childIndex
		}

		timeouts[index] = pending
		pending.timeoutIndex = index
	}

	const removePending = (pending: PendingCallback) => {
		// A cancelled callback or one taken from the heap can still have a FIFO slot.
		// Release the callback immediately and skip its slot when the head reaches it.
		pending.callback = undefined
		callbacksByHandle.delete(pending.handle)
		if (pending.timeoutIndex >= 0) {
			const last = timeouts.pop()
			if (last && last !== pending) {
				placeTimeout(last, pending.timeoutIndex)
			}
		}

		if (callbacksByHandle.size === 0) {
			queue = []
			queueHead = 0
		}
	}

	const scheduleDrain = () => {
		if (isDrainScheduled || callbacksByHandle.size === 0) {
			return
		}

		isDrainScheduled = true
		setTimeout(drain, 1)
	}

	const drain = () => {
		isDrainScheduled = false
		const drainStart = performance.now()
		const idleDeadline = drainStart + IDLE_BUDGET_MS

		while (queueHead < queue.length) {
			const now = performance.now()
			if (now - drainStart >= MAX_DRAIN_MS) {
				break
			}

			const nextTimeout = timeouts[0]
			const expired = nextTimeout && now >= nextTimeout.timeoutAt ? nextTimeout : undefined
			const pending = expired ?? queue[queueHead]
			if (!pending?.callback) {
				queue[queueHead] = undefined
				queueHead += 1
				continue
			}

			if (!expired) {
				if (now >= idleDeadline && now < pending.runBy) {
					break
				}

				queue[queueHead] = undefined
				queueHead += 1
			}

			const callback = pending.callback
			removePending(pending)
			runCallback(callback, pending.timeoutAt, now, idleDeadline)
		}

		if (queueHead === queue.length) {
			queue = []
			queueHead = 0
		} else if (queueHead >= 1024 && queueHead * 2 >= queue.length) {
			queue = queue.slice(queueHead)
			queueHead = 0
		}

		scheduleDrain()
	}

	return {
		cancelIdleCallback: (handle) => {
			const pending = callbacksByHandle.get(handle)
			if (pending) {
				removePending(pending)
			}
		},
		pendingCount: () => callbacksByHandle.size,
		requestIdleCallback: (callback, options) => {
			if (typeof callback !== 'function') {
				throw new TypeError('requestIdleCallback: callback is not a function')
			}

			const now = performance.now()
			const timeout = options?.timeout
			const timeoutAt = typeof timeout === 'number' && timeout > 0 ? now + timeout : Infinity
			const handle = nextHandle
			nextHandle += 1

			const pending: PendingCallback = {
				callback,
				handle,
				runBy: Math.min(timeoutAt, now + MAX_WAIT_MS),
				timeoutAt,
				timeoutIndex: -1,
			}
			queue.push(pending)
			callbacksByHandle.set(handle, pending)
			if (Number.isFinite(timeoutAt)) {
				placeTimeout(pending, timeouts.length)
			}

			scheduleDrain()

			return handle
		},
	}
}

function runCallback(callback: IdleRequestCallback, timeoutAt: number, now: number, idleDeadline: number) {
	const didTimeout = now >= timeoutAt
	const deadlineTimestamp = didTimeout ? now : idleDeadline
	const deadline: IdleDeadline = {
		didTimeout,
		timeRemaining: () => Math.max(0, deadlineTimestamp - performance.now()),
	}

	try {
		callback(deadline)
	} catch (error) {
		// Report like an uncaught error in a native idle callback, without stopping the remaining callbacks.
		reportCallbackError(error)
	}
}

function reportCallbackError(error: unknown) {
	const report = (globalThis as { reportError?: (error: unknown) => void }).reportError
	if (typeof report === 'function') {
		report(error)
		return
	}

	setTimeout(() => {
		throw error
	})
}

/**
 * Installs the polyfill on `target` when it has no `requestIdleCallback`.
 * Uses the same condition as the session replay fallback, so nothing changes where that fallback would not apply.
 *
 * @returns `true` if the polyfill was installed.
 */
export function installIdleCallbackPolyfill(target: IdleCallbackTarget): boolean {
	if (target.requestIdleCallback !== undefined) {
		return false
	}

	const polyfill = createIdleCallbackPolyfill()
	const requestIdleCallback: NonNullable<IdleCallbackTarget['requestIdleCallback']> = (callback, options) =>
		polyfill.requestIdleCallback(callback, options)
	Object.defineProperty(requestIdleCallback, POLYFILL_MARKER, { value: true })

	target.requestIdleCallback = requestIdleCallback
	target.cancelIdleCallback = polyfill.cancelIdleCallback

	return true
}
