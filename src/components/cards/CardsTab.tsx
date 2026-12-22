/** Virtual card tab: the card, its number, the action buttons, and the card wallet. */
import { useCallback, useEffect, useRef, useState, type ElementType } from 'react'
import { ArrowDownToLine, ChevronRight, CircleDollarSign, CirclePlus, CreditCard, Plus, ReceiptText, Snowflake, Trash2 } from 'lucide-react'
import { callCustomer, CustomerError, money, type VirtualCard } from '../../lib/proxim-customer'
import { useAppStore } from '../../store/appStore'
import { GlobalAccounts } from './GlobalAccounts'
import { CardVisual } from './CardVisual'
import { CloseSheet, DetailsSheet, HistorySheet, TopUpSheet, UnloadSheet } from './CardSheets'
import { Sheet } from './Sheet'
import { FundSheet, NewCardSheet } from './WalletSheets'
import { DevicesList } from './DevicesList'
import { Err, F, MONO, T2, T3, TEXT, errText } from './ui'
import type { CardPinMode } from './PinInput'

type Open = null | 'details' | 'topup' | 'unload' | 'history' | 'close' | 'new' | 'fund'
const TITLES: Record<Exclude<Open, null>, string> = { details: 'Card details', topup: 'Top up', unload: 'Unload card', history: 'Transactions', close: 'Close card', new: 'New card', fund: 'Add money' }

function Action({ Icon, label, onClick, disabled }: { Icon: ElementType; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '4px 2px', border: 'none', background: 'transparent', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1, fontFamily: F }}>
      <span style={{ width: 46, height: 46, borderRadius: 23, background: 'var(--nan-surface2)', color: 'var(--nan-blue)', border: '1px solid var(--nan-bdr)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} strokeWidth={1.9} /></span>
      <span style={{ fontSize: 12.5, color: T2, textAlign: 'center', lineHeight: 1.2 }}>{label}</span>
    </button>
  )
}

