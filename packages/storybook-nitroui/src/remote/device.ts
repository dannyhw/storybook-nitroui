/**
 * Device side of the remote channel. The device keeps a small control socket to the relay in the
 * `storybook dev` process. Channel events cross it only while a remote (the web manager through the
 * proxy iframe) is attached; until then the transport's `send` returns before serialising anything.
 *
 * Agents and the test runner use RPCs on the same socket (`render`, `state`, `actions`) that
 * serialise only their own results.
 */
import { WebSocket } from 'nitro-networking'
import { Platform } from 'nitro-ui-core'
import { DevBundles } from 'nitro-ui-dev'
import type { Channel, ChannelEvent, ChannelTransport } from 'storybook/internal/channels'
import {
  CURRENT_STORY_WAS_SET,
  FORCE_REMOUNT,
  GLOBALS_UPDATED,
  RESET_STORY_ARGS,
  SELECT_STORY,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  STORY_ERRORED,
  STORY_MISSING,
  STORY_PREPARED,
  STORY_RENDERED,
  STORY_SPECIFIED,
  STORY_THREW_EXCEPTION,
  STORY_UNCHANGED,
  UPDATE_GLOBALS,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events'
import type { GlobalTypes } from 'storybook/internal/types'
import { isJSON, parse, stringify } from 'telejson'
import type { StorybookRuntime } from '../device/runtime'
import { PLAY_FUNCTION_SKIPPED } from '../device/PreviewNitro'
import { symbolicateStack } from '../device/symbolicate'
import { canvasInsets } from '../device/ui/preview/canvasInsets'
import { remotePresentation, remoteShowUi } from '../device/ui/preview/remotePresentation'
import { installId } from './installId'
import { checkArgs, checkGlobals, describeArgTypes, describeGlobals, ignoredGlobals } from './validate'
import {
  CHANNEL_KEY,
  RELAY_PATH,
  STORY_RENDERED_NATIVELY,
  isControlFrame,
  type ActionRecord,
  type DeviceInfo,
  type DeviceState,
  type DeviceToRelay,
  type Frame,
  type RelayToDevice,
  type RenderParams,
  type RenderResult,
} from './protocol'

export type RemoteConfig = { port: number; token: string }

// `storybook/actions` EVENT_ID; imported by value it would pull the actions entry into the bundle.
const ACTION_EVENT = 'storybook/actions/action-event'
const MAX_ACTIONS = 200
const stringifyOptions = { maxDepth: 25 }

type Handler = (event: ChannelEvent) => void
type Selection = ChannelEvent & { args: [{ storyId: string; viewMode?: string }] }
type NativeView = { readonly parent?: NativeView; getFrame(): Frame; getFrameInWindow(): Frame }

/** Internals of `PreviewWithSelection` the remote reads; they are protected in core's types. */
type PreviewInternals = {
  storyStoreValue?: {
    userGlobals: { get(): Record<string, unknown>; allowedGlobalNames: Set<string>; initialGlobals: Record<string, unknown> }
    projectAnnotations: { globalTypes?: Record<string, unknown> }
    args: { argsByStoryId: Record<string, unknown>; get(storyId: string): Record<string, unknown> }
    getStoryContext(story: unknown): Record<string, any>
  }
  currentRender?: { id?: string; story?: { id: string } }
  currentSelection?: { storyId: string }
  selectionStore: { selection?: { storyId: string } }
}

/**
 * A channel transport that sends nothing unless a remote is attached. It never re-sends events it
 * delivered: remote events reach local listeners through `channel.receive`.
 */
class RemoteTransport implements ChannelTransport {
  attached = false
  private handler: Handler | undefined

  constructor(private readonly write: (frame: string) => void) {}

  setHandler(handler: Handler) {
    this.handler = handler
  }

  send(event: ChannelEvent) {
    if (!this.attached) return
    this.write(stringify({ key: CHANNEL_KEY, event, refId: null }, stringifyOptions))
  }

  /** Sends to the remote only, for state a newly attached manager needs. */
  sendRemoteOnly(type: string, ...args: unknown[]) {
    if (!this.attached) return
    this.write(stringify({ key: CHANNEL_KEY, event: { type, args, from: 'nitroui-remote' }, refId: null }, stringifyOptions))
  }

  receive(event: ChannelEvent) {
    this.handler?.(event)
  }
}

function serializeError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) return { message: error.message, stack: error.stack }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const { message, stack } = error as { message: unknown; stack?: unknown }
    return { message: String(message), stack: typeof stack === 'string' ? stack : undefined }
  }
  return { message: String(error) }
}

