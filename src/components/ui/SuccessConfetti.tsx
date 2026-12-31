/** A single burst of confetti around the success seal. Positions are fixed (no randomness), so every payment celebrates the same way. */
import { motion } from 'framer-motion'

const COLORS = ['#1259F5', '#6FA0FF', '#BFD3FF', '#FDE68A', '#0B3CC1', '#34D399']
const PIECES = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2 + (i % 3) * 0.12
  const dist = 88 + ((i * 37) % 70)
  return {
    x: Math.cos(angle) * dist,
    y: Math.sin(angle) * dist + 26,
    rotate: ((i * 83) % 360) - 180,
    color: COLORS[i % COLORS.length],
    round: i % 3 === 0,
    delay: 0.35 + (i % 5) * 0.025,
  }
})

export function SuccessConfetti() {
  return (
    <div aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, pointerEvents: 'none' }}>
      {PIECES.map((p, i) => (
        <motion.span key={i}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
          animate={{ x: p.x, y: p.y, scale: [0, 1.15, 1], opacity: [1, 1, 0], rotate: p.rotate }}
          transition={{ duration: 1.35, delay: p.delay, ease: 'easeOut' }}
          style={{ position: 'absolute', left: -4, top: -4, width: p.round ? 8 : 6, height: p.round ? 8 : 12, borderRadius: p.round ? 4 : 2, background: p.color }} />
      ))}
    </div>
  )
}
