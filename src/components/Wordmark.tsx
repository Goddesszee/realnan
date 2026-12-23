import React from 'react'
import { BRAND_FONT, ALPHA_FONT } from '../lib/brand'

/** "Nαn" in the brand typeface. The alpha is drawn in a font where it is clearly an alpha (Manrope's looks like a plain "a"). */
export function Wordmark({ color, size, weight = 800 }: { color?: string; size?: number | string; weight?: number }) {
  return (
    <span className="notranslate" translate="no"
      style={{ fontFamily: BRAND_FONT, fontWeight: weight, letterSpacing: '-0.03em', ...(color ? { color } : {}), ...(size ? { fontSize: size } : {}) }}>
      N<span style={{ fontFamily: ALPHA_FONT, fontWeight: weight, fontStyle: 'normal' }}>α</span>n
    </span>
  )
}
