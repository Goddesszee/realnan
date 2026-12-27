import { BRAND_FONT } from '../lib/brand'
import { NanMark } from './NanMark'

/** The Nαn logo with "Borderless payment" under it. `size` sets how wide the logo is (about 2.6 times it, in px). */
export function BrandLockup({ color = '#fff', size = 96, assemble = false }: { color?: string; size?: number; assemble?: boolean }) {
  const width = size * 2.6
  const height = width * (645 / 1112)
  return (
    <div style={{ display: 'inline-block', textAlign: 'center', color }}>
      <NanMark height={height} color="currentColor" assemble={assemble} style={{ margin: '0 auto' }} />
      <div className={assemble ? 'nan-asm-tag' : undefined} style={{ marginTop: size * 0.2, fontFamily: BRAND_FONT, fontSize: size * 0.2, fontWeight: 600, letterSpacing: '0.02em' }}>Borderless payment</div>
    </div>
  )
}
