import { useEffect } from 'react'

/** Fired by the bottom bar whenever one of its tabs is tapped. */
export const NAV_TAP_EVENT = 'nan:nav-tap'

/**
 * Full-screen sheets stop above the bottom bar so it stays reachable. Without this, tapping a tab would change the page
 * behind the sheet but leave the sheet open, so it looked like nothing else could be opened.
 */
export function useCloseOnNav(onClose: () => void) {
  useEffect(() => {
    const h = () => onClose()
    window.addEventListener(NAV_TAP_EVENT, h)
    return () => window.removeEventListener(NAV_TAP_EVENT, h)
  }, [onClose])
}
