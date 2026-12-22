/**
 * TransferReceipt - the screen after a bank payout: a big tick, what was sent and to whom, a live status, a three-step progress line, the full
 * details, and Share receipt / Done. The status follows the order, so the same screen shows a payout on its way and a finished one.
 */
import { AlertTriangle, Check, Download, Loader2, Share2 } from 'lucide-react'
import { motion } from 'framer-motion'
import type { RampOrder } from '../../lib/naira-ramp'

const F = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const GREEN = '#10B981', RED = '#EF4444', BLUE = 'var(--nan-blue)'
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
  const tone = d.tone === 'good' ? GREEN : d.tone === 'bad' ? RED : 'var(--nan-blue)'
  const soft = d.tone === 'good' ? 'rgba(16,185,129,0.14)' : d.tone === 'bad' ? 'rgba(239,68,68,0.12)' : 'rgba(11,79,224,0.12)'
  const steps = ['Initiated', 'Verified', d.step === 3 ? 'Paid' : 'Settling…']
  const canShare = d.tone !== 'bad'

  return (
    <div style={{ fontFamily: F }}>
      <div style={{ textAlign: 'center', padding: '6px 0 18px' }}>
        <div style={{ width: 118, height: 118, borderRadius: 59, background: soft, margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <motion.div initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}
            style={{ width: 80, height: 80, borderRadius: 40, background: tone, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 10px 24px ${soft}` }}>
            {d.tone === 'bad' ? <AlertTriangle size={36} color="#fff" /> : d.tone === 'wait' ? <Loader2 size={36} color="#fff" style={{ animation: 'spin 1s linear infinite' }} /> : <Check size={40} color="#fff" strokeWidth={3} />}
          </motion.div>
        </div>
        <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: TEXT }}>{d.title}</div>
        <div style={{ fontSize: 46, fontWeight: 800, letterSpacing: '-0.035em', lineHeight: 1.1, color: TEXT, margin: '6px 0 4px', fontVariantNumeric: 'tabular-nums' }}>{amountText}</div>
        <div style={{ fontSize: 15, color: T2 }}>{d.tone === 'bad' ? 'To' : 'Sent to'} {order.accountName}</div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 12, padding: '6px 14px', borderRadius: 999, background: soft, color: tone, fontFamily: MONO, fontSize: 11.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          <span style={{ width: 7, height: 7, borderRadius: 4, background: tone }} />{d.pill}
        </div>
      </div>

      {d.tone !== 'bad' && (
        <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 22, padding: '16px 18px', marginBottom: 12, display: 'flex', alignItems: 'flex-start' }}>
          {steps.map((label, i) => {
            const done = d.step > i, current = d.step === i
            return (
              <div key={label} style={{ flex: i === 0 ? '0 0 auto' : 1, display: 'flex', alignItems: 'flex-start' }}>
                {i > 0 && <div style={{ flex: 1, height: 3, borderRadius: 2, margin: '12px 8px 0', background: d.step >= i ? GREEN : BDR }} />}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 60 }}>
                  <span style={{ width: 28, height: 28, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', background: done ? GREEN : 'transparent', border: done ? 'none' : `2px solid ${current ? GREEN : BDR}` }}>
                    {done ? <Check size={15} color="#fff" strokeWidth={3} /> : current ? <span style={{ width: 9, height: 9, borderRadius: 5, background: GREEN }} /> : null}
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: done || current ? TEXT : T3, whiteSpace: 'nowrap' }}>{label}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 22, padding: '4px 18px', marginBottom: 14 }}>
        {rows.map((r, i) => (
          <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, padding: '13px 0', borderTop: i ? `1px solid ${BDR}` : 'none' }}>
            <span style={{ fontSize: 14, color: T2, flexShrink: 0 }}>{r.label}</span>
            <span style={{ fontSize: r.mono ? 13 : 14.5, fontWeight: 600, color: TEXT, textAlign: 'right', fontFamily: r.mono ? MONO : F, overflowWrap: 'anywhere' }}>{r.value}</span>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {canShare && (
          <button onClick={onShare} style={{ minHeight: 52, borderRadius: 26, border: `1px solid ${BDR}`, background: SURF, color: TEXT, fontFamily: F, fontSize: 15.5, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><Share2 size={17} /> Share receipt</button>
        )}
        <button onClick={onDone} style={{ minHeight: 54, borderRadius: 27, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 700, cursor: 'pointer', boxShadow: '0 10px 22px rgba(11,79,224,0.28)' }}>Done</button>
        {canShare && (
          <button onClick={onDownload} style={{ minHeight: 40, border: 'none', background: 'transparent', color: T2, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Download size={15} /> Download</button>
        )}
      </div>
    </div>
  )
}