function nextFrame() {
  return new Promise<void>((resolve) => {
    const raf = globalThis.requestAnimationFrame
    if (typeof raf === 'function') raf(() => resolve())
    else setTimeout(resolve, 16)
  })
}

/** Errors thrown by timers and unhandled rejections, recorded while a strict render runs. */
const uncaught: unknown[] = []
let captureDepth = 0
let rejectionTracker = false

/**
 * Records errors thrown by timer and animation frame callbacks, and unhandled rejections, until the
 * returned function is called, so a render RPC can report them. The wrappers are installed only for
 * that window and rethrow, so NitroUI's own error handling (the dev error UI, the native log) still
 * sees every error, during the window and after it.
 */
function captureUncaughtErrors(): () => void {
  captureDepth++
  if (captureDepth === 1) installTimerGuards()
  if (!rejectionTracker) {
    rejectionTracker = true
    // Hermes has no way to remove a tracker, so it stays installed and records only during a window.
    // NitroUI installs none of its own, so nothing else is replaced.
    const hermes = (globalThis as { HermesInternal?: Record<string, unknown> }).HermesInternal
    const enable = hermes?.enablePromiseRejectionTracker
    if (typeof enable === 'function') {
      enable.call(hermes, {
        allRejections: true,
        onUnhandled: (_id: number, rejection: unknown) => {
          if (captureDepth > 0) uncaught.push(rejection)
        },
      })
    }
  }
  let released = false
  return () => {
    if (released) return
    released = true
    captureDepth--
    if (captureDepth === 0) restoreTimerGuards?.()
  }
}

let restoreTimerGuards: (() => void) | undefined

function installTimerGuards() {
  const guard = <A extends unknown[]>(callback: (...args: A) => void) => (...args: A) => {
    try {
      callback(...args)
    } catch (error) {
      if (captureDepth > 0) uncaught.push(error)
      throw error
    }
  }
  const original = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, requestAnimationFrame: globalThis.requestAnimationFrame }
  const wrapped = {
    // TODO: NitroUI's setTimeout/setInterval take only (callback, ms) and drop extra arguments. The guards
    // bind them, so they reach the callback while a render is captured; outside a capture they are still dropped.
    setTimeout: ((callback: (...args: unknown[]) => void, ms?: number, ...rest: unknown[]) => original.setTimeout(guard(() => callback(...rest)), ms)) as typeof setTimeout,
    setInterval: ((callback: (...args: unknown[]) => void, ms?: number, ...rest: unknown[]) => original.setInterval(guard(() => callback(...rest)), ms)) as typeof setInterval,
    requestAnimationFrame: typeof original.requestAnimationFrame === 'function'
      ? ((callback: Parameters<typeof requestAnimationFrame>[0]) => original.requestAnimationFrame(guard(callback))) as typeof requestAnimationFrame
      : original.requestAnimationFrame,
  }
  Object.assign(globalThis, wrapped)
  restoreTimerGuards = () => {
    restoreTimerGuards = undefined
    // Leave a global alone if something else replaced it in the meantime.
    for (const name of ['setTimeout', 'setInterval', 'requestAnimationFrame'] as const) {
      if (globalThis[name] === wrapped[name]) (globalThis as Record<string, unknown>)[name] = original[name]
    }
  }
}

export class DeviceRemote {
  private socket: WebSocket | undefined
  private readonly transport: RemoteTransport
  private retryDelay = 1000
  private actions: ActionRecord[] = []
  private actionSeq = 0
  private lastRender: RenderResult | undefined
  /** The last story the remote selected, so a native selection can be told apart and mirrored. */
  private remoteSelection: string | undefined
  private renderStarted = performance.now()
  private renderErrors: { message: string; stack?: string }[] = []
  private settling: Promise<RenderResult> | undefined
  private stopped = false
  private readonly info: Omit<DeviceInfo, 'id'>

