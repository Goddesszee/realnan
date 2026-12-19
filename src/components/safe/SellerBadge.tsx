import { BadgeCheck, Sparkles } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from '../home/shared'
import { useSellerStats } from '../../hooks/useSellerStats'
import { escrowEnabled } from '../../lib/escrow'

/**
 * A seller's track record from real orders on the chain, shown to buyers before they pay.
 * It only counts the newest orders, and says so. Nothing here can be edited by the seller.
 */
export function SellerBadge({ C, merchant }: { C: NanTheme; merchant: string }) {
  const stats = useSellerStats(merchant)
  if (!escrowEnabled || !stats) return null

  const done = stats.completed
  const trusted = done >= 3 && stats.open === 0
  const color = trusted ? C.green : done > 0 ? C.blue : C.t2
  const Icon = done > 0 ? BadgeCheck : Sparkles
  const label = trusted
    ? `Trusted seller · ${done} completed sales`
    : done > 0
      ? `${done} completed ${done === 1 ? 'sale' : 'sales'}`
      : 'New seller on NAN'

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '6px 12px', borderRadius: 16, background: C.surf2, fontFamily: F, fontSize: 13, fontWeight: 600, color }}>
      <Icon size={15} />
      <span>{label}</span>
      {stats.open > 0 && <span style={{ color: C.t2, fontWeight: 500 }}>· {stats.open} open {stats.open === 1 ? 'problem' : 'problems'}</span>}
      {done === 0 && stats.open === 0 && <span style={{ color: C.t3, fontWeight: 500 }}>· your money is still held safely</span>}
    </div>
  )
}
