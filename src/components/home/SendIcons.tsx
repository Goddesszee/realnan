/** Small pictures for the Send money tiles: a phone scanning a code, and a few of the flags you can send money to. */
import { useId } from 'react'
import { TokenLogo } from '../ui/TokenLogo'
import { NanMark } from '../NanMark'

/** The USDC and EURC logos side by side, for anything that takes both coins. */
export function CoinPair({ size = 28 }: { size?: number }) {
  return (
    <span aria-hidden style={{ display: 'inline-flex', alignItems: 'center' }}>
      <span style={{ display: 'inline-flex', borderRadius: '50%', boxShadow: '0 0 0 2px #E3ECFD' }}><TokenLogo symbol="USDC" size={size} radius={size / 2} /></span>
      <span style={{ display: 'inline-flex', borderRadius: '50%', marginLeft: -size * 0.3, boxShadow: '0 0 0 2px #E3ECFD' }}><TokenLogo symbol="EURC" size={size} radius={size / 2} /></span>
    </span>
  )
}

/** A small Nαn card: brand blue with the logo and a gold chip. */
export function MiniNanCard({ width = 42 }: { width?: number }) {
  return (
    <span aria-hidden style={{ position: 'relative', display: 'block', width, height: width / 1.586, borderRadius: width * 0.1, background: '#1259F5', boxShadow: '0 3px 8px rgba(18,89,245,0.3)' }}>
      <NanMark height={0} color="#fff" style={{ position: 'absolute', left: '11%', top: '14%', width: '38%', height: 'auto' }} />
      <span style={{ position: 'absolute', left: '11%', bottom: '18%', width: '24%', height: '24%', borderRadius: width * 0.03, background: 'linear-gradient(135deg, #D8AE45, #F8DA85)' }} />
    </span>
  )
}

/** A phone with a code on its screen and a line sweeping over it. Takes the same `size` as the other icons and uses the colour of the text. */
export function PhoneScanIcon({ size = 20 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.6" />
      <path d="M10.5 4.8h3" />
      {/* the code */}
      <path d="M9.2 8.6v-1h1M14.8 8.6v-1h-1M9.2 14.4v1h1M14.8 14.4v1h-1" strokeWidth={1.5} />
      <rect x="10.3" y="9.6" width="1.6" height="1.6" rx="0.3" fill="currentColor" stroke="none" />
      <rect x="12.4" y="9.6" width="1.4" height="1.4" rx="0.3" fill="currentColor" stroke="none" />
      <rect x="10.3" y="11.8" width="1.4" height="1.4" rx="0.3" fill="currentColor" stroke="none" />
      <rect x="12.5" y="11.9" width="1.3" height="1.3" rx="0.3" fill="currentColor" stroke="none" />
      {/* the scan line moving up and down */}
      <line x1="8.4" x2="15.6" y1="8" y2="8" stroke="#10B981" strokeWidth={1.6}>
        <animate attributeName="y1" values="8;16;8" dur="2.4s" repeatCount="indefinite" />
        <animate attributeName="y2" values="8;16;8" dur="2.4s" repeatCount="indefinite" />
      </line>
    </svg>
  )
}

function Flag({ kind, size, offset }: { kind: 'US' | 'GB' | 'EU' | 'NG'; size: number; offset: number }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={kind} style={{ display: 'block', marginLeft: offset, flex: 'none', filter: 'drop-shadow(0 0 0 #fff)' }}>
      <defs><clipPath id={`c${id}`}><circle cx="12" cy="12" r="12" /></clipPath></defs>
      <g clipPath={`url(#c${id})`}>
        {kind === 'US' && <>
          <rect width="24" height="24" fill="#fff" />
          {[0, 1, 2, 3].map(i => <rect key={i} y={i * 6 - 0} width="24" height="3" fill="#D22F3D" />)}
          <rect width="12" height="13" fill="#2B3F8F" />
        </>}
        {kind === 'GB' && <>
          <rect width="24" height="24" fill="#1F3F8F" />
          <path d="M0 0l24 24M24 0L0 24" stroke="#fff" strokeWidth="4.5" />
          <path d="M0 0l24 24M24 0L0 24" stroke="#D22F3D" strokeWidth="1.8" />
          <path d="M12 0v24M0 12h24" stroke="#fff" strokeWidth="7" />
          <path d="M12 0v24M0 12h24" stroke="#D22F3D" strokeWidth="4" />
        </>}
        {kind === 'EU' && <>
          <rect width="24" height="24" fill="#1F3F8F" />
          {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return <circle key={i} cx={12 + Math.cos(a) * 7} cy={12 + Math.sin(a) * 7} r="1.2" fill="#FFD400" /> })}
        </>}
        {kind === 'NG' && <>
          <rect width="24" height="24" fill="#fff" /><rect width="8" height="24" fill="#008751" /><rect x="16" width="8" height="24" fill="#008751" />
        </>}
      </g>
      <circle cx="12" cy="12" r="11.5" fill="none" stroke="#fff" strokeWidth="1.6" />
    </svg>
  )
}

/** A row of overlapping round flags. */
export function FlagStack({ size = 18 }: { size?: number }) {
  return (
    <span aria-hidden style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      <Flag kind="US" size={size} offset={0} />
      <Flag kind="GB" size={size} offset={-5} />
      <Flag kind="EU" size={size} offset={-5} />
      <Flag kind="NG" size={size} offset={-5} />
    </span>
  )
}