  constructor(private readonly runtime: StorybookRuntime, private readonly config: RemoteConfig) {
    this.transport = new RemoteTransport((frame) => this.write(frame))
    // Channel keeps its transports private; adding one after construction keeps runtime.ts unchanged.
    ;(runtime.channel as unknown as { transports: ChannelTransport[] }).transports.push(this.transport)
    this.transport.setHandler((event) => runtime.channel.receive(event))
    this.info = deviceInfo()
    this.listen(runtime.channel)
    this.connect()
  }

  stop() {
    this.stopped = true
    this.socket?.close()
  }

  private listen(channel: Channel) {
    // Actions are kept by reference; an agent's `actions` RPC serialises them on request.
    channel.on(ACTION_EVENT, (action: { data?: { name?: string; args?: unknown[] }; id?: string }) => {
      this.actions.push({
        seq: ++this.actionSeq,
        time: Date.now(),
        storyId: this.currentStoryId(),
        name: action.data?.name ?? 'action',
        args: action.data?.args ?? [],
      })
      if (this.actions.length > MAX_ACTIONS) this.actions.splice(0, this.actions.length - MAX_ACTIONS)
    })
    const started = () => {
      this.renderStarted = performance.now()
      this.renderErrors = []
    }
    channel.on(SET_CURRENT_STORY, started)
    channel.on(UPDATE_STORY_ARGS, started)
    channel.on(RESET_STORY_ARGS, started)
    channel.on(UPDATE_GLOBALS, started)
    channel.on(STORY_THREW_EXCEPTION, (error: unknown) => this.renderErrors.push(serializeError(error)))
    channel.on(STORY_ERRORED, ({ title, description }: { title: string; description: string }) => {
      this.renderErrors.push({ message: title, stack: description })
    })
    channel.on(STORY_RENDERED, (storyId: string) => {
      void this.settle(storyId, 'rendered')
    })
    channel.on(STORY_ERRORED, () => {
      const storyId = this.currentStoryId()
      if (storyId !== undefined) void this.settle(storyId, 'errored')
    })
    channel.on(STORY_THREW_EXCEPTION, () => {
      const storyId = this.currentStoryId()
      if (storyId !== undefined) void this.settle(storyId, 'errored')
    })
    // Without an id it only means nothing is selected yet (no story has been opened).
    channel.on(STORY_MISSING, (storyId?: string) => {
      if (storyId !== undefined) void this.settle(storyId, 'missing')
    })
    // The web manager follows a story picked in the native UI.
    channel.on(CURRENT_STORY_WAS_SET, ({ storyId }: { storyId: string }) => {
      if (storyId !== this.remoteSelection) this.transport.sendRemoteOnly(SELECT_STORY, { storyId, viewMode: 'story' })
      this.remoteSelection = undefined
    })
  }

  private pendingSettle: { storyId: string; status: RenderResult['status']; promise: Promise<RenderResult> } | undefined
  /** Counts settles, so one that waited on `/symbolicate` past a newer one does not report over it. */
  private settles = 0

  /**
   * Waits one native layout pass after the commit, then reports where the canvas is. Events of the
   * same render (STORY_RENDERED after STORY_THREW_EXCEPTION, say) share one result.
   */
  private settle(storyId: string, status: RenderResult['status']): Promise<RenderResult> {
    const pending = this.pendingSettle
    if (pending !== undefined && pending.storyId === storyId) {
      if (status !== 'rendered') pending.status = status
      return pending.promise
    }
    const entry = { storyId, status, promise: undefined as unknown as Promise<RenderResult> }
    entry.promise = this.settleAfterLayout(entry)
    this.pendingSettle = entry
    return entry.promise
  }

