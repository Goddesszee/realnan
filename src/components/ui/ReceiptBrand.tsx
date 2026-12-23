import { NanLogo } from '../NanLogo'

/** The NAN logo and name at the top of a receipt, with an optional label on the right. */
export function ReceiptBrand({ label }: { label?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
        <NanLogo height={34} />
        <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: 'var(--nan-text)' }}>Nαn</span>
      </span>
      {label && <span style={{ fontSize: 13, color: 'var(--nan-text2)' }}>{label}</span>}
    </div>
  )
}
