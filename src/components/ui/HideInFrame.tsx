import { useContext, type ReactNode } from 'react'
import { InHeaderFrame } from './header-context'

/** Hides its children inside the blue page header frame, which already draws the back arrow. */
export function HideInFrame({ children }: { children: ReactNode }) {
  return useContext(InHeaderFrame) ? null : <>{children}</>
}
