/** Virtual card tab: the card, its number, the action buttons, and the card wallet. */
import { useCallback, useEffect, useRef, useState, type ElementType } from 'react'
import { ArrowLeftRight, Copy, CreditCard, EyeOff, Plus, ReceiptText, Settings2, Snowflake, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { callCustomer, CustomerError, money, type CardDetails, type CardTx, type VirtualCard } from '../../lib/proxim-customer'
import { useAppStore } from '../../store/appStore'
import { useAccountKind } from '../../hooks/useAccountKind'
import { GlobalAccounts } from './GlobalAccounts'
import { CardVisual } from './CardVisual'
import { ChangePinSheet } from './ChangePin'
import { LinkCardSheet } from './LinkCard'
import { CloseSheet, DetailsSheet, HistorySheet, TopUpSheet, TxRow, UnloadSheet } from './CardSheets'
import { Group, ListRow, MoveMenu, SectionTitle, SettingsMenu, Skeleton } from './CardParts'
import { Sheet } from './Sheet'
import { FundSheet, NewCardSheet } from './WalletSheets'
import { CARD_READY_USD, FundFirst } from './FundFirst'
import { DevicesList } from './DevicesList'
import { Err, F, T2, T3, TEXT, errText } from './ui'
import type { CardPinMode } from './PinInput'

type Open = null | 'details' | 'topup' | 'unload' | 'history' | 'close' | 'new' | 'fund' | 'pin' | 'link' | 'move' | 'settings'
const TITLES: Record<Exclude<Open, null>, string> = { details: 'Card details', topup: 'Top up', unload: 'Withdraw from card', history: 'Transactions', close: 'Close card', new: 'New card', fund: 'Add money to card wallet', pin: 'Change PIN', link: 'Add a card', move: 'Move money', settings: 'Card settings' }

/** One of the three main card actions: a big soft button with a blue icon circle. */
function Action({ Icon, label, onClick, disabled, active }: { Icon: ElementType; label: string; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="nan-home-hit"
      style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '14px 4px 12px', border: 'none', borderRadius: 20, background: 'var(--nan-surface)', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1, fontFamily: F, color: TEXT }}>
      <span aria-hidden style={{ width: 42, height: 42, borderRadius: 21, background: active ? 'var(--nan-blue)' : 'rgba(11,79,224,0.10)', color: active ? '#fff' : 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} strokeWidth={1.9} /></span>
      <span style={{ fontSize: 13, fontWeight: 500 }}>{label}</span>
    </button>
  )
}

