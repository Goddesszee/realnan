/**
 * Shop links: a small storefront a seller can share. The catalog lives inside the link itself (name, items, prices),
 * so opening it needs no account and nothing is stored on a server. Payment always goes through a safe-payment link
 * to the seller's wallet, so a changed link can only ever pay the wallet written in it.
 */

export interface ShopItem {
  /** Item name. */
  n: string
  /** Price in the currency in `c`. */
  p: number
  /** NGN prices are converted to USDC at the live rate when the buyer taps Buy. */
  c: 'NGN' | 'USD'
  /** Short description. */
  d?: string
}

export interface Shop {
  /** Seller wallet. */
  m: string
  /** Shop name. */
  t: string
  i: ShopItem[]
}

export const MAX_SHOP_ITEMS = 20
const ADDR_RE = /^0x[0-9a-fA-F]{40}$/

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))

export const encodeShop = (s: Shop) => b64url(JSON.stringify(s))

export function decodeShop(payload: string): Shop | null {
  try {
    const o = JSON.parse(unb64url(payload)) as Partial<Shop>
    if (!o.m || !ADDR_RE.test(o.m) || !Array.isArray(o.i)) return null
    const items: ShopItem[] = []
    for (const raw of o.i.slice(0, MAX_SHOP_ITEMS)) {
      const it = raw as Partial<ShopItem>
      const p = Number(it.p)
      if (!it.n || !Number.isFinite(p) || p <= 0 || p > 1e9) continue
      items.push({ n: String(it.n).slice(0, 60), p, c: it.c === 'USD' ? 'USD' : 'NGN', ...(it.d ? { d: String(it.d).slice(0, 120) } : {}) })
    }
    if (items.length === 0) return null
    return { m: o.m, t: String(o.t ?? '').slice(0, 60), i: items }
  } catch { return null }
}

/** The public link a buyer opens to browse the shop. */
export const shopUrl = (s: Shop) => `${window.location.origin}/?shop=${encodeShop(s)}`

// ── The seller's draft, kept on this device ──
export interface ShopDraft { title: string; items: { n: string; p: string; c: 'NGN' | 'USD'; d: string }[] }
const draftKey = (a: string) => `nan_shop_draft_${a.toLowerCase()}`

export function loadDraft(address: string): ShopDraft {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(address)) ?? 'null') as ShopDraft | null
    if (d && Array.isArray(d.items)) return d
  } catch { /* fall through */ }
  return { title: '', items: [{ n: '', p: '', c: 'NGN', d: '' }] }
}

export function saveDraft(address: string, d: ShopDraft) {
  try { localStorage.setItem(draftKey(address), JSON.stringify(d)) } catch { /* ignore */ }
}
