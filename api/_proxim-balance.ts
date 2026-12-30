/**
 * api/_proxim-balance.ts - reads Proxim's hybrid balance reply (held fiat pockets + on-chain USDC).
 * Shape (Proxim docs, GET /wallets/:id/balance): { totalUsd, totalNgn, onchainUsdc, fiatHoldingUsd, nairaVaBalanceNgn,
 * fiatBalances: [{ currency, available, pending, accountType, accountRail }], settlementModel }.
 */
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The fiat currencies Proxim holds balances and statements for. Anything else (for example the on-chain dollar coin) is never asked for as a statement. */
export const FIAT_CODES = new Set(['USD', 'GBP', 'EUR', 'CAD', 'NGN', 'AED', 'KES', 'GHS', 'TZS', 'MXN'])

/** An account status that means the account cannot be used right now. A status Proxim does not send, or one that reads as live, counts as active. */
const INACTIVE_STATUS = /pend|clos|inactive|suspend|frozen|reject|declin|fail|disabled|cancel|terminat|expired|blocked/i

/**
 * The currencies whose statements may be asked for: only bank accounts Proxim lists as active right now (GET /global/accounts), one entry per currency.
 * A statement for any other currency (a closed or pending account, or one the person never had) is refused by Proxim, so it is never requested.
 */
export function statementCurrencies(accounts: ReadonlyArray<{ currency?: unknown; status?: unknown }> | null | undefined): string[] {
  const out: string[] = []
  for (const a of accounts ?? []) {
    const code = String(a?.currency ?? '').toUpperCase()
    if (!FIAT_CODES.has(code) || out.includes(code)) continue
    if (a?.status !== undefined && a?.status !== null && INACTIVE_STATUS.test(String(a.status))) continue
    out.push(code)
  }
  return out
}

/** One held-money conversion Proxim is still working on (`pendingConversions[]` in the balance reply). `actionNeeded` means the person must answer a compliance request first. */
export interface PendingConversion { currency: string; amountMajor?: number; amountUsd?: number; status: string; inReview: boolean; actionNeeded: boolean; rfiId?: string; rfiDueAt?: string; rfiDescription?: string }

/** Proxim's `pendingConversions[]`, cleaned. Anything that is not a list gives an empty one; text is trimmed and shortened. */
export function readPendingConversions(raw: unknown): PendingConversion[] {
  if (!Array.isArray(raw)) return []
  const out: PendingConversion[] = []
  const num = (v: unknown) => { const x = Number(v); return v !== null && v !== '' && Number.isFinite(x) ? x : undefined }
  const text = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim().slice(0, max) : undefined
  for (const e of raw.slice(0, 20)) {
    if (!isObj(e)) continue
    const currency = text(e.currency, 8)?.toUpperCase()
    if (!currency || !/^[A-Z]{3}$/.test(currency)) continue
    out.push({
      currency, amountMajor: num(e.amountMajor), amountUsd: num(e.amountUsd), status: text(e.status, 40) ?? 'pending',
      inReview: e.inReview === true, actionNeeded: e.actionNeeded === true,
      ...(text(e.rfiId, 80) ? { rfiId: text(e.rfiId, 80) } : {}), ...(text(e.rfiDueAt, 40) ? { rfiDueAt: text(e.rfiDueAt, 40) } : {}), ...(text(e.rfiDescription, 200) ? { rfiDescription: text(e.rfiDescription, 200) } : {}),
    })
  }
  return out
}

export interface FiatPocket { currency: string; available: number; pending: number; accountRail?: string; accountType?: string; /** Proxim's own dollar value of `available`, when it sends one. */ usdEquivalent?: number }
/** Every held-money pocket in Proxim's balance reply: `fiatBalances` is a list of { currency, available, pending, accountRail, accountType } (a map is read too). */
export function readFiatPockets(raw: unknown): FiatPocket[] {
  const out: FiatPocket[] = []
  const put = (code: unknown, v: unknown, extra: Record<string, unknown> = {}) => {
    const c = typeof code === 'string' ? code.trim().toUpperCase() : ''
    const o = isObj(v) ? v : null
    const available = Number(o ? o.available : v)
    const pending = Number(o?.pending ?? extra.pending ?? 0)
    if (!/^[A-Z]{3}$/.test(c) || !Number.isFinite(available) || available < 0) return
    const pocket: FiatPocket = { currency: c, available, pending: Number.isFinite(pending) && pending > 0 ? pending : 0 }
    const rail = o?.accountRail ?? extra.accountRail, type = o?.accountType ?? extra.accountType
    if (typeof rail === 'string' && rail) pocket.accountRail = rail.slice(0, 40)
    if (typeof type === 'string' && type) pocket.accountType = type.slice(0, 20)
    const rawUsd = o?.usdEquivalent ?? extra.usdEquivalent, usdEq = Number(rawUsd)
    if (rawUsd !== undefined && rawUsd !== null && rawUsd !== '' && Number.isFinite(usdEq) && usdEq >= 0) pocket.usdEquivalent = usdEq
    out.push(pocket)
  }
  if (Array.isArray(raw)) for (const e of raw) { if (isObj(e)) put(e.currency, e.available, e) }
  else if (isObj(raw)) for (const [k, v] of Object.entries(raw)) put(k, v)
  return out
}
/**
 * Keeps only the held-money pockets of one account scope ("personal" or "business"). Proxim tags each pocket with its account type.
 * A pocket with no tag is kept, so a reply that carries no tags is never emptied.
 */
