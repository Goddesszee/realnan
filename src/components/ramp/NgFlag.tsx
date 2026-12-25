/** The Nigerian flag as a small round badge, and a "Naira · NGN" chip, so it is clear a bank payment is in naira. */
export function NgFlag({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="Nigeria" style={{ flex: 'none', display: 'block' }}>
      <defs><clipPath id="nan-ng-clip"><circle cx="12" cy="12" r="12" /></clipPath></defs>
      <g clipPath="url(#nan-ng-clip)">
        <rect width="24" height="24" fill="#FFFFFF" />
        <rect width="8" height="24" fill="#008751" />
        <rect x="16" width="8" height="24" fill="#008751" />
      </g>
      <circle cx="12" cy="12" r="11.5" fill="none" stroke="rgba(0,0,0,0.12)" />
    </svg>
  )
}

export function NairaChip() {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 8px', borderRadius: 20, background: 'rgba(0,135,81,0.10)', color: '#00693F', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
      <NgFlag size={20} /> Naira · NGN
    </div>
  )
}
