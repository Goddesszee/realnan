/**
 * ShopPage: the public storefront a buyer opens from a shop link (?shop=...).
 * No NAN account needed to browse. Tapping Buy opens the safe checkout for that item, where the money is held
 * until the buyer confirms they got it.
 */
import { useMemo } from 'react'
import { ShieldCheck, ShoppingBag } from 'lucide-react'
import { NanLogo } from '../NanLogo'
import { SellerBadge } from '../safe/SellerBadge'
import { usePublicPage } from '../../hooks/usePublicPage'
import { useNanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { decodeShop, type ShopItem } from '../../lib/shop'
import { formatLocal, useFxRate } from '../../lib/display-currency'
import { escrowEnabled, saleUrl } from '../../lib/escrow'

export function ShopPage({ shop: payload }: { shop: string }) {
  usePublicPage()
  const C = useNanTheme()
  const shop = useMemo(() => decodeShop(payload), [payload])
  const perUsd = useFxRate('NGN')
  const bg = C.isDark ? C.bg : '#F1F4F9'

  const usdOf = (it: ShopItem): number | null => (it.c === 'USD' ? it.p : perUsd ? it.p / perUsd : null)
  const priceText = (it: ShopItem) => (it.c === 'NGN' ? `₦${Math.round(it.p).toLocaleString('en')}` : `$${it.p.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
  const subText = (it: ShopItem) => {
    const usd = usdOf(it)
    if (usd === null) return ''
    return it.c === 'NGN' ? `About $${usd.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : perUsd ? `About ${formatLocal(it.p, 'NGN', perUsd)}` : ''
  }

  /** The safe-checkout link for one item, or null while the naira rate is loading. */
  const buyHref = (it: ShopItem): string | null => {
    if (!shop) return null
    const usd = usdOf(it)
    if (usd === null) return null
    const cents = Math.round(usd * 100) / 100
    if (cents < 0.01) return null
    return saleUrl({ m: shop.m, a: cents.toFixed(2), d: it.n, ...(it.c === 'NGN' ? { n: it.p } : {}) })
  }

  return (
    <div style={{ minHeight: '100%', height: '100%', overflowY: 'auto', background: bg, fontFamily: F, WebkitOverflowScrolling: 'touch' }}>
      <div style={{ maxWidth: 480, margin: '0 auto', padding: '20px 16px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
          <NanLogo height={26} />
          <span style={{ fontSize: 12.5, color: C.t3 }}>Safe shop</span>
        </div>

        {!shop ? (
          <div style={{ ...cardBox(C), padding: 16, fontSize: 14, color: C.t2, lineHeight: 1.5 }}>This shop link looks incomplete. Ask the seller to send it again.</div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
              <span style={{ width: 44, height: 44, borderRadius: 14, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><ShoppingBag size={22} /></span>
              <div style={{ minWidth: 0 }}>
                <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: C.text, overflowWrap: 'anywhere' }}>{shop.t || 'Shop'}</h1>
                <div style={{ fontSize: 12.5, color: C.t3, marginTop: 2 }}>Seller {shortName(shop.m)}</div>
              </div>
            </div>
            <div style={{ marginBottom: 14 }}><SellerBadge C={C} merchant={shop.m} /></div>

            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, ...cardBox(C), padding: '12px 14px', marginBottom: 12, fontSize: 13, color: C.t2, lineHeight: 1.5 }}>
              <ShieldCheck size={18} color={C.green} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>When you buy, your money is held safely. The seller is paid only after you confirm you got your item.</span>
            </div>

            {!escrowEnabled && <div role="status" style={{ ...cardBox(C), marginBottom: 12, fontSize: 13.5, color: C.t2 }}>Safe payments are not switched on yet, so nothing can be bought right now.</div>}

            {shop.i.map((it, idx) => (
              <div key={idx} style={{ ...cardBox(C), padding: 14, marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15.5, fontWeight: 600, color: C.text, overflowWrap: 'anywhere' }}>{it.n}</div>
                    {it.d && <div style={{ fontSize: 13, color: C.t2, marginTop: 3, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{it.d}</div>}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 16, fontWeight: 700, color: C.text, fontVariantNumeric: 'tabular-nums' }}>{priceText(it)}</div>
                    <div style={{ fontSize: 12, color: C.t3, minHeight: 15 }}>{subText(it)}</div>
                  </div>
                </div>
                {(() => {
                  const href = escrowEnabled ? buyHref(it) : null
                  const style = { marginTop: 12, width: '100%', height: 44, borderRadius: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', fontFamily: F, fontSize: 14.5, fontWeight: 600, textDecoration: 'none', background: href ? C.blue : C.surf2, color: href ? '#fff' : C.t3 } as const
                  return href ? <a href={href} style={style}>Buy safely</a> : <div style={style}>{escrowEnabled ? 'Loading price…' : 'Not available yet'}</div>
                })()}
              </div>
            ))}
          </>
        )}

        <div style={{ marginTop: 20, textAlign: 'center', fontSize: 12.5, color: C.t3, lineHeight: 1.6 }}>
          Payments are held by NAN on Arc and released only when you confirm.
          <br />
          <a href="/" style={{ color: C.blue, fontWeight: 600, textDecoration: 'none' }}>Open the NAN app</a>
        </div>
      </div>
    </div>
  )
}