export function scopePockets(raw: unknown, scope: 'personal' | 'business'): unknown {
  if (!Array.isArray(raw)) return raw
  return raw.filter(e => !isObj(e) || typeof e.accountType !== 'string' || !e.accountType.trim() || e.accountType.trim().toLowerCase() === scope)
}
/** What is held in each currency: the pockets of one currency add up (for example a naira account and a global naira account). */
export function readFiatBalances(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of readFiatPockets(raw)) out[p.currency] = Math.round(((out[p.currency] ?? 0) + p.available) * 1e8) / 1e8
  return out
}
/** Keeps only plain numbers, text and true/false from a reply object, a few levels deep, so nothing unexpected is passed on to the browser. */
export function plain(v: unknown, depth = 0): unknown {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v === 'string') return v.slice(0, 80)
  if (typeof v === 'boolean') return v
  if (depth >= 2 || !isObj(v)) return undefined
  const out: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v).slice(0, 12)) { const y = plain(x, depth + 1); if (y !== undefined) out[k.slice(0, 40)] = y }
  return out
}

export interface WalletTx { id: string; code: string; at: string; kind: 'credit' | 'debit'; amount: number; fee: number; status: string; note: string; from: string; /** Which account Proxim says the row belongs to, when it says. */ scope?: 'personal' | 'business' }
/**
 * Proxim's unified history (GET /wallets/:id/transactions: fiat deposits, naira account, payouts, cards, transfers). It lists the amount in the currency the
 * money was in (`sourceAmount` + `sourceCurrency`) next to the dollar value (`amountUsdc`, already exact to 18 places): the source amount is the one shown,
 * and the dollar value stands in only when no source is given. Rows that cannot be read as a dated, signed amount are dropped, never guessed.
 */
export function readWalletTransactions(raw: unknown): WalletTx[] {
  const list = Array.isArray(raw) ? raw : isObj(raw) ? [raw.transactions, raw.items, raw.data, raw.history].find(Array.isArray) ?? [] : []
  const out: WalletTx[] = []
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  for (const e of (list as unknown[]).slice(0, 200)) {
    if (!isObj(e)) continue
    const id = text(e.id) || text(e.transactionId) || text(e.reference) || text(e.txHash)
    const at = text(e.createdAt) || text(e.created_at) || text(e.date) || text(e.timestamp)
    const src = Number(e.sourceAmount), usd = Number(e.amountUsdc), plain = Number(e.amount)
    const useSource = Number.isFinite(src) && /^[A-Za-z]{3}$/.test(text(e.sourceCurrency))
    const amount = Math.abs(useSource ? src : Number.isFinite(usd) ? usd : plain)
    const code = useSource ? text(e.sourceCurrency).toUpperCase() : Number.isFinite(usd) ? 'USD' : text(e.currency).toUpperCase()
    const dir = `${text(e.direction)} ${text(e.type)} ${text(e.kind)}`.toLowerCase()
    // A naira account funding or settlement is money in, and a negative amount is money out. Anything still unclear is dropped, never guessed.
    // A deposit the receiving bank's fee swallowed (`deposit_fee_absorbed`) is money that never arrived: it is listed as a deposit that was not credited, never as a payment out (its name contains "fee").
    const absorbed = /absorb/.test(`${dir} ${text(e.status)}`.toLowerCase())
    const kind: 'credit' | 'debit' | null = absorbed ? 'credit' : /out|debit|payout|withdraw|offramp|sent|send|spend|card|fee/.test(dir) ? 'debit' : /in\b|credit|deposit|receiv|inbound|topup|refund|fund|settle|virtual|naira|va\b/.test(dir) ? 'credit' : plain < 0 ? 'debit' : null
    if (!id || !at || !Number.isFinite(Date.parse(at)) || !Number.isFinite(amount) || !/^[A-Z]{3}$/.test(code) || !kind) continue
    out.push({ id, code, at, kind, amount, fee: Math.abs(Number(e.fee)) || 0, status: absorbed ? 'not credited' : (text(e.status) || 'completed').toLowerCase(), note: text(e.narration) || text(e.description) || text(e.type), from: text(e.senderName) || text(e.counterpartyName) || text(e.counterparty) || text(e.merchant) || text(e.beneficiaryName) || text(e.recipientName) || text(e.receiverName) || text(e.accountName) || text(e.creditorName), ...(/^(personal|business)$/i.test(text(e.accountType) || text(e.account_type)) ? { scope: (text(e.accountType) || text(e.account_type)).toLowerCase() as 'personal' | 'business' } : {}) })
  }
  return out
}

