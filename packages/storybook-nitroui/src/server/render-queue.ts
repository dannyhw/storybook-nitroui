/**
 * The server's renders for a device, one at a time, in the order they arrive.
 *
 * The device renders one request at a time, but each RPC's timeout ran from when it was sent. So a burst
 * of requests (an agent changing args without waiting for replies) queued on the device until the
 * last ones timed out on the server and answered 500 though the device was fine. Here the server sends a
 * device one render at a time, so a request's RPC timeout starts with its own render, not while it
 * waits. Every request renders on its own and gets its own result.
 *
 * Exclusive work (a screenshot from its render to its capture, a test story) holds the device's turn, so
 * no other queued render runs in between. This orders the server's own work (the HTTP API, MCP,
 * `storybook tools`, the test runner); the web manager's frames and follower syncs reach the device
 * through the relay, outside this queue.
 */
import type { RenderParams, RenderResult } from '../remote/protocol.ts'
import { getRelay } from './relay.ts'

const DEFAULT_TIMEOUT_MS = 15_000
/** On top of the render's own timeout, which the device reports as a `timeout` result. */
const RPC_GRACE_MS = 5_000

/** Each device's last queued work, by device id. */
const tails = new Map<string, Promise<unknown>>()

/** Runs `task` (a render, or a render and its screenshot) after the device's earlier work. */
export function exclusive<T>(deviceId: string, task: () => Promise<T>): Promise<T> {
  const run = (tails.get(deviceId) ?? Promise.resolve()).catch(() => undefined).then(task)
  tails.set(deviceId, run)
  // Nothing queued after it: forget the device once it settles.
  void run.catch(() => undefined).finally(() => {
    if (tails.get(deviceId) === run) tails.delete(deviceId)
  })
  return run
}

/** Renders `params` (a resolved story id) on the device in its turn, as an agent's render. */
export function queueRender(deviceId: string, params: RenderParams): Promise<RenderResult> {
  return exclusive(deviceId, () => renderNow(deviceId, params, { agent: true }))
}

/**
 * A render RPC whose timeout starts now; for work already inside {@link exclusive}. An agent's render
 * (`agent`) goes through `Relay.agentRender`, which then syncs the followers of the previews the device leads.
 */
export function renderNow(deviceId: string, params: RenderParams, { agent = false, graceMs = RPC_GRACE_MS }: { agent?: boolean; graceMs?: number } = {}): Promise<RenderResult> {
  const relay = getRelay()
  const timeoutMs = (params.timeoutMs ?? DEFAULT_TIMEOUT_MS) + graceMs
  return agent ? relay.agentRender(deviceId, params, timeoutMs) : relay.rpc(deviceId, 'render', params, timeoutMs)
}
