import { useCallback, useLayoutEffect, useReducer, useRef } from 'react'

/**
 * How long a user change may wait for its owner to answer before the control returns to `value`.
 * Owners such as Storybook's args answer asynchronously, after the story re-renders.
 */
export const NATIVE_CONTROL_GRACE_MS = 1000

/** A user change whose owner has not answered yet. */
type Pending<Value> = {
  /** What the native view showed after the latest user change. */
  native: Value
  /** The value given to the host view when the change began; kept so the host is not written mid-gesture. */
  held: Value
  timer: ReturnType<typeof setTimeout>
}

/**
 * Keeps a native control in sync with a controlled React value.
 *
 * The native view changes itself when the user interacts with it and then reports the change.
 * The control keeps showing the user's value (optimistically) until the owner's `value` catches
 * up with it, so owners that answer after a round trip, such as Storybook's args, do not make the
 * control jump back first. If the owner does not accept the change within
 * {@link NATIVE_CONTROL_GRACE_MS} of the last user change, `value` is written back to the native view,
 * like a controlled React DOM input.
 *
 * `subscribe` attaches the native listener once per mounted view and must return its cleanup.
 * It receives `report`, which forwards a user change to the latest props and re-renders.
 *
 * Returns the ref for the host view and the value to give the host view's value prop.
 */
export function useNativeControl<View, Value, Change>(options: {
  value: Value
  read: (view: View) => Value
  write: (view: View, value: Value) => void
  equals?: (a: Value, b: Value) => boolean
  subscribe: (view: View, report: (change: Change) => void) => () => void
  onChange: ((change: Change) => void) | undefined
}): readonly [ref: (view: View | null) => (() => void) | undefined, shown: Value] {
  const { value, read, write, equals = Object.is } = options
  const viewRef = useRef<View | null>(null)
  const latest = useRef(options)
  const pending = useRef<Pending<Value> | undefined>(undefined)
  const [, rerender] = useReducer((count: number) => count + 1, 0)
  // While a change is in flight the host keeps the value it had, so in-between answers (a fast
  // slider drag sends many) are not written over the user's finger.
  const shown = pending.current === undefined ? value : pending.current.held
  const lastShown = useRef(shown)

  useLayoutEffect(() => {
    latest.current = options
    lastShown.current = shown
  })

  useLayoutEffect(() => {
    const view = viewRef.current
    if (view === null) {
      return
    }
    const change = pending.current
    if (change !== undefined) {
      if (!equals(value, change.native)) {
        // Not answered yet: the timer decides whether the change was rejected.
        return
      }
      clearTimeout(change.timer)
      pending.current = undefined
      // The owner caught up; let the host view's prop follow `value` again.
      rerender()
      return
    }
    if (!equals(read(view), value)) {
      write(view, value)
    }
  })

  const ref = useCallback((view: View | null) => {
    viewRef.current = view
    if (view === null) {
      return
    }
    const unsubscribe = latest.current.subscribe(view, (change) => {
      const previous = pending.current
      if (previous !== undefined) clearTimeout(previous.timer)
      pending.current = {
        native: latest.current.read(view),
        held: previous === undefined ? lastShown.current : previous.held,
        timer: setTimeout(() => {
          // The owner kept another value: return to it (the layout effect writes it).
          pending.current = undefined
          rerender()
        }, NATIVE_CONTROL_GRACE_MS),
      }
      latest.current.onChange?.(change)
      rerender()
    })
    return () => {
      unsubscribe()
      if (pending.current !== undefined) clearTimeout(pending.current.timer)
      pending.current = undefined
      viewRef.current = null
    }
  }, [])

  return [ref, shown] as const
}

export function arraysEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) {
    return false
  }
  for (let index = 0; index < a.length; index++) {
    if (!Object.is(a[index], b[index])) {
      return false
    }
  }
  return true
}