/**
 * The dedicated naira account's own history (GET /naira/virtual-account/:id/transactions). Proxim's unified history can leave these deposits out, which is how a naira
 * deposit showed in the balance and nowhere in History. Rows have no direction word, so they are deposits unless they say otherwise; the currency is naira.
 */
export function readNairaVaTransactions(raw: unknown): WalletTx[] {
  const list = Array.isArray(raw) ? raw : isObj(raw) ? [raw.transactions, raw.items, raw.data, raw.history, raw.deposits].find(Array.isArray) ?? [] : []
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  const out: WalletTx[] = []
  for (const e of (list as unknown[]).slice(0, 100)) {
    if (!isObj(e)) continue
    const id = text(e.id) || text(e.transactionId) || text(e.reference) || text(e.sessionId) || text(e.sessionID)
    const at = text(e.createdAt) || text(e.created_at) || text(e.paidAt) || text(e.settledAt) || text(e.time) || text(e.date) || text(e.timestamp)
    // A naira deposit that Proxim already turned into USDC names the naira side as its source (`sourceCurrency` NGN, `sourceAmount`), so it stays in History as naira.
    const fromNgn = text(e.sourceCurrency).toUpperCase() === 'NGN'
    const amount = Math.abs(Number(fromNgn ? e.amountNgn ?? e.sourceAmount : e.amountNgn ?? e.amount ?? e.sourceAmount))
    const dir = `${text(e.direction)} ${text(e.type)} ${text(e.kind)}`.toLowerCase()
    const kind: 'credit' | 'debit' = /out|debit|payout|withdraw|sent|send|spend|fee/.test(dir) ? 'debit' : 'credit'
    const cur = text(e.currency || e.sourceCurrency).toUpperCase()
    if (!id || !at || !Number.isFinite(Date.parse(at)) || !Number.isFinite(amount) || amount <= 0 || (cur && cur !== 'NGN' && !fromNgn)) continue
    // The other side of a row is an object ({ accountName, bankName }) on the naira account's own history.
    const cp = isObj(e.counterparty) ? e.counterparty : null
    out.push({
      id, code: 'NGN', at, kind, amount, fee: Math.abs(Number(e.fee)) || 0, status: (text(e.status) || 'completed').toLowerCase(),
      note: text(e.narration) || text(e.description) || (kind === 'credit' ? 'Naira deposit' : 'Naira payout'),
      from: text(e.senderName) || text(e.sender_name) || (cp ? text(cp.accountName) || text(cp.name) || text(cp.bankName) : text(e.counterparty)) || text(e.payerName) || '',
    })
  }
  return out
}

export interface CardRow { /** Set when the card sits under the developer's own account ("me"), so card actions name that account. */ owner?: string; cardId: string; cardName?: string; cardholderName?: string; cardType?: string; last4?: string; status?: string; availableUsd?: number }
/**
 * The cards in Proxim's list reply (GET /global/cards/:userId). The list may sit under `cards`, `items`, `data` or `virtualCards` (or be the reply itself), and a card
 * may name its id `cardId`, `id` or `card_id`, so a card made and funded never goes missing from the screen because of a spelling.
 */
