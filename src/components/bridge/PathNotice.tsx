import { Info } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'

export type BridgePath = 'wallet' | 'email' | 'passkey'

/** One short note above the Bridge fields that says how this person's own kind of wallet bridges. */
export function PathNotice({ path, from, to, c }: { path: BridgePath; from: string; to: string; c: NanTheme }) {
  const text = path === 'wallet'
    ? <>Bridging from your connected wallet. The USDC arrives at the same address on <b style={{ color: c.text }}>{to}</b>. Circle completes the last step there for a small USDC fee, so you only need gas on <b style={{ color: c.text }}>{from}</b>.</>
    : path === 'email'
      ? <>Nαn keeps a wallet for you on each network. You approve each step with your PIN, and the money arrives in your own <b style={{ color: c.text }}>{to}</b> wallet. Circle's USDC fee covers the last step there.</>
      : <>Your passkey wallet sends from <b style={{ color: c.text }}>Arc</b> and pays everything in USDC, nothing else needed. Enter the address on <b style={{ color: c.text }}>{to}</b> that should receive it. You confirm with your passkey.</>
  return (
    <div role="note" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '0 0 12px', padding: '10px 12px', borderRadius: 12, background: c.blueDim, border: `1px solid ${c.blueBd}`, fontSize: 12.5, color: c.t2, lineHeight: 1.55 }}>
      <Info size={14} color={c.blue} style={{ flexShrink: 0, marginTop: 2 }} />
      <span>{text}</span>
    </div>
  )
}
