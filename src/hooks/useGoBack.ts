import { useCallback } from 'react'
import { useAppStore } from '../store/appStore'
import { runBackOverride } from '../lib/back-override'

const LEGAL = ['terms', 'privacy']
const NOT_BACK = ['login', 'landing']

/** Kept so About can still call it. Back now reads the page history, which already knows where About was opened from. */
export function rememberAboutOrigin(prev: string | null) {
  void prev
}

/** Returns a function that goes back to the last page the person was on (or Home when there is none), one step at a time. */
export function useGoBack(current: string) {
  return useCallback(() => {
    if (runBackOverride()) return
    const { viewHistory } = useAppStore.getState()
    let rest = [...viewHistory]
    let target: string | undefined
    if (LEGAL.includes(current)) {
      // Terms and Privacy open from About: go back to About, and leave About's own history as it was.
      const at = rest.lastIndexOf('about')
      target = 'about'
      if (at >= 0) rest = rest.slice(0, at)
    } else {
      // Skip pages that cannot be returned to, the page itself, and Terms or Privacy when leaving About.
      while (rest.length) {
        const top = rest[rest.length - 1]
        if (top === current || NOT_BACK.includes(top) || (current === 'about' && LEGAL.includes(top))) rest.pop()
        else break
      }
      target = rest.pop()
    }
    useAppStore.setState({ previousView: current, activeView: target ?? 'home', viewHistory: rest })
  }, [current])
}
