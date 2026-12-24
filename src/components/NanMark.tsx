import type { CSSProperties } from 'react'
import { NAN_ALPHA, NAN_BAR_1, NAN_BAR_2, NAN_BOX, NAN_N, NAN_NN } from '../lib/brand-logo'

/** The Nαn logo: the heavy name with the two slanted bars. `height` is in px; the colour follows `color`, the brand blue by default. */
export function NanMark({ height = 28, color = 'var(--nan-blue, #1259F5)', bars = true, style }: { height?: number; color?: string; bars?: boolean; style?: CSSProperties }) {
  const h = bars ? NAN_BOX.hFull : NAN_BOX.hWord
  return (
    <svg role="img" aria-label="Nαn" viewBox={`${NAN_BOX.x} ${NAN_BOX.y} ${NAN_BOX.w} ${h}`} height={height} width={height * (NAN_BOX.w / h)} fill={color}
      style={{ display: 'block', flexShrink: 0, ...style }}>
      <path d={NAN_N} />
      <path d={NAN_ALPHA} fillRule="evenodd" />
      <path d={NAN_NN} />
      {bars && <><path d={NAN_BAR_1} /><path d={NAN_BAR_2} /></>}
    </svg>
  )
}
