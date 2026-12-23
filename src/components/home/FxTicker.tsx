import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM } from './shared'

export interface FxPair { pair: string; value: number }

/** Live FX rates already loaded by the dashboard. Renders nothing until rates exist. */
export function FxTicker({ C, pairs, updatedAt }: { C: NanTheme; pairs: FxPair[]; updatedAt: Date | null }) {
  if (pairs.length === 0) return null
  return (
    <div style={{ marginBottom: 16, fontFamily: F }}>
      <div className="nan-home-scroll" role="list" aria-label="Exchange rates" style={{ display: 'flex', gap: 10, overflowX: 'auto' }}>
        {pairs.map(({ pair, value }) => (
          <div
            key={pair}
            role="listitem"
            style={{
              flexShrink: 0, display: 'flex', alignItems: 'baseline', gap: 6,
              background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 10, padding: '6px 10px',
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 600, color: C.t3 }}>{pair}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: C.text, ...NUM }}>
              {value.toFixed(pair.startsWith('JPY') || pair.startsWith('NGN') ? 2 : 4)}
            </span>
          </div>
        ))}
      </div>
      {updatedAt && (
        <div style={{ fontSize: 11, color: C.t3, marginTop: 6 }}>
          Rates updated {updatedAt.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
        </div>
      )}
    </div>
  )
}
