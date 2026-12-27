import type { CSSProperties } from 'react'
import { NAN_ALPHA, NAN_BAR_1, NAN_BAR_2, NAN_BOX, NAN_N, NAN_NN } from '../lib/brand-logo'

/**
 * The Nαn logo: the heavy name with the two slanted bars. `height` is in px; the colour follows `color`, the brand blue by default.
 * `assemble` makes each piece (N, α, n and the two bars) a separate shape with a class (nan-asm-n, -a, -nn, -b1, -b2),
 * so a screen can animate them flying in and joining. The screen supplies the keyframes.
 */
export function NanMark({ height = 28, color = 'var(--nan-blue, #1259F5)', bars = true, assemble = false, style }: { height?: number; color?: string; bars?: boolean; assemble?: boolean; style?: CSSProperties }) {
  const h = bars ? NAN_BOX.hFull : NAN_BOX.hWord
  const piece = (cls: string) => (assemble ? { className: `nan-asm ${cls}` } : {})
  return (
    <svg role="img" aria-label="Nαn" viewBox={`${NAN_BOX.x} ${NAN_BOX.y} ${NAN_BOX.w} ${h}`} height={height} width={height * (NAN_BOX.w / h)} fill={color}
      style={{ display: 'block', flexShrink: 0, ...(assemble ? { overflow: 'visible' } : {}), ...style }}>
      <path d={NAN_N} {...piece('nan-asm-n')} />
      <path d={NAN_ALPHA} fillRule="evenodd" {...piece('nan-asm-a')} />
      <path d={NAN_NN} {...piece('nan-asm-nn')} />
      {bars && <><path d={NAN_BAR_1} {...piece('nan-asm-b1')} /><path d={NAN_BAR_2} {...piece('nan-asm-b2')} /></>}
    </svg>
  )
}
