/**
 * Render requests for a device, one at a time, folded together while they wait, as core's preview does.
 *
 * The device renders one request at a time, but each RPC's timeout ran from when it was sent. So a burst
 * of requests (an agent changing args without waiting for replies) queued on the device until the
 * last ones timed out on the server and answered 500 though the device was fine. Here the server runs
 * a device's renders in turn, so a request's timeout counts only its own render. Like core's
 * `onUpdateArgs` (it updates `ArgsStore` at once, and a `rerender()` during a render only enqueues
 * one more), requests that arrive while another render runs are applied together and rendered once.
 * Each one answers with that render, `coalesced` counting the requests it applied.
 *
 * Requests are folded only where that is the same as applying them in order: into the last request
 * still waiting, for the same story (or the one shown), unless the newer one resets args or remounts.
 * A newer request for another story supersedes the waiting one, as a new selection in core's preview
 * tears down the render before it: the waiting request is not rendered and answers 409, so a burst
 * waits for at most one render besides its own. Exclusive work (a screenshot after its render, a test)
 * runs alone, in order, and is never superseded.
 */
import type { RenderParams, RenderResult } from '../remote/protocol.ts'
import { getRelay } from './relay.ts'
import { RequestError } from './requests.ts'

const DEFAULT_TIMEOUT_MS = 15_000
/** On top of the render's own timeout, which the device reports as a `timeout` result. */
const RPC_GRACE_MS = 5_000

type Batch = { params: RenderParams; count: number; promise: Promise<RenderResult>; superseded?: RequestError }
type Lane = { tail: Promise<unknown>; waiting?: Batch }

const lanes = new Map<string, Lane>()

function lane(deviceId: string) {
  let found = lanes.get(deviceId)
  if (found === undefined) {
    found = { tail: Promise.resolve() }
    lanes.set(deviceId, found)
  }
  return found
}

/** Runs `task` after the device's earlier work, and before any work queued after it. */
function enqueue<T>(deviceId: string, task: () => Promise<T>): Promise<T> {
  const current = lane(deviceId)
  const run = current.tail.catch(() => undefined).then(task)
  current.tail = run
  // Nothing queued after it: the lane is idle again once it settles.
  void run.catch(() => undefined).finally(() => {
    if (lanes.get(deviceId) === current && current.tail === run) lanes.delete(deviceId)
  })
  return run
}

/** Runs `task` (a render and the screenshot of it, say) with no other render on the device in between. */
export function exclusive<T>(deviceId: string, task: () => Promise<T>): Promise<T> {
  // Later requests run after it, so they can't fold into a request queued before it.
  lane(deviceId).waiting = undefined
  return enqueue(deviceId, task)
}

/** Renders `params` (a resolved story id) on the device in its turn; see the module comment. */
export function queueRender(deviceId: string, params: RenderParams): Promise<RenderResult> {
  const current = lane(deviceId)
  const waiting = current.waiting
  if (waiting !== undefined) {
    const merged = fold(waiting.params, params)
    if (merged !== undefined) {
      waiting.params = merged
      waiting.count++
      return waiting.promise.then((result) => answer(result, params, waiting.count))
    }
    if (params.storyId !== undefined && params.storyId !== waiting.params.storyId) {
      const device = getRelay().getDevice(deviceId)?.label ?? deviceId
      waiting.superseded = new RequestError(
        `Superseded: a newer request for ${device} selected ${params.storyId} before this one started, so this one was not rendered and its changes were not applied. To render several stories in turn, wait for each reply.`,
        409,
      )
    }
  }
  const batch: Batch = { params, count: 1, promise: undefined as unknown as Promise<RenderResult> }
  batch.promise = enqueue(deviceId, () => {
    // Started: newer requests wait for the next turn.
    if (current.waiting === batch) current.waiting = undefined
    if (batch.superseded !== undefined) return Promise.reject(batch.superseded)
    return renderNow(deviceId, batch.params, { agent: true })
  })
  current.waiting = batch
  return batch.promise.then((result) => answer(result, params, batch.count))
}

/**
 * A render RPC whose timeout starts now; for work already inside {@link exclusive}. An agent's render
 * (`agent`) goes through `Relay.agentRender`, which then syncs the followers of the previews the device leads.
 */
export function renderNow(deviceId: string, params: RenderParams, { agent = false, graceMs = RPC_GRACE_MS }: { agent?: boolean; graceMs?: number } = {}) {
  const relay = getRelay()
  const timeoutMs = (params.timeoutMs ?? DEFAULT_TIMEOUT_MS) + graceMs
  return agent ? relay.agentRender(deviceId, params, timeoutMs) : relay.rpc(deviceId, 'render', params, timeoutMs)
}

/**
 * `a` then `b` as one request, or undefined where that would differ from applying them in order. The
 * device applies a request's reset, then its story or remount, then args, then globals.
 */
function fold(a: RenderParams, b: RenderParams): RenderParams | undefined {
  // A reset or remount after `a` would undo or re-mount over `a`'s changes.
  if (b.resetArgs === true || b.remount === true) return undefined
  // `b` without a story means the one shown, which after `a` is `a`'s.
  if (b.storyId !== undefined && b.storyId !== a.storyId) return undefined
  const merged: RenderParams = { ...a }
  if (b.args !== undefined) merged.args = { ...a.args, ...b.args }
  if (b.globals !== undefined) merged.globals = { ...a.globals, ...b.globals }
  if (a.timeoutMs !== undefined || b.timeoutMs !== undefined) merged.timeoutMs = Math.max(a.timeoutMs ?? DEFAULT_TIMEOUT_MS, b.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  return merged
}

/** The render as one request sees it: only its own rejected args and globals, and how many requests it applied. */
function answer(result: RenderResult, params: RenderParams, count: number): RenderResult {
  if (count === 1) return result
  const own = new Set([...Object.keys(params.args ?? {}), ...Object.keys(params.globals ?? {})])
  const rejected = result.rejected?.filter((message) => {
    const name = rejectedName(message)
    return name === undefined || own.has(name)
  })
  const { rejected: _all, ...rest } = result
  return { ...rest, ...(rejected !== undefined && rejected.length > 0 ? { rejected } : {}), coalesced: count }
}

/**
 * The arg or global a `rejected` message names. They are written in `remote/validate.ts` and start with
 * `Ignored unknown arg "name"`, `Ignored unknown global "name"` or `Ignored name` (then `:`, `.` or `[`).
 */
function rejectedName(message: string) {
  const match = /^Ignored (?:unknown (?:arg|global) "([^"]+)"|([^\s:.[]+))/.exec(message)
  return match?.[1] ?? match?.[2]
}
