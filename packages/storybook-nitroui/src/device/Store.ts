import { useSyncExternalStore } from 'react'

/** A minimal external store; components subscribe with `useStore(store, selector)`. */
export class Store<T> {
  private listeners = new Set<() => void>()

  constructor(private state: T) {}

  get = () => this.state

  set(next: T | ((previous: T) => T)) {
    const value = typeof next === 'function' ? (next as (previous: T) => T)(this.state) : next
    if (Object.is(value, this.state)) return
    this.state = value
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}

/** Re-renders only when the selected slice changes (by `Object.is`). */
export function useStore<T, S>(store: Store<T>, selector: (state: T) => S): S {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()))
}
