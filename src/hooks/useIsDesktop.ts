import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 769px)'

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/** True on a desktop-width screen. Same breakpoint as the app shell, which switches to the sidebar layout there. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false)
}
