import { useCallback, useEffect, useRef } from 'react'

/**
 * Commits the latest value after `delay` ms without further changes, like web Storybook's debounced
 * color control. Pending values flush when the control unmounts (story switch, sheet closing).
 */
export function useDebouncedCommit<T>(commit: (value: T) => void, delay: number) {
  const latest = useRef(commit)
  latest.current = commit
  const pending = useRef<{ value: T } | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const flush = useCallback(() => {
    if (timer.current !== undefined) clearTimeout(timer.current)
    timer.current = undefined
    const next = pending.current
    pending.current = undefined
    if (next !== undefined) latest.current(next.value)
  }, [])
  useEffect(() => flush, [flush])
  return useCallback((value: T) => {
    pending.current = { value }
    if (timer.current !== undefined) clearTimeout(timer.current)
    timer.current = setTimeout(flush, delay)
  }, [delay, flush])
}
