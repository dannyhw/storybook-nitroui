// Globals Storybook's preview code reads that NitroUI's Hermes runtime does not define.
// Imported first by the device entry.
import { Logger } from 'nitro-ui-core'
import { isStoryErrorLog } from '../renderer/storyErrors'

const g = globalThis as Record<string, any>

// NitroUI sets `process.env` to a string; Storybook code does `'X' in process.env`, which throws.
if (typeof g.process !== 'object' || g.process === null) g.process = {}
if (typeof g.process.env !== 'object' || g.process.env === null) {
  g.process.env = { NODE_ENV: __DEV__ ? 'development' : 'production' }
}

if (typeof g.structuredClone !== 'function') {
  // Storybook clones plain data (args, globals); functions and class instances pass by reference.
  g.structuredClone = function structuredClone<T>(value: T): T {
    return clone(value, new Map()) as T
  }
}

function clone(value: unknown, seen: Map<unknown, unknown>): unknown {
  if (typeof value !== 'object' || value === null) return value
  if (seen.has(value)) return seen.get(value)
  if (value instanceof Date) return new Date(value.getTime())
  if (Array.isArray(value)) {
    const copy: unknown[] = []
    seen.set(value, copy)
    for (const item of value) copy.push(clone(item, seen))
    return copy
  }
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return value
  const copy: Record<string, unknown> = {}
  seen.set(value, copy)
  for (const [key, item] of Object.entries(value)) copy[key] = clone(item, seen)
  return copy
}

// Core's service registry ids come from nanoid, which needs crypto.getRandomValues. These ids are
// not security sensitive, so Math.random is enough for a dev tool.
if (typeof g.crypto !== 'object' || g.crypto === null) g.crypto = {}
if (typeof g.crypto.getRandomValues !== 'function') {
  g.crypto.getRandomValues = <T extends ArrayBufferView>(array: T): T => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
    return array
  }
}
if (typeof g.crypto.randomUUID !== 'function') {
  g.crypto.randomUUID = () => {
    const bytes = g.crypto.getRandomValues(new Uint8Array(16)) as Uint8Array
    bytes[6] = (bytes[6]! & 0x0f) | 0x40
    bytes[8] = (bytes[8]! & 0x3f) | 0x80
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
}

// TODO: NitroUI's console formatter (nitro-ui-runtime formatConsoleArguments) JSON-stringifies whole
// objects with no depth or size limit. Storybook and React log contexts that reference large object
// graphs, which runs Hermes out of memory and aborts the app. Pre-format objects here, bounded.
const boundedConsole = Symbol.for('storybook-nitroui.boundedConsole')
if (g.console !== undefined && g.console[boundedConsole] !== true) {
  for (const level of ['log', 'info', 'debug', 'warn', 'error'] as const) {
    const original = g.console[level]
    if (typeof original !== 'function') continue
    g.console[level] = (...args: unknown[]) => {
      const bounded = args.map((arg) => (typeof arg === 'object' && arg !== null && !(arg instanceof Error) ? preview(arg, 3) : arg))
      // TODO: NitroUI's dev client reports every console.error, with no way to skip or remove one report.
      // A story's render error shows in the canvas, so it goes to the native log only, through Logger.error.
      if (level === 'error' && isStoryErrorLog(args)) return Logger.error(bounded.map(format).join(' '))
      return original.apply(g.console, bounded)
    }
  }
  g.console[boundedConsole] = true
}

function format(value: unknown) {
  return value instanceof Error ? (value.stack ?? String(value)) : String(value)
}

function preview(value: unknown, depth: number, budget = { left: 2000 }): string {
  if (budget.left <= 0) return '…'
  let text: string
  if (value === null || typeof value !== 'object') {
    text = typeof value === 'string' ? JSON.stringify(value) : typeof value === 'function' ? '[Function]' : String(value)
  } else if (depth <= 0) {
    text = Array.isArray(value) ? `[Array(${value.length})]` : '{…}'
  } else if (Array.isArray(value)) {
    text = `[${value.slice(0, 20).map((item) => preview(item, depth - 1, budget)).join(', ')}${value.length > 20 ? ', …' : ''}]`
  } else {
    const entries = Object.keys(value).slice(0, 30).map((key) => `${key}: ${preview((value as Record<string, unknown>)[key], depth - 1, budget)}`)
    text = `{ ${entries.join(', ')} }`
  }
  budget.left -= text.length
  return text
}

// `storybook/internal/csf` imports `storybook/test` at load time, whose chai plugin creates an
// EventTarget. Hermes in NitroUI has none, so install a minimal one.
if (typeof g.Event !== 'function') {
  g.Event = class Event {
    readonly type: string
    defaultPrevented = false
    constructor(type: string) {
      this.type = type
    }
    preventDefault() {
      this.defaultPrevented = true
    }
    stopPropagation() {}
  }
}
if (typeof g.CustomEvent !== 'function') {
  g.CustomEvent = class CustomEvent extends g.Event {
    readonly detail: unknown
    constructor(type: string, init?: { detail?: unknown }) {
      super(type)
      this.detail = init?.detail
    }
  }
}
if (typeof g.EventTarget !== 'function') {
  g.EventTarget = class EventTarget {
    private listeners = new Map<string, Set<(event: unknown) => void>>()
    addEventListener(type: string, listener: (event: unknown) => void) {
      const set = this.listeners.get(type) ?? new Set()
      set.add(listener)
      this.listeners.set(type, set)
    }
    removeEventListener(type: string, listener: (event: unknown) => void) {
      this.listeners.get(type)?.delete(listener)
    }
    dispatchEvent(event: { type: string; defaultPrevented?: boolean }) {
      for (const listener of this.listeners.get(event.type) ?? []) listener(event)
      return event.defaultPrevented !== true
    }
  }
}

export {}
