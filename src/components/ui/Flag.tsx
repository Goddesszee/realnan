import type { ReactNode } from 'react'

/**
 * A country flag emoji that draws as a flag on every computer.
 * Windows has no flag emojis, so the app ships a small flag font. That font joins the two letters of a country into a flag, and a
 * browser skips that join when the text has letter spacing (the page body has some), which showed "US" and "NG" instead of flags.
 * This keeps the spacing at zero and names the flag font first.
 */
export function Flag({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden style={{ fontFamily: "'Twemoji Country Flags', 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif", letterSpacing: 0, fontKerning: 'none', fontVariantLigatures: 'common-ligatures', fontStyle: 'normal', fontWeight: 400 }}>{children}</span>
  )
}
