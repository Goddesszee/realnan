import { useCallback, useRef } from 'react'
import { useDeskCard } from '../ui/deskCard'
import { ArrowLeft } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { AgentServicesTab } from '../pages/AgentServicesTab'
import { F } from './types'

/** Every service the agent can pay for, as its own page (not the chat). */
export function ServicesPage({ C, onClose }: { C: NanTheme; onClose: () => void }) {
  const desk = useDeskCard(C)
  // One back button: it leaves a service first, then leaves the page.
  const innerBack = useRef<(() => void) | null>(null)
  const registerBack = useCallback((fn: (() => void) | null) => { innerBack.current = fn }, [])
  const goBack = () => { if (innerBack.current) innerBack.current(); else onClose() }
  return (
    <div role="dialog" aria-modal="true" aria-label="Services" style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, paddingBottom: 'var(--nan-nav-h, 0px)', boxSizing: 'border-box', zIndex: 1000, background: C.bg, fontFamily: F, overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: '16px 16px max(100px, env(safe-area-inset-bottom, 0px))', ...(desk.background ? { ...desk, maxWidth: 720 } : {}) }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <button onClick={goBack} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, color: C.text, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ArrowLeft size={18} />
          </button>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.03em', color: C.text }}>Services</h1>
        </div>
        <AgentServicesTab C={C} registerBack={registerBack} />
      </div>
    </div>
  )
}
