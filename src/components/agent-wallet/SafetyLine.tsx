import { ShieldCheck } from 'lucide-react'
import { F, type Theme } from './types'

export function SafetyLine({ C }: { C: Theme }) {
  return (
    <p style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, margin: '4px 0 0', padding: '0 8px', fontFamily: F, fontSize: 12.5, color: C.t3, textAlign: 'center', lineHeight: 1.5 }}>
      <ShieldCheck size={14} style={{ flexShrink: 0 }} />
      <span>You keep custody · Payments are screened · Fees sponsored up to a cap</span>
    </p>
  )
}
