import { useCallback, useLayoutEffect, useReducer, useRef } from 'react'

/**
 * Keeps a native control in sync with a controlled React value.
 *
 * The native view changes itself when the user interacts with it and then reports the change.
 * If the owner does not accept the change (does not update `value`), the next layout effect
 * writes `value` back to the native view, like a controlled React DOM input.
 *
 * `subscribe` attaches the native listener once per mounted view and must return its cleanup.
 * It receives `report`, which forwards a user change to the latest props and re-renders.
 */
export function useNativeControl<View, Value, Change>(options: {
  value: Value
  read: (view: View) => Value
  write: (view: View, value: Value) => void
  equals?: (a: Value, b: Value) => boolean
  subscribe: (view: View, report: (change: Change) => void) => () => void
  onChange: ((change: Change) => void) | undefined
}) {
  const { value, read, write, equals = Object.is } = options
  const viewRef = useRef<View | null>(null)
  const latest = useRef(options)
  const [, rerender] = useReducer((count: number) => count + 1, 0)

  useLayoutEffect(() => {
    latest.current = options
  })

  useLayoutEffect(() => {
    const view = viewRef.current
    if (view === null) {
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
      latest.current.onChange?.(change)
      // Re-render so the effect above can restore `value` if the owner rejected the change.
      rerender()
    })
    return () => {
      unsubscribe()
      viewRef.current = null
    }
  }, [])

  return ref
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