export function CardsTab({ address, arc }: { address: string; arc: string }) {
  const [balance, setBalance] = useState<number | null>(null)
  const [cards, setCards] = useState<VirtualCard[] | null>(null)
  const [index, setIndex] = useState(0)
  /** Which PIN card actions need: the owner's four-digit Proxim PIN, or none for a customer wallet. Until it is known, none is asked for. */
  const [pinMode, setPinMode] = useState<CardPinMode>('none')
  const [error, setError] = useState('')
  /** Cards need the person's own identity check first. */
  const [needsVerify, setNeedsVerify] = useState(false)
  const [open, setOpen] = useState<Open>(null)
  const [busy, setBusy] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  const load = useCallback(async (): Promise<VirtualCard[]> => {
    callCustomer<{ arcUsdc: number }>(address, 'balance').then(r => setBalance(r.arcUsdc)).catch(() => setBalance(null))
    try { const r = await callCustomer<{ cards?: VirtualCard[]; pinMode?: CardPinMode }>(address, 'cards'); const l = r.cards ?? []; setPinMode(r.pinMode === 'owner' ? 'owner' : 'none'); setCards(l); setError(''); setNeedsVerify(false); return l } catch (e) {
      setCards([])
      if (e instanceof CustomerError && e.code === 'kyc_required') { setNeedsVerify(true); setError('') } else setError(errText(e))
      return []
    }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const list = cards ?? []
  const card = list[Math.min(index, Math.max(0, list.length - 1))]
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
      {needsVerify && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Verify your identity to get a card</div>
          <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>One quick check. After it is approved you can create your card here.</div>
          <GlobalAccounts address={address} onChanged={() => void load()} />
        </div>
      )}

      {/* The card */}
      {list.length > 0 ? (
        <div ref={scroller} onScroll={onScroll} style={{ display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', gap: 16, margin: '0 -8px', padding: '2px 8px 16px' }}>
          {list.map(c => (
            <div key={c.cardId} style={{ flex: '0 0 100%', scrollSnapAlign: 'center' }}><div style={{ maxWidth: 320, margin: '0 auto' }}><CardVisual single={c.cardType === 'disposable'} frozen={frozen(c)} /></div></div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '2px 0 8px' }}><div style={{ maxWidth: 320, margin: '0 auto' }}><CardVisual muted /></div></div>
      )}
      {list.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 8 }}>
          {list.map((c, i) => <span key={c.cardId} style={{ width: 6, height: 6, borderRadius: 3, background: i === index ? 'var(--nan-blue)' : 'var(--nan-bdr)' }} />)}
        </div>
      )}

      {/* Number pill: tap to see the full details */}
      {card ? (
        <>
          <button onClick={() => setOpen('details')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, margin: '4px auto 0', padding: '9px 20px', borderRadius: 14, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: TEXT, fontFamily: MONO, fontSize: 16, letterSpacing: '0.06em', cursor: 'pointer' }}>
            •••• •••• •••• {card.last4 ?? '••••'} <ChevronRight size={16} color={T3} />
          </button>
          <div style={{ textAlign: 'center', fontSize: 12.5, color: T2, margin: '8px 0 12px', fontFamily: F }}>{money(card.availableUsd)} available{card.cardName ? ` · ${card.cardName}` : ''}</div>
        </>
      ) : (
        cards !== null && (
          <div style={{ textAlign: 'center', margin: '8px 0 12px' }}>
            <button onClick={newCard} style={{ padding: '12px 24px', borderRadius: 16, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>{needsVerify ? 'Verify to get your card' : 'Create your first card'}</button>
          </div>
        )
      )}

      {/* Actions */}
      <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 22, padding: '10px 8px 8px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 6, marginBottom: 12 }}>
        {/* Each button does its own job. Without a card, only "New card" is available. */}
        <Action Icon={CreditCard} label="Details" onClick={() => setOpen('details')} disabled={!card} />
        <Action Icon={Plus} label="Top up" onClick={() => setOpen('topup')} disabled={!card} />
        <Action Icon={ArrowDownToLine} label="Unload" onClick={() => setOpen('unload')} disabled={!card} />
        <Action Icon={Snowflake} label={frozen(card) ? 'Unfreeze' : 'Freeze'} onClick={() => void toggleFreeze()} disabled={!card || busy} />
        <Action Icon={ReceiptText} label="Transactions" onClick={() => setOpen('history')} disabled={!card} />
        <Action Icon={Trash2} label="Close card" onClick={() => setOpen('close')} disabled={!card} />
        <Action Icon={CirclePlus} label="New card" onClick={newCard} />
      </div>

      {/* Card wallet */}
      <button onClick={() => setOpen('fund')} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 20, border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: F, color: '#fff', background: 'linear-gradient(120deg, #0B5FFF 0%, #1677FF 55%, #5AA2FF 100%)' }}>
        <span style={{ width: 38, height: 38, borderRadius: 19, background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><CircleDollarSign size={21} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13, opacity: 0.85 }}>Card wallet</span>
          <span style={{ display: 'block', fontSize: 20, fontWeight: 700 }}>{balance === null ? '-' : money(balance)}</span>
        </span>
        <span style={{ fontSize: 13, fontWeight: 700, background: '#000', borderRadius: 999, padding: '8px 14px' }}>Add money</span>
      </button>

      <DevicesList address={address} />

      {open && (
        <Sheet title={TITLES[open]} onClose={() => setOpen(null)}>
          {open === 'details' && card && <DetailsSheet address={address} card={card} pinMode={pinMode} />}
          {open === 'topup' && card && <TopUpSheet address={address} arc={arc} card={card} pinMode={pinMode} onDone={done} />}
          {open === 'unload' && card && <UnloadSheet address={address} card={card} pinMode={pinMode} onDone={done} />}
          {open === 'history' && card && <HistorySheet address={address} card={card} />}
          {open === 'close' && card && <CloseSheet address={address} card={card} onDone={() => { setIndex(0); done() }} />}
          {open === 'new' && <NewCardSheet address={address} arc={arc} pinMode={pinMode} onDone={madeCard} />}
          {open === 'fund' && <FundSheet arc={arc} onDone={() => { setOpen(null); setTimeout(() => { void load() }, 8000) }} />}
        </Sheet>
      )}
    </div>
  )
}