export function CardsTab({ address, arc }: { address: string; arc: string }) {
  // The open workspace decides whose cards these are: every call below already goes to that account.
  const [workspace] = useAccountKind(address)
  const business = workspace === 'business'
  const [balance, setBalance] = useState<number | null>(null)
  const [cards, setCards] = useState<VirtualCard[] | null>(null)
  const [index, setIndex] = useState(0)
  /** Which PIN card actions need: the owner's four-digit Proxim PIN, or none for a customer wallet. Until it is known, none is asked for. */
  const [pinMode, setPinMode] = useState<CardPinMode>('none')
  /** True once the wallet has a NAN PIN on record, so changing it asks for the current one. */
  const [hasPin, setHasPin] = useState(false)
  const [error, setError] = useState('')
  /** What was tried when no card was found, so a missing card can be traced. */
  /** The registered name, for the card face. */
  const [holder, setHolder] = useState('')
  /** Cards need the person's own identity check first. */
  const [needsVerify, setNeedsVerify] = useState(false)
  /** The person's identity check for cards: read from Proxim, so an unverified person is asked to verify before anything else. */
  const [identity, setIdentity] = useState<'loading' | 'verified' | 'pending' | 'none' | 'unknown'>('loading')
  const [open, setOpen] = useState<Open>(null)
  /** The card whose details are showing on its face, after the PIN. Kept in memory only and hidden again after a minute. */
  const [shown, setShown] = useState<CardDetails | null>(null)
  const displayName = useAppStore(s => s.profile.displayName)
  const [busy, setBusy] = useState(false)
  /** True from the moment money was sent to the card wallet until it shows up (or a minute passes). */
  const [arriving, setArriving] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  /** The last few card payments, for the list on this page. Null while loading. */
  const [recent, setRecent] = useState<CardTx[] | null>(null)
  const [recentError, setRecentError] = useState(false)

  const checkIdentity = useCallback(() => {
    callCustomer<{ kyc?: { status?: string }; accounts?: unknown[] }>(address, 'global-status')
      .then(r => {
        const st = String(r.kyc?.status ?? 'none').toLowerCase()
        setIdentity(/approved|verified|active/.test(st) || (r.accounts ?? []).length > 0 ? 'verified' : /pending|review|submitted|progress/.test(st) ? 'pending' : 'none')
      })
      .catch(() => setIdentity('unknown'))
  }, [address])
  // A business is checked as a company by the server, so only a personal account is read here.
  useEffect(() => {
    if (business) return
    const t = setTimeout(checkIdentity, 0)
    return () => clearTimeout(t)
  }, [business, checkIdentity])

  const load = useCallback(async (): Promise<VirtualCard[]> => {
    const readBalance = (left: number): void => { callCustomer<{ arcUsdc: number }>(address, 'balance').then(r => setBalance(r.arcUsdc)).catch(() => { if (left > 0) setTimeout(() => readBalance(left - 1), 2500); else setBalance(null) }) }
    readBalance(1)
    try { const r = await callCustomer<{ cards?: VirtualCard[]; note?: string; holder?: string; pinMode?: CardPinMode; hasPin?: boolean }>(address, 'cards'); const l = r.cards ?? []; setHolder(r.holder ?? ''); setPinMode(r.pinMode === 'owner' ? 'owner' : 'none'); setHasPin(r.hasPin === true); setCards(l); setError(''); setNeedsVerify(false); return l } catch (e) {
      setCards([])
      if (e instanceof CustomerError && e.code === 'kyc_required') { setNeedsVerify(true); setError('') } else setError(errText(e))
      return []
    }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const list = cards ?? []
  const card = list[Math.min(index, Math.max(0, list.length - 1))]
  useEffect(() => { if (!shown) return; const t = setTimeout(() => setShown(null), 60_000); return () => clearTimeout(t) }, [shown])
  // Another card, or none, never shows the first card's number.
  useEffect(() => { const t = setTimeout(() => setShown(s => (s && s.cardId !== card?.cardId ? null : s)), 0); return () => clearTimeout(t) }, [card?.cardId])
  const holderOf = (c?: VirtualCard) => (c?.cardholderName || shown?.cardholderName || holder || displayName || '').trim()
  const faceOf = (c: VirtualCard) => (shown && shown.cardId === c.cardId ? { number: shown.number, cvv: shown.cvv, expiry: shown.expirationMonth && shown.expirationYear ? `${shown.expirationMonth}/${String(shown.expirationYear).slice(-2)}` : undefined } : null)
  const copy = (v: string | undefined, what: string) => { if (v) navigator.clipboard.writeText(v).then(() => toast.success(`${what} copied`), () => toast.error('Could not copy')) }
  const frozen = (c?: VirtualCard) => /block|freez|frozen/i.test(c?.status ?? '')
  const loadRecent = useCallback((cardId?: string) => {
    if (!cardId) { setRecent(null); return }
    setRecent(null); setRecentError(false)
    callCustomer<{ transactions?: CardTx[] }>(address, 'card-transactions', { cardId }).then(r => setRecent(r.transactions ?? [])).catch(() => { setRecent([]); setRecentError(true) })
  }, [address])
  const cardId = card?.cardId
  useEffect(() => { const t = setTimeout(() => loadRecent(cardId), 0); return () => clearTimeout(t) }, [cardId, loadRecent])
  const done = () => { setOpen(null); void load(); loadRecent(cardId) }
  /** A card was just made: show it (the new one is picked when it can be told apart), and open its details when asked. */
  const madeCard = (made?: { cardId?: string; showDetails?: boolean }) => {
    setOpen(null)
    void load().then(l => {
      const at = made?.cardId ? l.findIndex(c => c.cardId === made.cardId) : -1
      const pick = at >= 0 ? at : Math.max(0, l.length - 1)
      setIndex(pick)
      scroller.current?.scrollTo({ left: (scroller.current.clientWidth || 0) * pick })
      if (made?.showDetails && l.length) setOpen('details')
    })
  }
  /** A new card needs the identity check first: send the person there instead of showing a form that cannot work. */
  const newCard = () => { if (needsVerify) useAppStore.getState().setActiveView('verify'); else setOpen('new') }

  const toggleFreeze = async () => {
    if (!card) return
    setBusy(true); setError('')
    try { await callCustomer(address, frozen(card) ? 'card-unfreeze' : 'card-freeze', { cardId: card.cardId }); await load() } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  const onScroll = () => { const el = scroller.current; if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth)) }

  const loading = cards === null
  const isFrozen = frozen(card)
  const fundSub = 'Money here pays for new cards and top-ups. It is not what you can spend on a card. Add money first, then top up or create a card.'

  // Not verified yet: show the card and ask the person to verify to activate it. Anyone who already holds a card has passed the check.
  const unverified = !business && (identity === 'none' || identity === 'pending') && cards !== null && cards.length === 0
  if (needsVerify || unverified) {
    return (
      <div style={{ fontFamily: F }}>
        <div style={{ margin: '2px 2px 16px' }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15, color: TEXT }}>{business ? 'Business cards' : 'Cards'}</h1>
          <div style={{ fontSize: 14, color: T2, marginTop: 3 }}>{business ? 'Company spending · Mastercard' : 'Mastercard · Spend globally'}</div>
        </div>
        <div style={{ maxWidth: 280, margin: '0 auto 18px' }}><CardVisual muted holder={holderOf()} /></div>
        {error && <Err text={error} />}
        <div style={{ fontSize: 17, fontWeight: 600, color: TEXT, marginBottom: 4 }}>Verify your identity to activate your card</div>
        <div style={{ fontSize: 14, color: T2, lineHeight: 1.5, marginBottom: 14 }}>Your card is ready as soon as you verify. It takes a few minutes, and you only do it once.</div>
        <GlobalAccounts address={address} onChanged={() => { checkIdentity(); void load() }} />
      </div>
    )
  }

  return (
    <div style={{ fontFamily: F }}>
      {/* Header: the page title on the left, the one clear way to add a card on the right */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '2px 2px 16px' }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15, color: TEXT }}>{business ? 'Business cards' : 'Cards'}</h1>
          <div style={{ fontSize: 14, color: T2, marginTop: 3 }}>{business ? 'Company spending · Mastercard' : 'Mastercard · Spend globally'}</div>
        </div>
        <button onClick={newCard} disabled={loading} aria-label="Add card" className="nan-home-hit"
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexShrink: 0, height: 36, minHeight: 36, padding: '0 14px', borderRadius: 18, border: 'none', background: 'var(--nan-solid-bg, #0B0D12)', color: 'var(--nan-solid-fg, #fff)', fontFamily: F, fontSize: 13.5, fontWeight: 500, cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.5 : 1, WebkitTapHighlightColor: 'transparent' }}>
          <Plus size={15} strokeWidth={2.2} /> Add card
        </button>
      </div>

      {error && (
        <div>
          <Err text={error} />
          <button onClick={() => { setError(''); void load() }} className="nan-home-hit" style={{ margin: '-6px 0 14px', height: 36, padding: '0 16px', borderRadius: 18, border: '1px solid var(--nan-bdr2)', background: 'transparent', color: TEXT, fontFamily: F, fontSize: 13.5, fontWeight: 500, cursor: 'pointer' }}>Try again</button>
        </div>
      )}
      {needsVerify && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Verify your identity to get a card</div>
          <GlobalAccounts address={address} onChanged={() => void load()} />
        </div>
      )}

      {/* The card */}
      {loading ? (
        <div style={{ maxWidth: 280, margin: '0 auto' }}><Skeleton h={176} r={22} /></div>
      ) : list.length > 0 ? (
        <div ref={scroller} onScroll={onScroll} style={{ display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', gap: 16, margin: '0 -8px', padding: '2px 8px 8px' }}>
          {list.map(c => (
            <div key={c.cardId} style={{ flex: '0 0 100%', scrollSnapAlign: 'center' }}><div style={{ maxWidth: 280, margin: '0 auto' }}><CardVisual single={c.cardType === 'disposable'} frozen={frozen(c)} holder={holderOf(c)} last4={c.last4} available={typeof c.availableUsd === 'number' ? c.availableUsd : undefined} reveal={faceOf(c)} /></div></div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '2px 0 4px' }}>
          <div style={{ maxWidth: 280, margin: '0 auto' }}><CardVisual muted holder={holderOf()} /></div>
          {!needsVerify && <FundFirst balance={balance} arriving={arriving && (balance === null || balance < CARD_READY_USD)} onFund={() => setOpen('fund')} onCreate={newCard} onLink={() => setOpen('link')} />}
        </div>
      )}
      {list.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, margin: '2px 0 6px' }}>
          {list.map((c, i) => <span key={c.cardId} style={{ width: i === index ? 16 : 6, height: 6, borderRadius: 3, background: i === index ? 'var(--nan-blue)' : 'var(--nan-bdr2)', transition: 'width .2s' }} />)}
        </div>
      )}

      {card && (
        shown && shown.cardId === card.cardId ? (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, margin: '6px 0 4px', flexWrap: 'wrap' }}>
            {([[Copy, 'Number', () => copy(shown.number, 'Card number')], [Copy, 'CVV', () => copy(shown.cvv, 'CVV')], [EyeOff, 'Hide', () => setShown(null)]] as const).map(([Icon, label, fn]) => (
              <button key={label} onClick={fn} className="nan-home-hit" style={{ display: 'flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px', borderRadius: 18, border: 'none', background: 'var(--nan-surface)', color: TEXT, fontFamily: F, fontSize: 13, fontWeight: 500, cursor: 'pointer' }}><Icon size={14} />{label}</button>
            ))}
          </div>
        ) : card.cardName ? (
          <div style={{ textAlign: 'center', fontSize: 13, color: T3, margin: '4px 0 0' }}>{card.cardName}</div>
        ) : null
      )}

      {/* A frozen card says so plainly and offers the way back */}
      {card && isFrozen && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '14px 0 0', padding: '12px 14px', borderRadius: 18, background: 'rgba(11,79,224,0.08)' }}>
          <Snowflake size={20} color="var(--nan-blue)" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 1.4, color: TEXT }}><b style={{ fontWeight: 600 }}>This card is frozen.</b> Payments are paused until you unfreeze it.</div>
          <button onClick={() => void toggleFreeze()} disabled={busy} style={{ border: 'none', background: 'transparent', color: 'var(--nan-blue)', fontFamily: F, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>{busy ? '…' : 'Unfreeze'}</button>
        </div>
      )}

      {/* Main actions */}
      <div style={{ display: 'flex', gap: 10, margin: '16px 0 12px' }}>
        <Action Icon={CreditCard} label="Details" onClick={() => setOpen('details')} disabled={!card} />
        <Action Icon={Plus} label="Top up" onClick={() => setOpen('topup')} disabled={!card} />
        <Action Icon={Snowflake} label={isFrozen ? 'Unfreeze' : 'Freeze'} onClick={() => void toggleFreeze()} disabled={!card || busy} active={isFrozen} />
      </div>

      {/* The wallet that fills the cards, kept apart from what a card can spend */}
      {card && <div style={{ padding: 16, borderRadius: 22, background: 'var(--nan-surface)', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span aria-hidden style={{ width: 42, height: 42, borderRadius: 21, background: 'rgba(11,79,224,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Wallet size={20} strokeWidth={1.9} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, color: T3 }}>Card funding wallet</div>
            {balance === null && !error ? <Skeleton w={90} h={24} r={8} style={{ marginTop: 3 }} /> : <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', color: TEXT, fontVariantNumeric: 'tabular-nums' }}>{balance === null ? 'Unavailable' : money(balance)}</div>}
          </div>
          <button onClick={() => setOpen('fund')} className="nan-home-hit" style={{ height: 40, padding: '0 16px', borderRadius: 20, border: 'none', background: 'var(--nan-solid-bg, #0B0D12)', color: 'var(--nan-solid-fg, #fff)', fontFamily: F, fontSize: 13.5, fontWeight: 500, cursor: 'pointer', flexShrink: 0 }}>Add money</button>
        </div>
        <div style={{ marginTop: 12, fontSize: 12.5, lineHeight: 1.45, color: T3 }}>{fundSub}</div>
      </div>}

      {/* More */}
      <Group>
        <ListRow Icon={ReceiptText} title="Transactions" sub="Top-ups, withdrawals and spending" onClick={() => setOpen('history')} disabled={!card} />
        <ListRow Icon={ArrowLeftRight} title="Move money" sub={card?.availableUsd !== undefined ? `On the card ${money(card.availableUsd)} · withdraw up to ${money(card.availableUsd)}` : 'Top up or withdraw'} onClick={() => setOpen('move')} disabled={!card} />
        <ListRow Icon={Settings2} title="Card settings" sub="PIN, add a card, close card" onClick={() => setOpen('settings')} disabled={loading} last />
      </Group>

      {/* Recent card payments */}
      <SectionTitle action={card && list.length > 0 ? <button onClick={() => setOpen('history')} style={{ border: 'none', background: 'none', padding: 0, color: 'var(--nan-blue)', fontFamily: F, fontSize: 13.5, fontWeight: 500, cursor: 'pointer' }}>Show all</button> : undefined} />
      {!card ? (
        <div style={{ padding: '22px 16px', borderRadius: 22, background: 'var(--nan-surface)', textAlign: 'center', fontSize: 13.5, color: T3 }}>{loading ? 'Loading…' : 'Add a card to see what you spend.'}</div>
      ) : recent === null ? (
        <Group>{[0, 1, 2].map(i => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px' }}><Skeleton w={38} h={38} r={19} /><div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}><Skeleton w="55%" h={13} /><Skeleton w="35%" h={11} /></div><Skeleton w={54} h={14} /></div>)}</Group>
      ) : recentError ? (
        <div style={{ padding: '18px 16px', borderRadius: 22, background: 'var(--nan-surface)', textAlign: 'center', fontSize: 13.5, color: T2 }}>
          Could not load your card transactions.
          <div><button onClick={() => loadRecent(cardId)} style={{ marginTop: 8, border: 'none', background: 'none', color: 'var(--nan-blue)', fontFamily: F, fontSize: 13.5, fontWeight: 500, cursor: 'pointer' }}>Try again</button></div>
        </div>
      ) : recent.length === 0 ? (
        <div style={{ padding: '24px 16px', borderRadius: 22, background: 'var(--nan-surface)', textAlign: 'center' }}>
          <div style={{ fontSize: 14.5, fontWeight: 500, color: TEXT }}>No card payments yet</div>
          <div style={{ fontSize: 13, color: T3, marginTop: 3 }}>Your purchases will show up here.</div>
        </div>
      ) : (
        <Group>{recent.slice(0, 5).map(t => <TxRow key={t.id} t={t} />)}</Group>
      )}

      <DevicesList address={address} />

      {open && (
        <Sheet title={TITLES[open]} onClose={() => setOpen(null)}>
          {open === 'details' && card && <DetailsSheet address={address} card={card} pinMode={pinMode} onReveal={d => { setShown({ ...d, cardId: card.cardId }); setOpen(null) }} />}
          {open === 'topup' && card && <TopUpSheet address={address} arc={arc} card={card} pinMode={pinMode} onDone={done} />}
          {open === 'unload' && card && <UnloadSheet address={address} card={card} pinMode={pinMode} onDone={done} />}
          {open === 'history' && card && <HistorySheet address={address} card={card} />}
          {open === 'move' && card && <MoveMenu onTopUp={() => setOpen('topup')} onWithdraw={() => setOpen('unload')} />}
          {open === 'settings' && <SettingsMenu canChangePin={pinMode === 'none' && cards !== null && !needsVerify} canClose={!!card} onPin={() => setOpen('pin')} onLink={() => setOpen('link')} onClose={() => setOpen('close')} />}
          {open === 'close' && card && <CloseSheet address={address} card={card} onCancel={() => setOpen(null)} onDone={() => { setIndex(0); done() }} />}
          {open === 'new' && <NewCardSheet address={address} arc={arc} pinMode={pinMode} onDone={madeCard} />}
          {open === 'link' && <LinkCardSheet address={address} onDone={() => { setOpen(null); void load() }} />}
          {open === 'pin' && <ChangePinSheet address={address} hasPin={hasPin} onDone={() => { setHasPin(true); setOpen(null) }} />}
          {open === 'fund' && <FundSheet arc={arc} onDone={() => { setOpen(null); setArriving(true); for (const ms of [4000, 9000, 16000, 26000]) setTimeout(() => { void load() }, ms); setTimeout(() => setArriving(false), 60_000) }} />}
        </Sheet>
      )}
    </div>
  )
}
