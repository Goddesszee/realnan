import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { FlagBadge } from './FlagBadge'
import { TokenLogo } from './TokenLogo'

const F = "var(--nan-font, 'DM Sans', -apple-system, sans-serif)"

/** The sign people write before an amount in a currency ("$", "£", "₦"). Falls back to the code when there is no short sign. */
export function currencySymbol(code: string): string {
  try {
    const part = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(p => p.type === 'currency')
    return part && part.value !== code ? part.value : `${code} `
  } catch {
    return `${code} `
  }
}

/** Adds thousands commas to the whole part of a typed amount and keeps whatever was typed after the point. */
export function groupTyped(v: string): string {
  const [i, d] = v.split('.')
  return `${(i || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d !== undefined ? `.${d}` : ''}`
}

/**
 * The round currency chip next to an amount: a country flag (or a token logo) and the code, on a white pill.
 * Pass `code` for a currency ("USD", "GBP", "NGN") or `token` for a stablecoin logo ("USDC", "EURC").
 */
export function CurrencyPill({ code, token, label, chevron, onClick, children }: {
  code?: string
  token?: string
  /** What to write; the code or token by default. */
  label?: string
  chevron?: boolean
  onClick?: () => void
  children?: ReactNode
}) {
  const text = label ?? token ?? code ?? ''
  const body = (
    <>
      {token ? <TokenLogo symbol={token} size={26} /> : code ? <FlagBadge code={code} size={26} /> : null}
      <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>{text}</span>
      {children}
      {chevron && <ChevronDown size={16} aria-hidden style={{ opacity: 0.6 }} />}
    </>
  )
  const style = {
    display: 'inline-flex', alignItems: 'center', gap: 8, height: 40, padding: chevron ? '0 12px 0 7px' : '0 14px 0 7px', borderRadius: 20, flexShrink: 0,
    background: 'var(--nan-bg, #fff)', color: 'var(--nan-text, #0A0F24)', fontFamily: F, border: 'none', boxShadow: '0 1px 2px rgba(15,23,42,0.07)',
  } as const
  return onClick
    ? <button type="button" onClick={onClick} style={{ ...style, cursor: 'pointer' }}>{body}</button>
    : <span style={style}>{body}</span>
}
