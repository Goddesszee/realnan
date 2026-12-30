import { useContext } from 'react'
import { RoundBack } from './RoundBack'
import { InHeaderFrame } from './header-context'
import { useGoBack } from '../../hooks/useGoBack'

/** The clean round back button, the same as on the Send pages; returns to wherever the user came from. */
export function BackButton({ from }: { from: string }) {
  const goBack = useGoBack(from)
  // The blue page header already has a back arrow
  if (useContext(InHeaderFrame)) return null
  return <div style={{ marginBottom: 14 }}><RoundBack onClick={goBack} /></div>
}
