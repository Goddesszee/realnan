import React from 'react'
import { BRAND, BRAND_FONT } from '../lib/brand'

/** "Nαn" in the brand typeface. Colour and size come from the surrounding text unless set. */
export function Wordmark({ color, size, weight = 800 }: { color?: string; size?: number | string; weight?: number }) {
  return (
    <span className="notranslate" translate="no"
      style={{ fontFamily: BRAND_FONT, fontWeight: weight, letterSpacing: '-0.03em', ...(color ? { color } : {}), ...(size ? { fontSize: size } : {}) }}>
      {BRAND}
    </span>
  )
}
