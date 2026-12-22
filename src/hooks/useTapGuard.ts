import { useCallback, useRef } from 'react'

/** Longer than the gap between the two taps of a double tap: after a guarded action ends, taps within it are ignored. */
export const TAP_COOLDOWN_MS = 400

/**
 * Runs a button's action once per double tap: taps are ignored while the action runs and for `TAP_COOLDOWN_MS` after
 * it ends. A ref, not state: two taps in the same frame both read the same state (tournament start, 08-dic simulation).
 */
export function useTapGuard(): (action: () => unknown) => Promise<void> {
  const busy = useRef(false)
  const readyAt = useRef(0)
  return useCallback(async (action: () => unknown) => {
    if (busy.current || performance.now() < readyAt.current) return
    busy.current = true
    try {
      await action()
    } finally {
      busy.current = false
      readyAt.current = performance.now() + TAP_COOLDOWN_MS
    }
  }, [])
}
