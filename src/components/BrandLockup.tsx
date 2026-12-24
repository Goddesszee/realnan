import { BRAND_FONT, ALPHA_FONT } from '../lib/brand'

/** The Nαn name with the two slanted bars under it and "Borderless payment". `size` is the height of the letters in px. */
export function BrandLockup({ color = '#fff', size = 96 }: { color?: string; size?: number | string }) {
  const px = typeof size === 'number' ? `${size}px` : size
  return (
    <div style={{ display: 'inline-block', textAlign: 'center', color }}>
      <div className="notranslate" translate="no"
        style={{ fontFamily: BRAND_FONT, fontWeight: 800, fontSize: px, lineHeight: 0.9, letterSpacing: '-0.04em' }}>
        N<span style={{ fontFamily: ALPHA_FONT, fontWeight: 800 }}>α</span>n
      </div>
      <svg viewBox="0 0 220 24" aria-hidden style={{ display: 'block', margin: '0.18em auto 0', width: `calc(${px} * 1.5)`, height: 'auto', fontSize: px }}>
        <path d="M14 2 H98 L84 22 H0 Z" fill="currentColor" />
        <path d="M136 2 H220 L206 22 H122 Z" fill="currentColor" />
      </svg>
      <div style={{ marginTop: `calc(${px} * 0.2)`, fontSize: `calc(${px} * 0.17)`, fontWeight: 600, letterSpacing: '0.01em' }}>Borderless payment</div>
    </div>
  )
}
