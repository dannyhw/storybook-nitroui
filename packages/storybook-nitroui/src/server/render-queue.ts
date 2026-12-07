/**
 * Render requests for a device, one at a time, folded together while they wait, as core's preview does.
 *
 * The device renders one request at a time, but each RPC's timeout ran from when it was sent. So a burst
 * of requests (an agent changing args without waiting for replies) queued on the device until the
 * last ones timed out on the server and answered 500 though the device was fine. Here the server runs
 * a device's renders in turn, so a request's RPC timeout counts only its own render. Like core's
 * `onUpdateArgs` (it updates `ArgsStore` at once, and a `rerender()` during a render only enqueues
 * one more), requests that arrive while another render runs are applied together and rendered once.
 * Each one answers with that render, `coalesced` counting the requests it applied.
 *
 * Every request is either applied as it would be in order, or answered 409 with nothing applied:
 * - A request joins the last one still waiting where applying them together is the same as applying
 *   them in order: the same story (or the one shown), and the newer one doesn't reset args or remount.
 *   A request for another story can join requests that only set globals, as globals aren't per story.
 * - A value the device rejects (`RenderResult.rejected`) leaves an arg or global as it was, so where a
 *   rejected value replaced an earlier one in the same render, the earlier one is rendered next, as in
 *   order. Each request hears only about the values it sent.
 * - A newer request for another story supersedes the waiting one, as a new selection in core's preview
 *   tears down the render before it: requests that select a story, set args, reset or remount answer 409
 *   and nothing of theirs is applied; requests that only set globals move on to the newer one. A request
 *   without a story is never superseded, as it may be meant for the story selected next.
 * - Exclusive work (a screenshot after its render, a test) runs alone, in order, and is never folded.
 *
 * This orders the server's own work (the HTTP API, MCP, `storybook tools`, the test runner). The web
 * manager's frames and follower syncs reach the device through the relay, outside this queue.
 */
import type { RenderParams, RenderResult } from '../remote/protocol.ts'
import { getRelay } from './relay.ts'
import { RequestError } from './requests.ts'

const DEFAULT_TIMEOUT_MS = 15_000
/** On top of the render's own timeout, which the device reports as a `timeout` result. */
const RPC_GRACE_MS = 5_000

type Member = { params: RenderParams; resolve: (result: RenderResult) => void; reject: (error: unknown) => void }
type Batch = { members: Member[] }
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

/** Runs `task` (a render and the screenshot of it, say) with no other queued render in between. */
export function exclusive<T>(deviceId: string, task: () => Promise<T>): Promise<T> {
  // Later requests run after it, so they can't join a request queued before it.
  lane(deviceId).waiting = undefined
  return enqueue(deviceId, task)
}

