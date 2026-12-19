/**
 * BotAvatar - the NAN robot face as a round avatar. Used beside every agent message,
 * in the chat header and in the typing indicator so the assistant always looks the same.
 */
interface Props {
  size?: number
  /** Adds a soft ring and glow, for the chat header. */
  glow?: boolean
}

export function BotAvatar({ size = 28, glow = false }: Props) {
  return (
    <span
      role="img"
      aria-label="NAN AI"
      style={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(135deg, var(--nan-blue) 0%, var(--nan-blue-hover) 100%)',
        boxShadow: glow ? '0 2px 8px rgba(22,119,255,0.25)' : 'none',
      }}
    >
      <svg viewBox="14 4 92 92" width={size} height={size} aria-hidden="true" focusable="false" style={{ display: 'block' }}>
        <line x1="60" y1="18" x2="60" y2="28" stroke="#DCE8FF" strokeWidth="4" strokeLinecap="round" />
        <circle cx="60" cy="14" r="6" fill="#7FD1FF" />
        <rect x="19" y="46" width="7" height="16" rx="3.5" fill="#DCE8FF" />
        <rect x="94" y="46" width="7" height="16" rx="3.5" fill="#DCE8FF" />
        <rect x="26" y="28" width="68" height="52" rx="18" fill="#FFFFFF" />
        <rect x="33" y="35" width="54" height="38" rx="13" fill="#0A1730" />
        <ellipse cx="48" cy="52" rx="5.5" ry="7" fill="#7FD1FF" />
        <ellipse cx="72" cy="52" rx="5.5" ry="7" fill="#7FD1FF" />
        <path d="M51 63 Q60 70 69 63" fill="none" stroke="#7FD1FF" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    </span>
  )
}
