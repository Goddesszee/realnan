import { useMemo } from 'react'
import { ChevronRight } from 'lucide-react'
import { getServiceById, type NanService } from '../../lib/agent-registry'
import { BLUE, F, type Theme } from './types'

interface Props {
  C: Theme
  onUse: (text: string) => void
  onBrowse: () => void
}

// Hand-picked from NAN's own service list so the list shows a spread of uses.
const FEATURED = ['perplexity-research', 'brave-search', 'coingecko-prices', 'openai-completion']

const priceLabel = (s: NanService) => (s.price_usdc > 0 ? `${s.price_usdc} USDC per request` : 'Free')

/** A short list of services the agent can pay for, each with its price. */
export function ServicesStrip({ C, onUse, onBrowse }: Props) {
  const services = useMemo(
    () => FEATURED.map(getServiceById).filter((s): s is NanService => !!s && s.enabled),
    [],
  )
  if (services.length === 0) return null

  return (
    <section aria-label="Services your agent can use" style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px 0' }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Services</span>
        <button onClick={onBrowse} style={{ minHeight: 44, padding: '0 4px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, color: BLUE }}>See all</button>
      </div>
      <div style={{ padding: '0 16px 4px' }}>
        {services.map((s, i) => (
          <button key={s.service_id} onClick={() => onUse(`Use ${s.name} for me: `)} aria-label={`Use ${s.name}, ${priceLabel(s)}`} style={{ width: '100%', minHeight: 56, padding: 0, display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', borderBottom: i === services.length - 1 ? 'none' : `1px solid ${C.bdr}`, cursor: 'pointer', fontFamily: F, textAlign: 'left', WebkitTapHighlightColor: 'transparent' }}>
            <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, background: C.surf2, color: BLUE, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{s.name.charAt(0)}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
              <span style={{ display: 'block', fontSize: 12.5, color: C.t2, fontVariantNumeric: 'tabular-nums' }}>{priceLabel(s)}</span>
            </span>
            <ChevronRight size={16} color={C.t3} style={{ flexShrink: 0 }} />
          </button>
        ))}
      </div>
    </section>
  )
}