/** Renders `params` (a resolved story id) on the device in its turn; see the module comment. */
export function queueRender(deviceId: string, params: RenderParams): Promise<RenderResult> {
  const current = lane(deviceId)
  return new Promise<RenderResult>((resolve, reject) => {
    const member: Member = { params, resolve, reject }
    const waiting = current.waiting
    if (waiting !== undefined && canJoin(waiting, params)) {
      waiting.members.push(member)
      return
    }
    const batch: Batch = { members: [member] }
    if (waiting !== undefined && supersedes(waiting, params)) {
      const device = getRelay().getDevice(deviceId)?.label ?? deviceId
      const error = new RequestError(
        `Superseded: a request for another story on ${device} (${params.storyId}) arrived before this one started, so this one was not rendered and nothing in it was applied, as a new selection replaces a pending one in Storybook. To render each request, send the next one for this device after the reply.`,
        409,
        'superseded',
      )
      // Globals aren't per story: requests that only set them move on to the newer request.
      const moved = waiting.members.filter((other) => globalsOnly(other.params))
      for (const other of waiting.members) if (!moved.includes(other)) other.reject(error)
      waiting.members = []
      batch.members.unshift(...moved)
    }
    current.waiting = batch
    void enqueue(deviceId, async () => {
      // Started: newer requests wait for the next turn.
      if (current.waiting === batch) current.waiting = undefined
      if (batch.members.length === 0) return
      try {
        const { result, rejected } = await renderBatch(deviceId, batch.members.map((other) => other.params))
        batch.members.forEach((other, index) => other.resolve(answer(result, rejected[index]!, batch.members.length)))
      } catch (error) {
        for (const other of batch.members) other.reject(error)
      }
    })
  })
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

function globalsOnly(params: RenderParams) {
  return params.storyId === undefined && params.args === undefined && params.resetArgs !== true && params.remount !== true
}

/** The story a batch selects, if a request in it names one. */
function storyOf(batch: Batch) {
  return batch.members.find((member) => member.params.storyId !== undefined)?.params.storyId
}

/** Whether `params` can be applied together with the batch, with the same result as after it. */
function canJoin(batch: Batch, params: RenderParams) {
  if (batch.members.length === 0) return false
  // A reset or remount after the batch would undo or mount over its changes.
  if (params.resetArgs === true || params.remount === true) return false
  const story = storyOf(batch)
  // Without a story it means the one shown, which after the batch is the batch's.
  if (params.storyId === undefined || params.storyId === story) return true
  // Another story: fine after requests that only set globals.
  return story === undefined && batch.members.every((member) => globalsOnly(member.params))
}

function supersedes(batch: Batch, params: RenderParams) {
  const story = storyOf(batch)
  return story !== undefined && params.storyId !== undefined && params.storyId !== story
}

type Value = { key: string; name: string; value: unknown; member: number }

/**
 * Renders a batch's requests, in order, as one render; then, where the device rejected a value that
 * replaced an earlier one, renders the earlier one, until none is left. The device applies a request's
 * reset, then its story or remount, then args, then globals; at most one request of a batch resets or
 * remounts (later ones don't join), and the requests before it only set globals.
 */
async function renderBatch(deviceId: string, requests: RenderParams[]): Promise<{ result: RenderResult; rejected: string[][] }> {
  const values: Value[] = []
  requests.forEach((params, member) => {
    for (const kind of ['args', 'globals'] as const) {
      for (const [name, value] of Object.entries(params[kind] ?? {})) values.push({ key: `${kind}:${name}`, name, value, member })
    }
  })
  const storyId = requests.find((params) => params.storyId !== undefined)?.storyId
  const timeoutMs = requests.some((params) => params.timeoutMs !== undefined)
    ? Math.max(...requests.map((params) => params.timeoutMs ?? DEFAULT_TIMEOUT_MS))
    : undefined
  const rejected = requests.map((): string[] => [])
  // The value of each arg and global the device is given, by key: the last one sent.
  const trying = new Map<string, number>()
  values.forEach((value, index) => trying.set(value.key, index))
  const changes = () => {
    const pick = (kind: string) => {
      const picked = [...trying].filter(([key]) => key.startsWith(`${kind}:`)).map(([, index]) => [values[index]!.name, values[index]!.value])
      return picked.length === 0 ? {} : { [kind]: Object.fromEntries(picked) }
    }
    return { ...pick('args'), ...pick('globals'), ...(timeoutMs !== undefined ? { timeoutMs } : {}) }
  }
  let params: RenderParams = {
    ...(storyId !== undefined ? { storyId } : {}),
    ...(requests.some((request) => request.resetArgs === true) ? { resetArgs: true } : {}),
    ...(requests.some((request) => request.remount === true) ? { remount: true } : {}),
    ...changes(),
  }
  let durationMs = 0
  for (;;) {
    const result = await renderNow(deviceId, params, { agent: true })
    durationMs += result.durationMs
    const retry = new Map<string, number>()
    for (const message of result.rejected ?? []) {
      const name = rejectedName(message)
      const keys = [...trying.keys()].filter((key) => name !== undefined && key.endsWith(`:${name}`))
      // A message that names no value given goes to every request.
      if (keys.length === 0) for (const list of rejected) list.push(message)
      for (const key of keys) {
        const index = trying.get(key)!
        rejected[values[index]!.member]!.push(message)
        // In order, the earlier value would have stayed: give it next.
        const earlier = values.findLastIndex((value, other) => other < index && value.key === key)
        if (earlier >= 0) retry.set(key, earlier)
      }
    }
    if (retry.size === 0 || result.status === 'missing' || result.status === 'timeout') {
      const { rejected: _all, ...rest } = result
      return { result: { ...rest, durationMs }, rejected }
    }
    trying.clear()
    for (const [key, index] of retry) trying.set(key, index)
    params = { storyId: result.storyId, ...changes() }
  }
}

/** The render as one request sees it: its own rejected values, and how many requests the render applied. */
function answer(result: RenderResult, rejected: string[], count: number): RenderResult {
  return { ...result, ...(rejected.length > 0 ? { rejected } : {}), ...(count > 1 ? { coalesced: count } : {}) }
}

/**
 * The arg or global a `rejected` message names. They are written in `remote/validate.ts` and start with
 * `Ignored unknown arg "name"`, `Ignored unknown global "name"` or `Ignored name` (then `:`, `.` or `[`).
 */
function rejectedName(message: string) {
  const match = /^Ignored (?:unknown (?:arg|global) "([^"]+)"|([^\s:.[]+))/.exec(message)
  return match?.[1] ?? match?.[2]
}
