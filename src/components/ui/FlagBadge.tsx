import { currencyFlag } from '../../lib/display-currency'
import { Flag } from './Flag'

/**
 * A round country flag for a currency, cropped to a circle so it looks the same in every list: the bank currencies, the rates, the picker.
 * Pass a currency code ("NGN", "USD", "EUR"). The flag is the country's flag emoji, drawn with the app's flag font so it shows on every device.
 */
export function FlagBadge({ code, size = 44, ring }: { code: string; size?: number; /** A coloured ring, used when badges overlap. */ ring?: string }) {
  return (
    <span role="img" aria-label={code} style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--nan-surface3, #E1E6EE)', boxShadow: ring ? `0 0 0 2px ${ring}` : 'inset 0 0 0 1px rgba(0,0,0,0.07)' }}>
      <Flag><span style={{ display: 'block', fontSize: size * 1.12, lineHeight: 1, transform: 'translateX(-1%)' }}>{currencyFlag(code)}</span></Flag>
    </span>
  )
}