export function readCards(raw: unknown): CardRow[] {
  const inner = isObj(raw) && isObj(raw.data) && !Array.isArray(raw.data) ? raw.data : raw
  const list = Array.isArray(inner) ? inner : isObj(inner) ? [inner.cards, inner.virtualCards, inner.virtual_cards, inner.items, inner.data, inner.results].find(Array.isArray) ?? [] : []
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  const out: CardRow[] = []
  for (const e of (list as unknown[]).slice(0, 50)) {
    if (!isObj(e)) continue
    const cardId = text(e.cardId) || text(e.card_id) || text(e.id)
    if (!cardId) continue
    const bal = [e.availableUsd, e.available_usd, e.balanceUsd, e.balance_usd, e.availableBalance, e.balance, e.available].map(Number).find(n => Number.isFinite(n))
    const row: CardRow = { cardId }
    const name = text(e.cardName) || text(e.card_name) || text(e.name), holder = text(e.cardholderName) || text(e.cardholder_name) || text(e.holderName)
    const type = text(e.cardType) || text(e.card_type) || text(e.type), last4 = (text(e.last4) || text(e.last_four) || text(e.lastFour) || text(e.cardLast4)).slice(-4), status = text(e.status)
    if (name) row.cardName = name.slice(0, 60)
    if (holder) row.cardholderName = holder.slice(0, 60)
    if (type) row.cardType = type.toLowerCase().slice(0, 20)
    if (last4) row.last4 = last4
    if (status) row.status = status.toLowerCase().slice(0, 30)
    if (bal !== undefined) row.availableUsd = bal
    out.push(row)
  }
  return out
}

/**
 * Cards named in Proxim's unified history (the card issue and top-up rows carry a card id), for when the card list itself comes back empty.
 * Each card appears once, newest first.
 */
export function cardsFromHistory(raw: unknown): CardRow[] {
  const inner = isObj(raw) && isObj(raw.data) && !Array.isArray(raw.data) ? raw.data : raw
  const list = Array.isArray(inner) ? inner : isObj(inner) ? [inner.transactions, inner.items, inner.data, inner.results].find(Array.isArray) ?? [] : []
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  const seen = new Set<string>()
  const out: CardRow[] = []
  for (const e of (list as unknown[]).slice(0, 200)) {
    if (!isObj(e)) continue
    const meta = isObj(e.metadata) ? e.metadata : {}, card = isObj(e.card) ? e.card : {}
    const cardId = text(e.cardId) || text(e.card_id) || text(card.cardId) || text(card.id) || text(meta.cardId)
    if (!cardId || seen.has(cardId)) continue
    seen.add(cardId)
    const row: CardRow = { cardId, status: 'active' }
    const last4 = (text(e.last4) || text(card.last4) || text(meta.last4)).slice(-4)
    if (last4) row.last4 = last4
    out.push(row)
  }
  return out
}

/** The registered name on a Proxim identity-check reply (first and last name, or a full or legal name), or '' when there is none. */
export function readHolderName(raw: unknown): string {
  const root = isObj(raw) ? raw : {}
  const e = [root.kyc, root.profile, root.data, root.customer].find(isObj) ?? root
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const first = text(e.firstName) || text(e.first_name) || text(root.firstName), last = text(e.lastName) || text(e.last_name) || text(root.lastName)
  const name = [first, last].filter(Boolean).join(' ') || text(e.fullName) || text(e.full_name) || text(e.legalName) || text(e.name)
  return name.replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 40).toUpperCase()
}

/**
 * The id of the card in Proxim's issue reply, wherever it sits: `cardId`, `card.cardId`, `card.id`, `data.cardId`, a card object under another name, or a bare `id`.
 * Looks two levels down and prefers a key called cardId.
 */
