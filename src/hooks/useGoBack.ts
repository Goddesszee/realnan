import { useCallback } from 'react'
import { useAppStore } from '../store/appStore'
import { runBackOverride } from '../lib/back-override'

const LEGAL = ['terms', 'privacy']
let aboutOrigin: string | null = null

/** About remembers the page it was opened from, so Back from Terms or Privacy to About, then Back again, leaves About instead of looping. */
export function rememberAboutOrigin(prev: string | null) {
  if (prev && !LEGAL.includes(prev) && prev !== 'about') aboutOrigin = prev
}

/** Returns a function that goes back to the page the user came from (or Home). */
export function useGoBack(current: string) {
  const setActiveView = useAppStore(s => s.setActiveView)
  return useCallback(() => {
    if (runBackOverride()) return
    if (LEGAL.includes(current)) { setActiveView('about'); return }
    let prev = useAppStore.getState().previousView
    if (current === 'about' && prev && LEGAL.includes(prev)) prev = aboutOrigin
    setActiveView(prev && prev !== current && prev !== 'login' && prev !== 'landing' ? prev : 'home')
  }, [current, setActiveView])
}