  private async settleAfterLayout(entry: { storyId: string; status: RenderResult['status'] }) {
    await nextFrame()
    await nextFrame()
    if (this.pendingSettle?.storyId === entry.storyId) this.pendingSettle = undefined
    const settle = ++this.settles
    const { storyId, status } = entry
    // Measured now: the duration and frame are the render's, not the `/symbolicate` round trip's.
    const durationMs = Math.round(performance.now() - this.renderStarted)
    const { frame, visible, window: windowSize } = this.canvasFrame()
    const all = [...this.renderErrors, ...uncaught.splice(0).map((error) => {
      const serialized = serializeError(error)
      return { message: `Uncaught error: ${serialized.message}`, stack: serialized.stack }
    })]
    // A render error arrives as both STORY_THREW_EXCEPTION and STORY_ERRORED; report it once.
    const unique = all.filter((error, index) => all.findIndex((other) => other.message === error.message) === index)
    // The API, MCP and the test runner get source locations, not hashed bundle URLs.
    const errors = await Promise.all(unique.map(async (error) => {
      if (error.stack === undefined) return error
      const frames = await symbolicateStack(error.stack)
      if (frames === undefined) return error
      const header = error.stack.split('\n').filter((line, index, lines) => index < lines.findIndex((other) => /^\s*at /.test(other)))
      return { ...error, stack: [...header, frames].join('\n') }
    }))
    const warnings = this.runtime.preview.hasSkippedPlayFunction(storyId) ? [PLAY_FUNCTION_SKIPPED] : []
    const result: RenderResult = {
      storyId,
      status: status === 'rendered' && errors.length > 0 ? 'errored' : status,
      errors,
      ...(warnings.length > 0 ? { warnings } : {}),
      durationMs,
      frame,
      window: windowSize,
      canvasVisible: visible,
    }
    // A newer story settled while this one waited: its waiters still get it, but it is not the
    // device's last render, and the relay and proxy keep showing the newer one.
    if (settle !== this.settles) {
      this.runtime.channel.emit(STORY_RENDERED_NATIVELY, result)
      return result
    }
    this.lastRender = result
    this.runtime.channel.emit(STORY_RENDERED_NATIVELY, result)
    this.send({ nitroui: 'rendered', result })
    return result
  }

