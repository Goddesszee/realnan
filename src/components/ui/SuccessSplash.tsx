/** SuccessSplash - a full-screen "it worked" moment: a drawn check inside rings, the main amount, a line of detail and a Done button. */
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { haptic } from '../../hooks/useHaptics'

const F = "'DM Sans', -apple-system, sans-serif"

export function SuccessSplash({ title, amount, detail, rows, onDone, doneLabel = 'Done', secondary }: {
  title: string; amount?: string; detail?: string; rows?: Array<[string, string]>; onDone: () => void; doneLabel?: string
  /** An optional button above Done, for example saving a receipt. */
  secondary?: { label: string; onClick: () => void }
}) {
  useEffect(() => { haptic('success') }, [])
  // Drawn on the page itself: inside a bottom sheet (which is animated) a fixed screen would be cut to the sheet's size.
  return createPortal(
    <motion.div role="dialog" aria-modal="true" aria-label={title} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}
      style={{ position: 'fixed', inset: 0, zIndex: 2000, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 28px', boxSizing: 'border-box', fontFamily: F, color: '#fff', background: 'linear-gradient(160deg, #1259F5 0%, #0E47CC 55%, #062A8A 100%)', overflow: 'hidden' }}>
      {/* soft rings that spread out from the check */}
      {[0, 1, 2].map(i => (
        <motion.span key={i} aria-hidden initial={{ scale: 0.4, opacity: 0.5 }} animate={{ scale: 2.6 + i * 0.8, opacity: 0 }} transition={{ duration: 2.2, delay: 0.25 + i * 0.35, repeat: Infinity, ease: 'easeOut' }}
          style={{ position: 'absolute', width: 140, height: 140, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.55)', top: '50%', left: '50%', marginTop: -150, marginLeft: -70 }} />
      ))}
      <motion.div initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}
        style={{ position: 'relative', width: 112, height: 112, borderRadius: 56, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 18px 50px rgba(0,0,0,0.28)', marginBottom: 26 }}>
        <svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden>
          <motion.path d="M14 29.5 L24 39 L43 18" stroke="#10B981" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, delay: 0.3, ease: 'easeOut' }} />
        </svg>
      </motion.div>
      <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5, duration: 0.4 }} style={{ textAlign: 'center', position: 'relative' }}>
        <div style={{ fontSize: 15, fontWeight: 600, opacity: 0.85, letterSpacing: '0.02em' }}>{title}</div>
        {amount && <div style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-0.03em', margin: '6px 0 4px', fontVariantNumeric: 'tabular-nums' }}>{amount}</div>}
        {detail && <div style={{ fontSize: 15, opacity: 0.85, lineHeight: 1.45, maxWidth: 320 }}>{detail}</div>}
      </motion.div>
      {rows && rows.length > 0 && (
        <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.7, duration: 0.4 }}
          style={{ position: 'relative', marginTop: 24, width: '100%', maxWidth: 340, borderRadius: 18, background: 'rgba(255,255,255,0.14)', padding: '6px 16px' }}>
          {rows.map(([k, v], i) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '11px 0', fontSize: 14, borderTop: i ? '1px solid rgba(255,255,255,0.18)' : 'none' }}>
              <span style={{ opacity: 0.8 }}>{k}</span><span style={{ fontWeight: 600, textAlign: 'right' }}>{v}</span>
            </div>
          ))}
        </motion.div>
      )}
      {secondary && (
        <motion.button initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.85, duration: 0.4 }} onClick={secondary.onClick}
          style={{ position: 'relative', marginTop: 24, width: '100%', maxWidth: 340, minHeight: 48, borderRadius: 24, border: '1.5px solid rgba(255,255,255,0.7)', cursor: 'pointer', background: 'transparent', color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600 }}>
          {secondary.label}
        </motion.button>
      )}
      <motion.button initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.9, duration: 0.4 }} onClick={onDone}
        style={{ position: 'relative', marginTop: secondary ? 12 : 30, width: '100%', maxWidth: 340, minHeight: 54, borderRadius: 27, border: 'none', cursor: 'pointer', background: '#fff', color: '#0E47CC', fontFamily: F, fontSize: 16, fontWeight: 600 }}>
        {doneLabel}
      </motion.button>
    </motion.div>,
    document.body,
  )
}