export function findCardId(raw: unknown): string {
  const ok = (v: unknown): string => (typeof v === 'string' && /^[A-Za-z0-9_-]{4,128}$/.test(v) ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  const walk = (o: unknown, depth: number): string => {
    if (!isObj(o) || depth > 2) return ''
    for (const k of ['cardId', 'card_id']) { const v = ok(o[k]); if (v) return v }
    for (const v of Object.values(o)) if (isObj(v)) { const r = walk(v, depth + 1); if (r) return r }
    for (const k of ['id']) { const v = ok(o[k]); if (v && depth > 0) return v }
    return ''
  }
  const deep = walk(raw, 0)
  if (deep) return deep
  return isObj(raw) ? ok(raw.id) : ''
}

export interface CardSecrets { cardId?: string; number?: string; cvv?: string; expirationMonth?: string; expirationYear?: string; cardholderName?: string; billing?: { line1?: string; city?: string; state?: string; postalCode?: string; country?: string } }
/** The card number, CVV and expiry from Proxim's reveal reply, under whichever names it uses (a `card` object, `details`, or the reply itself). Never stored or logged. */
export function readCardSecrets(raw: unknown): CardSecrets {
  const root = isObj(raw) ? raw : {}
  const e = [root.card, root.details, root.data].find(isObj) ?? root
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  const out: CardSecrets = {}
  const number = (text(e.number) || text(e.pan) || text(e.cardNumber) || text(e.card_number)).replace(/\s+/g, '')
  const cvv = text(e.cvv) || text(e.cvc) || text(e.securityCode) || text(e.security_code)
  let month = text(e.expirationMonth) || text(e.expiryMonth) || text(e.exp_month) || text(e.expMonth)
  let year = text(e.expirationYear) || text(e.expiryYear) || text(e.exp_year) || text(e.expYear)
  const combined = text(e.expiry) || text(e.expiration) || text(e.expiryDate) || text(e.expirationDate)
  const m = /^(\d{1,2})\s*[/-]\s*(\d{2,4})$/.exec(combined)
  if (m && (!month || !year)) { month = m[1]; year = m[2] }
  if (number) out.number = number
  if (cvv) out.cvv = cvv
  if (month) out.expirationMonth = month.padStart(2, '0')
  if (year) out.expirationYear = year
  const holder = text(e.cardholderName) || text(e.cardholder_name) || text(e.holderName) || text(e.name)
  if (holder) out.cardholderName = holder.slice(0, 60)
  const b = [e.billing, e.billingAddress, e.billing_address].find(isObj)
  if (b) out.billing = { line1: text(b.line1) || text(b.street) || text(b.address1), city: text(b.city), state: text(b.state), postalCode: text(b.postalCode) || text(b.postal_code) || text(b.zip), country: text(b.country) }
  return out
}

/** One card transaction in the shape the card screens show. */
export interface CardTxOut {
  id: string
  merchant?: string
  /** The dollar amount, always positive. Missing when the card moved money in another currency and Proxim gave no dollar figure. */
  amountUsd?: number
  /** The amount in the currency it was made in, when that is not dollars. */
  amount?: number
  currency?: string
  /** One word: completed, pending, declined, failed, reversed, refunded or cancelled. */
  status: string
  createdAt?: string
  /** What it was: a purchase, a refund, a top-up, a withdrawal from the card, or a fee. */
  kind: 'purchase' | 'refund' | 'topup' | 'withdraw' | 'fee'
  /** '+' when money came onto the card, '-' when it went off. */
  sign: '+' | '-'
  /** Why a payment was refused, in Proxim's words, when it says. */
  reason?: string
}

const STATUS_WORDS: Array<[RegExp, string]> = [
  [/declin|reject|den(y|ied)/, 'declined'], [/revers/, 'reversed'], [/refund/, 'refunded'], [/cancel|void/, 'cancelled'], [/expire/, 'expired'],
  [/fail|error/, 'failed'], [/pend|auth|process|initiat|queue|await|hold|review|submitted/, 'pending'],
]
const cardStatus = (...parts: string[]): string => {
  const s = parts.join(' ').toLowerCase()
  for (const [re, word] of STATUS_WORDS) if (re.test(s)) return word
  return 'completed'
}

/**
 * Proxim's card transactions (GET /global/cards/:cardId/transactions). The reply is the bank ledger: `_id`, `amount` in the smallest unit (100 is $1.00),
 * `created` in milliseconds, `status` and `sub_status`, `status_reason`, `type` (outflow or inflow), `payment_type` and who it was paid to (`recipient.name`).
 * A simpler shape with `amountUsd`, `merchant` and `createdAt` is read too. Rows that cannot be read as an amount and a date are left out, never guessed.
 */
export function readCardTransactions(raw: unknown): CardTxOut[] {
  const list = Array.isArray(raw) ? raw : isObj(raw) ? [raw.transactions, raw.items, raw.data, raw.history].find(Array.isArray) ?? [] : []
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  const out: CardTxOut[] = []
  for (const e of (list as unknown[]).slice(0, 100)) {
    if (!isObj(e)) continue
    const ledger = e._id !== undefined || e.unique_reference !== undefined || e.payment_type !== undefined
    const id = text(e._id) || text(e.id) || text(e.transactionId) || text(e.unique_reference)
    const created = Number(e.created ?? e.createdAt ?? e.timestamp)
    const iso = Number.isFinite(created) && created > 1e11 ? new Date(created).toISOString() : text(e.createdAt) || text(e.date)
    if (!id || !iso || !Number.isFinite(Date.parse(iso))) continue
    const meta = isObj(e.meta) ? e.meta : {}
    const currency = text(e.currency).toUpperCase()
    const minor = ledger ? Math.abs(Number(e.amount)) / 100 : Math.abs(Number(e.amount))
    const usdDirect = Math.abs(Number(e.amountUsd))
    const debitUsd = text(meta.debit_currency).toUpperCase() === 'USD' && Number(meta.debit_amount) > 0 ? Number(meta.debit_amount) / 100 : NaN
    const amountUsd = Number.isFinite(usdDirect) && usdDirect > 0 ? usdDirect : (!currency || currency === 'USD') && Number.isFinite(minor) ? minor : Number.isFinite(debitUsd) ? debitUsd : undefined
    if (amountUsd === undefined && !Number.isFinite(minor)) continue
    const words = `${text(e.type)} ${text(e.payment_type)} ${text(e.narration)} ${text(e.description)}`.toLowerCase()
    const inflow = /inflow|credit|in\b/.test(`${text(e.type)} ${text(e.direction)}`.toLowerCase()) && !/card-debit/.test(words)
    const kind: CardTxOut['kind'] = /refund|revers/.test(words) && inflow ? 'refund' : /unload|withdraw/.test(words) ? 'withdraw' : /\bfee\b/.test(words) ? 'fee' : inflow ? 'topup' : 'purchase'
    const recipient = isObj(e.recipient) ? text(e.recipient.name) : ''
    const reason = text(e.status_reason) || text(e.reason)
    const status = cardStatus(text(e.status), text(e.sub_status), text(e.aml_status) === 'rejected' ? 'rejected' : '')
    out.push({
      id, createdAt: iso, status, kind, sign: inflow ? '+' : '-',
      ...(recipient || text(e.merchant) ? { merchant: recipient || text(e.merchant) } : {}),
      ...(amountUsd !== undefined ? { amountUsd } : {}),
      ...(currency && currency !== 'USD' && Number.isFinite(minor) ? { amount: minor, currency } : {}),
      ...(reason && status !== 'completed' ? { reason: reason.slice(0, 140) } : {}),
    })
  }
  return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
}

/**
 * Earlier card top-ups and the card being made, from Proxim's own history (`card_load` rows: "Issued virtual card: NAME", "Topped up card: NAME"),
 * for a card that was used before Nαn kept its own card history. The rows carry no card id, so the caller only asks when the person has one card.
 * A row Nαn already logged (same amount within 15 minutes) is skipped, so nothing shows twice.
 */
export function cardLoadEntries(raw: unknown, existing: Array<{ amountUsd: number; at: string }>, kind?: string): Array<{ id: string; type: 'issue' | 'topup'; amountUsd: number; at: string; status?: 'pending' | 'failed' }> {
  const inner = isObj(raw) && isObj(raw.data) && !Array.isArray(raw.data) ? raw.data : raw
  const list = Array.isArray(inner) ? inner : isObj(inner) ? [inner.transactions, inner.items, inner.data].find(Array.isArray) ?? [] : []
  const out: Array<{ id: string; type: 'issue' | 'topup'; amountUsd: number; at: string; status?: 'pending' | 'failed' }> = []
  for (const e of (list as unknown[]).slice(0, 200)) {
    if (!isObj(e) || String(e.type) !== 'card_load') continue
    if (kind && typeof e.accountType === 'string' && e.accountType !== 'all' && e.accountType !== kind) continue
    const amountUsd = Math.round(Math.abs(Number(e.amountUsdc ?? e.amountUsd)) * 100) / 100
    const raw = String(e.createdAt ?? '')
    const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(raw) ? raw : `${raw.replace(' ', 'T')}Z`)
    if (!(amountUsd > 0) || !Number.isFinite(t)) continue
    if (existing.some(x => Math.abs(x.amountUsd - amountUsd) < 0.02 && Math.abs(Date.parse(x.at) - t) < 15 * 60_000)) continue
    const word = cardStatus(String(e.status ?? ''))
    if (word === 'completed' || word === 'pending' || word === 'declined' || word === 'failed' || word === 'cancelled') {
      out.push({ id: `h_${String(e.id ?? t).slice(0, 30)}`, type: /issue/i.test(String(e.narration)) ? 'issue' : 'topup', amountUsd, at: new Date(t).toISOString(), ...(word === 'pending' ? { status: 'pending' as const } : word === 'completed' ? {} : { status: 'failed' as const }) })
    }
  }
  return out
}
