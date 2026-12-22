/**
 * TransferReceipt - the screen after a bank payout: a big tick, what was sent and to whom, a live status, a three-step progress line, the full
 * details, and Share receipt / Done. The status follows the order, so the same screen shows a payout on its way and a finished one.
 */
import { AlertTriangle, Check, Download, Loader2, Share2 } from 'lucide-react'
import { motion } from 'framer-motion'
import type { RampOrder } from '../../lib/naira-ramp'
import { NanLogo } from '../NanLogo'

const F = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const RED = '#EF4444', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)', BDR = 'var(--nan-bdr)', SURF = 'var(--nan-surface)'

export interface ReceiptRow { label: string; value: string; mono?: boolean }

type Tone = 'good' | 'wait' | 'bad'
function describe(o: RampOrder): { title: string; pill: string; tone: Tone; step: 0 | 1 | 2 | 3 } {
  switch (o.phase) {
    case 'awaiting_deposit': return { title: 'Waiting for payment', pill: 'Waiting for USDC', tone: 'wait', step: 1 }
    case 'processing': return { title: 'Transfer sent', pill: 'Dispatched · tracking live', tone: 'good', step: 2 }
    case 'paid': return { title: 'Transfer complete', pill: 'Paid · in the bank', tone: 'good', step: 3 }
    case 'refunding': return { title: 'Refund on its way', pill: 'Refund in progress', tone: 'bad', step: 0 }
    case 'refunded': return { title: 'Refunded', pill: 'Refunded to your wallet', tone: 'bad', step: 0 }
    case 'expired': return { title: 'Expired', pill: 'Nothing was sent', tone: 'bad', step: 0 }
    default: return { title: 'Transfer failed', pill: 'Failed', tone: 'bad', step: 0 }
  }
}

export function TransferReceipt({ order, rows, amountText, onShare, onDownload, onDone }: {
  order: RampOrder; rows: ReceiptRow[]; amountText: string; onShare: () => void; onDownload: () => void; onDone: () => void
}) {
  const d = describe(order)
  const tone = d.tone === 'bad' ? RED : BLUE
  const soft = d.tone === 'bad' ? 'rgba(239,68,68,0.12)' : 'rgba(11,79,224,0.10)'
  const steps = ['Initiated', 'Verified', d.step === 3 ? 'Paid' : 'Settling…']
  const canShare = d.tone !== 'bad'
  const btn = { minHeight: 46, borderRadius: 23, fontFamily: F, fontSize: 15, fontWeight: 700, cursor: 'pointer' } as const

  return (
    <div style={{ fontFamily: F }}>
      <div style={{ textAlign: 'center', padding: '0 0 10px' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}><NanLogo height={16} showText /></div>
        <div style={{ width: 72, height: 72, borderRadius: 36, background: soft, margin: '0 auto 10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <motion.div initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}
            style={{ width: 50, height: 50, borderRadius: 25, background: tone, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {d.tone === 'bad' ? <AlertTriangle size={24} color="#fff" /> : d.tone === 'wait' ? <Loader2 size={24} color="#fff" style={{ animation: 'spin 1s linear infinite' }} /> : <Check size={26} color="#fff" strokeWidth={3} />}
          </motion.div>
        </div>
        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em', color: TEXT }}>{d.title}</div>
        <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.15, color: TEXT, margin: '2px 0', fontVariantNumeric: 'tabular-nums' }}>{amountText}</div>
        <div style={{ fontSize: 13.5, color: T2 }}>{d.tone === 'bad' ? 'To' : 'Sent to'} {order.accountName}</div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8, padding: '4px 11px', borderRadius: 999, background: soft, color: tone, fontFamily: MONO, fontSize: 10.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
          <span style={{ width: 6, height: 6, borderRadius: 3, background: tone }} />{d.pill}
        </div>
      </div>

      {d.tone !== 'bad' && (
        <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 16, padding: '10px 14px', marginBottom: 10, display: 'flex', alignItems: 'flex-start' }}>
          {steps.map((label, i) => {
            const done = d.step > i, current = d.step === i
            return (
              <div key={label} style={{ flex: i === 0 ? '0 0 auto' : 1, display: 'flex', alignItems: 'flex-start' }}>
                {i > 0 && <div style={{ flex: 1, height: 2, borderRadius: 1, margin: '10px 6px 0', background: d.step >= i ? BLUE : BDR }} />}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 54 }}>
                  <span style={{ width: 22, height: 22, borderRadius: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', background: done ? BLUE : 'transparent', border: done ? 'none' : `2px solid ${current ? BLUE : BDR}` }}>
                    {done ? <Check size={12} color="#fff" strokeWidth={3} /> : current ? <span style={{ width: 7, height: 7, borderRadius: 4, background: BLUE }} /> : null}
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: done || current ? TEXT : T3, whiteSpace: 'nowrap' }}>{label}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 16, padding: '2px 14px', marginBottom: 10 }}>
        {rows.map((r, i) => (
          <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '8px 0', borderTop: i ? `1px solid ${BDR}` : 'none' }}>
            <span style={{ fontSize: 13, color: T2, flexShrink: 0 }}>{r.label}</span>
            <span style={{ fontSize: r.mono ? 12 : 13.5, fontWeight: 600, color: TEXT, textAlign: 'right', fontFamily: r.mono ? MONO : F, overflowWrap: 'anywhere' }}>{r.value}</span>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        {canShare && <button onClick={onDownload} aria-label="Download receipt" style={{ ...btn, width: 46, flexShrink: 0, border: `1px solid ${BDR}`, background: SURF, color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Download size={17} /></button>}
        {canShare && <button onClick={onShare} style={{ ...btn, flex: 1, border: `1px solid ${BDR}`, background: SURF, color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Share2 size={16} />Share</button>}
        <button onClick={onDone} style={{ ...btn, flex: 1, border: 'none', background: BLUE, color: '#fff' }}>Done</button>
      </div>
    </div>
  )
}
