/** Virtual card tab: the card, its number, the action buttons, and the card wallet. */
import { useCallback, useEffect, useRef, useState, type ElementType } from 'react'
import { ArrowDownToLine, CircleDollarSign, CirclePlus, Copy, CreditCard, EyeOff, Plus, ReceiptText, Snowflake, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { callCustomer, CustomerError, money, type CardDetails, type VirtualCard } from '../../lib/proxim-customer'
import { useAppStore } from '../../store/appStore'
import { GlobalAccounts } from './GlobalAccounts'
import { CardVisual } from './CardVisual'
import { ChangePinSheet } from './ChangePin'
import { LinkCardSheet } from './LinkCard'
import { CloseSheet, DetailsSheet, HistorySheet, TopUpSheet, UnloadSheet } from './CardSheets'
import { Sheet } from './Sheet'
import { FundSheet, NewCardSheet } from './WalletSheets'
import { DevicesList } from './DevicesList'
import { Err, F, T2, TEXT, errText } from './ui'
import type { CardPinMode } from './PinInput'

type Open = null | 'details' | 'topup' | 'unload' | 'history' | 'close' | 'new' | 'fund' | 'pin' | 'link'
const TITLES: Record<Exclude<Open, null>, string> = { details: 'Card details', topup: 'Top up', unload: 'Withdraw from card', history: 'Transactions', close: 'Close card', new: 'New card', fund: 'Add money', pin: 'Change PIN', link: 'Add a card' }

function Action({ Icon, label, onClick, disabled, accent }: { Icon: ElementType; label: string; onClick: () => void; disabled?: boolean; accent?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '4px 2px', border: 'none', background: 'transparent', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1, fontFamily: F }}>
      <span style={{ width: 42, height: 42, borderRadius: 21, background: accent ? 'var(--nan-blue)' : 'var(--nan-surface2)', color: accent ? '#fff' : 'var(--nan-blue)', border: '1px solid var(--nan-bdr)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={19} strokeWidth={1.9} /></span>
      <span style={{ fontSize: 11.5, color: T2, textAlign: 'center', lineHeight: 1.2 }}>{label}</span>
    </button>
  )
}

export function CardsTab({ address, arc }: { address: string; arc: string }) {
  const [balance, setBalance] = useState<number | null>(null)
  const [cards, setCards] = useState<VirtualCard[] | null>(null)
  const [index, setIndex] = useState(0)
  /** Which PIN card actions need: the owner's four-digit Proxim PIN, or none for a customer wallet. Until it is known, none is asked for. */
  const [pinMode, setPinMode] = useState<CardPinMode>('none')
  /** True once the wallet has a NAN PIN on record, so changing it asks for the current one. */
  const [hasPin, setHasPin] = useState(false)
  const [error, setError] = useState('')
  /** What was tried when no card was found, so a missing card can be traced. */
  const [note, setNote] = useState('')
  /** The registered name, for the card face. */
  const [holder, setHolder] = useState('')
  /** Cards need the person's own identity check first. */
  const [needsVerify, setNeedsVerify] = useState(false)
  const [open, setOpen] = useState<Open>(null)
  /** The card whose details are showing on its face, after the PIN. Kept in memory only and hidden again after a minute. */
  const [shown, setShown] = useState<CardDetails | null>(null)
  const displayName = useAppStore(s => s.profile.displayName)
  const [busy, setBusy] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  const load = useCallback(async (): Promise<VirtualCard[]> => {
    const readBalance = (left: number): void => { callCustomer<{ arcUsdc: number }>(address, 'balance').then(r => setBalance(r.arcUsdc)).catch(() => { if (left > 0) setTimeout(() => readBalance(left - 1), 2500); else setBalance(null) }) }
    readBalance(1)
    try { const r = await callCustomer<{ cards?: VirtualCard[]; note?: string; holder?: string; pinMode?: CardPinMode; hasPin?: boolean }>(address, 'cards'); const l = r.cards ?? []; setNote(l.length ? '' : r.note ?? ''); setHolder(r.holder ?? ''); setPinMode(r.pinMode === 'owner' ? 'owner' : 'none'); setHasPin(r.hasPin === true); setCards(l); setError(''); setNeedsVerify(false); return l } catch (e) {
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
  const done = () => { setOpen(null); void load() }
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

  return (
    <div>
      {error && <Err text={error} />}
      {!error && !needsVerify && cards !== null && cards.length === 0 && note && <div style={{ fontSize: 12, color: T2, textAlign: 'center', margin: '0 0 8px', wordBreak: 'break-word' }}><b style={{ color: TEXT }}>No card on this account yet.</b> Tap New card to make one.<div style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>{note}</div><button onClick={() => setOpen('link')} style={{ marginTop: 6, background: 'none', border: 'none', padding: 0, color: 'var(--nan-blue)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: F }}>Add a card you already have</button></div>}
      {needsVerify && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Verify your identity to get a card</div>
          <GlobalAccounts address={address} onChanged={() => void load()} />
        </div>
      )}

      {/* The card */}
      {list.length > 0 ? (
        <div ref={scroller} onScroll={onScroll} style={{ display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', gap: 16, margin: '0 -8px', padding: '2px 8px 8px' }}>
          {list.map(c => (
            <div key={c.cardId} style={{ flex: '0 0 100%', scrollSnapAlign: 'center' }}><div style={{ maxWidth: 300, margin: '0 auto' }}><CardVisual single={c.cardType === 'disposable'} frozen={frozen(c)} holder={holderOf(c)} last4={c.last4} available={typeof c.availableUsd === 'number' ? c.availableUsd : undefined} reveal={faceOf(c)} /></div></div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '2px 0 8px' }}><div style={{ maxWidth: 320, margin: '0 auto' }}><CardVisual muted holder={holderOf()} /></div></div>
      )}
      {list.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 8 }}>
          {list.map((c, i) => <span key={c.cardId} style={{ width: 6, height: 6, borderRadius: 3, background: i === index ? 'var(--nan-blue)' : 'var(--nan-bdr)' }} />)}
        </div>
      )}

      {card ? (
        shown && shown.cardId === card.cardId ? (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, margin: '2px 0 10px', flexWrap: 'wrap' }}>
            {([[Copy, 'Number', () => copy(shown.number, 'Card number')], [Copy, 'CVV', () => copy(shown.cvv, 'CVV')], [EyeOff, 'Hide', () => setShown(null)]] as const).map(([Icon, label, fn]) => (
              <button key={label} onClick={fn} style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 14px', borderRadius: 18, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: TEXT, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}><Icon size={14} />{label}</button>
            ))}
          </div>
        ) : (
          <div style={{ textAlign: 'center', fontSize: 13, color: T2, margin: '2px 0 10px', fontFamily: F }}>{money(card.availableUsd)} available{card.cardName ? ` · ${card.cardName}` : ''}</div>
        )
      ) : null}

      {/* Actions */}
      <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 22, padding: '8px 4px 6px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', rowGap: 4, marginBottom: 10 }}>
        {/* Each button does its own job. Without a card, only "New card" is available. */}
        <Action Icon={CreditCard} label="Details" onClick={() => setOpen('details')} disabled={!card} />
        <Action Icon={Plus} label="Top up" onClick={() => setOpen('topup')} disabled={!card} />
        <Action Icon={ArrowDownToLine} label="Withdraw" onClick={() => setOpen('unload')} disabled={!card} />
        <Action Icon={Snowflake} label={frozen(card) ? 'Unfreeze' : 'Freeze'} onClick={() => void toggleFreeze()} disabled={!card || busy} />
        <Action Icon={ReceiptText} label="Transactions" onClick={() => setOpen('history')} disabled={!card} />
        <Action Icon={Trash2} label="Close card" onClick={() => setOpen('close')} disabled={!card} />
        <Action Icon={CirclePlus} label="New card" onClick={newCard} accent={cards !== null && list.length === 0} />
      </div>

      {/* Card wallet */}
      <button onClick={() => setOpen('fund')} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 20, border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: F, color: '#fff', background: 'linear-gradient(120deg, #0B4FE0 0%, #0B4FE0 55%, #3E78F0 100%)' }}>
        <span style={{ width: 38, height: 38, borderRadius: 19, background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><CircleDollarSign size={21} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13, opacity: 0.85 }}>Card wallet</span>
          <span style={{ display: 'block', fontSize: 20, fontWeight: 600 }}>{balance === null ? '-' : money(balance)}</span>
        </span>
        <span style={{ fontSize: 13, fontWeight: 600, background: '#000', borderRadius: 999, padding: '8px 14px' }}>Add money</span>
      </button>

      {pinMode === 'none' && cards !== null && !needsVerify && (
        <button onClick={() => setOpen('pin')} style={{ width: '100%', minHeight: 46, marginTop: 12, borderRadius: 16, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: TEXT, fontFamily: F, fontSize: 14.5, fontWeight: 600, cursor: 'pointer' }}>Change PIN</button>
      )}

      <DevicesList address={address} />

      {open && (
        <Sheet title={TITLES[open]} onClose={() => setOpen(null)}>
          {open === 'details' && card && <DetailsSheet address={address} card={card} pinMode={pinMode} onReveal={d => { setShown({ ...d, cardId: card.cardId }); setOpen(null) }} />}
          {open === 'topup' && card && <TopUpSheet address={address} arc={arc} card={card} pinMode={pinMode} onDone={done} />}
          {open === 'unload' && card && <UnloadSheet address={address} card={card} pinMode={pinMode} onDone={done} />}
          {open === 'history' && card && <HistorySheet address={address} card={card} />}
          {open === 'close' && card && <CloseSheet address={address} card={card} onDone={() => { setIndex(0); done() }} />}
          {open === 'new' && <NewCardSheet address={address} arc={arc} pinMode={pinMode} onDone={madeCard} />}
          {open === 'link' && <LinkCardSheet address={address} onDone={() => { setOpen(null); void load() }} />}
          {open === 'pin' && <ChangePinSheet address={address} hasPin={hasPin} onDone={() => { setHasPin(true); setOpen(null) }} />}
          {open === 'fund' && <FundSheet arc={arc} onDone={() => { setOpen(null); setTimeout(() => { void load() }, 8000) }} />}
        </Sheet>
      )}
    </div>
  )
}
