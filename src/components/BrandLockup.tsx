import { BRAND_FONT } from '../lib/brand'
import { NanMark } from './NanMark'

/** The Nαn logo with "Borderless payment" under it. `size` sets how wide the logo is (about 2.6 times it, in px). */
export function BrandLockup({ color = '#fff', size = 96 }: { color?: string; size?: number }) {
  const width = size * 2.6
  const height = width * (645 / 1112)
  return (
    <div style={{ display: 'inline-block', textAlign: 'center', color }}>
      <NanMark height={height} color="currentColor" style={{ margin: '0 auto' }} />
      <div style={{ marginTop: size * 0.2, fontFamily: BRAND_FONT, fontSize: size * 0.2, fontWeight: 600, letterSpacing: '0.02em' }}>Borderless payment</div>
    </div>
  )
}
