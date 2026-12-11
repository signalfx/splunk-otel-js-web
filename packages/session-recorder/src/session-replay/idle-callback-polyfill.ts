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

/** Age at which the head can run past the idle budget and take a turn ahead of expired timeouts. */
export const MAX_WAIT_MS = 1000

/** Time given to callbacks in each run of the queue while none of them is overdue. */
export const IDLE_BUDGET_MS = 8

/** Stop starting callbacks after this much time in a single drain. */
export const MAX_DRAIN_MS = 50

/** Set on the installed `requestIdleCallback` so the polyfill can be recognised. */
export const POLYFILL_MARKER = '__splunkIdleCallbackPolyfill'

interface PendingCallback {
	/** The callback can run past the idle budget once this time is reached. */
	agedAt: number
	callback: IdleRequestCallback
	handle: number
	next?: PendingCallback
	prev?: PendingCallback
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
	// The linked FIFO lets expired and cancelled callbacks unlink without leaving slots behind.
	// The min-heap finds expired timeouts without scanning the FIFO.
	let first: PendingCallback | undefined
	let last: PendingCallback | undefined
	const callbacksByHandle = new Map<number, PendingCallback>()
	const timeouts: PendingCallback[] = []
	let nextHandle = 1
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
		const { next, prev } = pending
		if (prev) {
			prev.next = next
		} else {
			first = next
		}

		if (next) {
			next.prev = prev
		} else {
			last = prev
		}

		pending.next = undefined
		pending.prev = undefined
		callbacksByHandle.delete(pending.handle)
		if (pending.timeoutIndex >= 0) {
			const lastTimeout = timeouts.pop()
			if (lastTimeout && lastTimeout !== pending) {
				placeTimeout(lastTimeout, pending.timeoutIndex)
			}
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
		let agedHeadRan = false

		while (first) {
			const now = performance.now()
			if (now - drainStart >= MAX_DRAIN_MS) {
				break
			}

			const nextTimeout = timeouts[0]
			const expired = nextTimeout && now >= nextTimeout.timeoutAt ? nextTimeout : undefined
			// Set aside one turn per drain for an aged head, then resume deadline order.
			const agedHeadHasTurn: boolean = !agedHeadRan && now >= first.agedAt
			const pending = agedHeadHasTurn ? first : (expired ?? first)
			if (!expired && now >= idleDeadline && now < pending.agedAt) {
				break
			}

			agedHeadRan ||= agedHeadHasTurn
			removePending(pending)
			runCallback(pending.callback, pending.timeoutAt, now, idleDeadline)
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
				agedAt: now + MAX_WAIT_MS,
				callback,
				handle,
				prev: last,
				timeoutAt,
				timeoutIndex: -1,
			}
			if (last) {
				last.next = pending
			} else {
				first = pending
			}

			last = pending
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
