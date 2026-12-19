import { useMemo } from 'react'
import { getServiceById, type NanService } from '../../lib/agent-registry'
import { BLUE, F, type Theme } from './types'

interface Props {
  C: Theme
  onUse: (text: string) => void
  onBrowse: () => void
}

// Hand-picked from NAN's own service list so the strip shows a spread of uses.
const FEATURED = ['perplexity-research', 'brave-search', 'coingecko-prices', 'openai-completion', 'skyscanner-flights', 'exchangerate-fx']

const priceLabel = (s: NanService) => (s.price_usdc > 0 ? `${s.price_usdc} USDC per request` : 'Free')

/** A short row of services the agent can pay for, each with its price. */
export function ServicesStrip({ C, onUse, onBrowse }: Props) {
  const services = useMemo(
    () => FEATURED.map(getServiceById).filter((s): s is NanService => !!s && s.enabled),
    [],
  )
  if (services.length === 0) return null

  return (
    <section aria-label="Services your agent can use">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '2px 2px 4px' }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Services</span>
        <button onClick={onBrowse} style={{ minHeight: 44, padding: '0 4px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 13.5, fontWeight: 600, color: BLUE }}>See all</button>
      </div>
      <div style={{ display: 'flex', gap: 10, overflowX: 'auto', margin: '0 -16px', padding: '0 16px 4px', scrollbarWidth: 'none', scrollSnapType: 'x proximity' }}>
        {services.map(s => (
          <div key={s.service_id} style={{ flex: '0 0 auto', width: 168, scrollSnapAlign: 'start', padding: 14, display: 'flex', flexDirection: 'column', gap: 4, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, boxSizing: 'border-box' }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: C.text, lineHeight: 1.3, minHeight: 36 }}>{s.name}</span>
            <span style={{ fontSize: 12.5, color: C.t2, fontVariantNumeric: 'tabular-nums' }}>{priceLabel(s)}</span>
            <button onClick={() => onUse(`Use ${s.name} for me: `)} style={{ marginTop: 8, minHeight: 44, border: 'none', borderRadius: 12, background: C.surf2, color: BLUE, fontFamily: F, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Use</button>
          </div>
        ))}
      </div>
    </section>
  )
}