  private canvasFrame(): { frame?: Frame; visible: boolean; window?: { width: number; height: number } } {
    // CanvasRoot keeps the native view it renders into; it is private to the renderer.
    const view = (this.runtime.view.root as unknown as { attachedTo?: NativeView }).attachedTo
    if (view === undefined) return { visible: false }
    try {
      const full = view.getFrameInWindow()
      // The canvas view fills the screen under the chrome; the story sits inside the chrome's insets.
      const insets = canvasInsets.get()
      const frame = {
        x: full.x + insets.left,
        y: full.y + insets.top,
        width: Math.max(0, full.width - insets.left - insets.right),
        height: Math.max(0, full.height - insets.top - insets.bottom),
      }
      // The topmost ancestor is the window's root view, the size of the screen in points.
      let root: NativeView = view
      while (root.parent !== undefined) root = root.parent
      const { width, height } = root.getFrame()
      const visible = frame.width > 0 && frame.height > 0 && frame.x < width && frame.y < height && frame.x + frame.width > 0 && frame.y + frame.height > 0
      return { frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height }, visible, window: { width, height } }
    } catch {
      return { visible: false }
    }
  }

  private preview() {
    return this.runtime.preview as unknown as PreviewInternals
  }

  /**
   * The selected story, as core's selection store holds it. Core moves `currentSelection` only once a
   * story is found, so after a missing story it still names the previous one; reading it, selecting
   * that story again would look like a no-op while the canvas shows the missing-story error.
   */
  private currentStoryId() {
    const preview = this.preview()
    return preview.selectionStore.selection?.storyId ?? preview.currentSelection?.storyId ?? this.runtime.manager.get().storyId
  }

  // ---- socket ----

  private url() {
    const serverURL = DevBundles.getServerURL()
    const match = /^(https?):\/\/([^/:]+|\[[^\]]+\])(?::\d+)?/.exec(serverURL)
    const host = match?.[2] ?? 'localhost'
    const scheme = match?.[1] === 'https' ? 'wss' : 'ws'
    return `${scheme}://${host}:${this.config.port}${RELAY_PATH}?role=device&token=${this.config.token}`
  }

  private connect() {
    if (this.stopped) return
    let socket: WebSocket
    try {
      socket = new WebSocket(this.url())
    } catch {
      return this.retry()
    }
    this.socket = socket
    let closed = false
    socket.addOnOpenedListener(() => {
      this.retryDelay = 1000
      this.send({ nitroui: 'hello', device: this.info, token: this.config.token })
    })
    socket.addOnMessageReceivedListener((data) => {
      if (typeof data === 'string') this.receive(data)
    })
    const onClosed = () => {
      if (closed) return
      closed = true
      this.transport.attached = false
      remotePresentation.set(false)
      remoteShowUi.set(false)
      if (this.socket === socket) this.socket = undefined
      this.retry()
    }
    socket.addOnClosedListener(onClosed)
    // Without a dev server (static Storybook) this fails quietly and retries slowly.
    socket.addOnErrorListener(() => {})
  }

  private retry() {
    if (this.stopped) return
    const delay = this.retryDelay
    this.retryDelay = Math.min(this.retryDelay * 2, 10_000)
    setTimeout(() => this.connect(), delay)
  }

  private write(frame: string) {
    this.socket?.send(frame).catch(() => {})
  }

  private send(message: DeviceToRelay) {
    this.write(JSON.stringify(message))
  }

  private receive(data: string) {
    if (!isControlFrame(data)) {
      if (!isJSON(data)) return
      const { key, event } = parse(data) as { key?: string; event?: ChannelEvent }
      if (key !== CHANNEL_KEY || event === undefined) return
      if (event.type === SET_CURRENT_STORY) {
        const selection = this.resolveSelection(event)
        if (selection === undefined) return
        this.remoteSelection = selection.args[0].storyId
        this.transport.receive(selection)
        return
      }
      this.transport.receive(event)
      return
    }
    const message = JSON.parse(data) as RelayToDevice
    switch (message.nitroui) {
      case 'attach':
        this.transport.attached = true
        break
      case 'detach':
        this.transport.attached = false
        break
      case 'snapshot':
        this.sendSnapshot()
        break
      case 'presentation':
        remotePresentation.set(message.presented)
        remoteShowUi.set(message.showUi === true)
        break
      case 'rpc':
        this.rpc(message.method, message.params).then(
          (result) => this.send({ nitroui: 'rpc-result', id: message.id, result }),
          (error: unknown) => this.send({ nitroui: 'rpc-result', id: message.id, error: serializeError(error).message }),
        )
        break
      default:
        break
    }
  }

  /**
   * The web manager loads its preview as `iframe.html?id=*` before it has a story, and the proxy
   * forwards that specifier. Web's preview resolves `*` to the first story in its URL store; here it
   * keeps the device's current story, or picks the first one, and tells the manager which story it
   * meant with STORY_SPECIFIED, as web's `selectSpecifiedStory` does. Keeping the current story
   * sends nothing to the preview, so it does not render again.
   */
  private resolveSelection(event: ChannelEvent): Selection | undefined {
    const selection = event.args[0] as { storyId?: string; viewMode?: string } | undefined
    const requested = selection?.storyId
    if (requested !== '*') return requested === undefined ? undefined : (event as Selection)
    const current = this.currentStoryId()
    const entries = Object.values(this.runtime.manager.get().index.entries)
    const storyId = current ?? entries.find((entry) => entry.type === 'story')?.id
    if (storyId === undefined) return undefined
    this.transport.sendRemoteOnly(STORY_SPECIFIED, { storyId, viewMode: 'story' })
    if (storyId === current) return undefined
    return { ...event, args: [{ ...selection, storyId, viewMode: 'story' }] }
  }

  /** What a web manager that just loaded needs: globals, then the current story as if just rendered. */
  private sendSnapshot() {
    const store = this.preview().storyStoreValue
    if (store === undefined) return
    this.transport.sendRemoteOnly(SET_GLOBALS, {
      globals: store.userGlobals.get() ?? {},
      globalTypes: store.projectAnnotations.globalTypes ?? {},
    })
    const render = this.preview().currentRender
    const story = render?.story
    if (story === undefined) return
    const { parameters, initialArgs, argTypes, unmappedArgs, initialGlobals, userGlobals, storyGlobals, globals } = store.getStoryContext(story)
    this.transport.sendRemoteOnly(STORY_PREPARED, { id: story.id, parameters, initialArgs, argTypes, args: unmappedArgs })
    this.transport.sendRemoteOnly(GLOBALS_UPDATED, { userGlobals, storyGlobals, globals, initialGlobals })
    this.transport.sendRemoteOnly(CURRENT_STORY_WAS_SET, { storyId: story.id, viewMode: 'story' })
    // The manager keeps its own selection when it has one and sends SET_CURRENT_STORY back.
    this.transport.sendRemoteOnly(STORY_SPECIFIED, { storyId: story.id, viewMode: 'story' })
    if (this.lastRender?.storyId === story.id && this.lastRender.status === 'rendered') {
      this.transport.sendRemoteOnly(STORY_RENDERED, story.id)
    }
  }

  // ---- RPC ----

  private async rpc(method: string, params: unknown): Promise<unknown> {
    if (method === 'state') return this.state()
    if (method === 'render') return this.render(params as RenderParams)
    if (method === 'actions') {
      const { since = 0, clear = false } = (params ?? {}) as { since?: number; clear?: boolean }
      const actions = this.actions.filter((action) => action.seq > since)
      if (clear) this.actions = []
      // Args may hold events or views; serialise them once, bounded, for the agent.
      return { actions: parse(stringify(actions, { maxDepth: 6 })), last: this.actionSeq }
    }
    throw new Error(`Unknown method ${method}`)
  }

  private state(): DeviceState {
    const storyId = this.currentStoryId()
    const store = this.preview().storyStoreValue
    const { frame } = this.canvasFrame()
    const story = storyId === undefined ? undefined : this.runtime.manager.get().stories[storyId]
    const ignored = ignoredGlobals(store?.userGlobals.get() ?? {}, story?.parameters)
    return {
      storyId,
      args: storyId === undefined ? undefined : this.safeArgs(storyId),
      globals: (store?.userGlobals.get() ?? {}) as Record<string, unknown>,
      canvasStatus: this.runtime.view.status.get().type,
      lastRender: this.lastRender,
      frame,
      ...(story === undefined ? {} : { argTypes: describeArgTypes(story.argTypes) }),
      globalTypes: store === undefined ? undefined : describeGlobals(store.userGlobals.allowedGlobalNames, (store.projectAnnotations.globalTypes ?? {}) as GlobalTypes, story?.parameters),
      ...(ignored.length > 0 ? { warnings: ignored } : {}),
    }
  }

  private safeArgs(storyId: string) {
    try {
      return parse(stringify(this.preview().storyStoreValue?.args.get(storyId) ?? {}, { maxDepth: 6 })) as Record<string, unknown>
    } catch {
      return undefined
    }
  }

  /**
   * Selects a story and applies args and globals, then resolves once it has rendered natively (or
   * failed). Renders for one device run one at a time.
   */
  private async render(params: RenderParams): Promise<RenderResult> {
    const previous = this.settling ?? Promise.resolve(undefined)
    const run = previous.catch(() => undefined).then(() => this.renderNow(params))
    this.settling = run
    return run
  }

  private async renderNow(params: RenderParams): Promise<RenderResult> {
    uncaught.splice(0)
    const release = captureUncaughtErrors()
    try {
      return await this.renderSteps(params)
    } finally {
      release()
    }
  }

  private async renderSteps(params: RenderParams): Promise<RenderResult> {
    const { manager } = this.runtime
    const timeoutMs = params.timeoutMs ?? 15_000
    const current = this.currentStoryId()
    const storyId = params.storyId ?? current
    if (storyId === undefined) throw new Error('No story is selected. Pass a storyId.')
    // The selected story left the index (HMR): args and globals would wait for a render that never comes.
    if (storyId === current && params.storyId === undefined && this.runtime.manager.get().index.entries[storyId]?.type !== 'story') {
      return { storyId, status: 'missing', errors: [{ message: `The selected story "${storyId}" is no longer in the story index. Pass a storyId.` }], durationMs: 0, canvasVisible: this.canvasFrame().visible }
    }
    const started = performance.now()
    const store = this.preview().storyStoreValue
    let result: RenderResult | undefined

    // Args are reset before the story is selected or remounted, so that render is the one reported:
    // reported after it, a re-render with the reset args would hide the mount's errors (an error thrown
    // after mount fails a test only when another story was open before).
    if (params.resetArgs === true) {
      // Core keeps a story's edited args while other stories are shown; resetting them renders nothing.
      if (storyId !== current && store?.args.argsByStoryId?.[storyId] !== undefined) manager.resetArgs(storyId)
      else if (storyId === current) result = await this.renderStep(storyId, timeoutMs, () => manager.resetArgs(storyId))
    }
    if (storyId !== current) {
      result = await this.renderStep(storyId, timeoutMs, () => manager.selectStory(storyId))
    } else if (params.remount === true && result?.status !== 'timeout') {
      // As the web toolbar's "Remount": a fresh mount of the same story.
      result = await this.renderStep(storyId, timeoutMs, () => this.runtime.channel.emit(FORCE_REMOUNT, { storyId }))
    }
    // Args and globals can only be applied once the story is prepared, as in the web preview. Values
    // that don't fit (see validate.ts) are left out, and the caller hears why; the rest is applied.
    const rejected: string[] = []
    if (result?.status !== 'missing' && result?.status !== 'timeout' && params.args !== undefined) {
      const story = manager.get().stories[storyId]
      const { accepted, rejected: ignored } = story === undefined ? { accepted: params.args, rejected: [] }
        : checkArgs(params.args, { known: story.argTypes, docgen: manager.docgenArgTypesOf(storyId), initialArgs: story.initialArgs ?? {} }, storyId)
      rejected.push(...ignored)
      if (Object.keys(accepted).length > 0) result = await this.renderStep(storyId, timeoutMs, () => manager.updateArgs(storyId, accepted))
    }
    if (result?.status !== 'missing' && result?.status !== 'timeout' && params.globals !== undefined) {
      const globalTypes = (store?.projectAnnotations.globalTypes ?? {}) as GlobalTypes
      const { accepted, rejected: ignored } = store === undefined ? { accepted: params.globals, rejected: [] } : checkGlobals(params.globals, store.userGlobals.allowedGlobalNames, store.userGlobals.initialGlobals ?? {}, globalTypes, manager.get().stories[storyId]?.parameters)
      rejected.push(...ignored)
      if (Object.keys(accepted).length > 0) result = await this.renderStep(storyId, timeoutMs, () => manager.updateGlobals(accepted))
    }
    // Nothing to change: report the story as it is now.
    result ??= await this.settle(storyId, this.lastRender?.storyId === storyId ? this.lastRender.status : 'rendered')
    return { ...result, durationMs: Math.round(performance.now() - started), ...(rejected.length > 0 ? { rejected } : {}) }
  }

  /** Runs `trigger` and resolves with the next native render of `storyId` (or its failure). */
  private renderStep(storyId: string, timeoutMs: number, trigger: () => void): Promise<RenderResult> {
    const { channel } = this.runtime
    return new Promise<RenderResult>((resolve) => {
      const finish = (result: RenderResult) => {
        clearTimeout(timer)
        channel.off(STORY_RENDERED_NATIVELY, done)
        channel.off(STORY_UNCHANGED, unchanged)
        resolve(result)
      }
      const timer = setTimeout(() => {
        finish({
          storyId,
          status: 'timeout',
          errors: [{
            message: this.canvasFrame().frame === undefined
              ? `The story did not render within ${timeoutMs} ms: the story canvas is not on screen (the native UI shows another screen)`
              : `The story did not render within ${timeoutMs} ms`,
          }, ...this.renderErrors],
          durationMs: timeoutMs,
          canvasVisible: this.canvasFrame().visible,
        })
      }, timeoutMs)
      const done = (rendered: RenderResult) => {
        if (rendered.storyId === storyId || rendered.status === 'missing') finish(rendered)
      }
      // Selecting the story that is already shown renders nothing; report it as it is.
      const unchanged = (id: string) => {
        if (id === storyId) void this.settle(storyId, this.lastRender?.storyId === storyId ? this.lastRender.status : 'rendered')
      }
      channel.on(STORY_RENDERED_NATIVELY, done)
      channel.on(STORY_UNCHANGED, unchanged)
      trigger()
    })
  }
}

function deviceInfo(): Omit<DeviceInfo, 'id'> {
  const serverURL = DevBundles.getServerURL()
  const platform = Platform.OS === 'android' ? 'android' : 'ios'
  // `-NitroUIDevServerURL http://host:port/device/<label>` names a device (the test runner passes
  // the simulator UDID or adb serial); the dev server ignores the prefix. An unnamed device uses an id
  // kept for this app install, so two unnamed simulators do not share a key.
  const named = /\/device\/([^/?#]+)/.exec(serverURL)?.[1]
  const label = named === undefined ? `${platform}-${installId()}` : decodeURIComponent(named)
  return { key: `${platform}:${label}`, platform, label, serverURL }
}

let remote: DeviceRemote | undefined

/** Connects the runtime to the relay of the `storybook dev` that served this bundle. Idempotent. */
export function startRemote(runtime: StorybookRuntime, config: RemoteConfig | undefined) {
  if (config === undefined || remote !== undefined) return remote
  remote = new DeviceRemote(runtime, config)
  return remote
}
