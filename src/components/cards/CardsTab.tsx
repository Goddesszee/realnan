/** Virtual card tab: the card, its number, the action buttons, and the card wallet. */
import { useCallback, useEffect, useRef, useState, type ElementType } from 'react'
import { ChevronRight, CircleDollarSign, CirclePlus, CreditCard, Plus, ReceiptText, Snowflake, Trash2 } from 'lucide-react'
import { callCustomer, money, type VirtualCard } from '../../lib/proxim-customer'
import { CardVisual } from './CardVisual'
import { CloseSheet, DetailsSheet, HistorySheet, TopUpSheet } from './CardSheets'
import { Sheet } from './Sheet'
import { FundSheet, NewCardSheet } from './WalletSheets'
import { Err, F, MONO, T2, T3, TEXT, errText } from './ui'

type Open = null | 'details' | 'topup' | 'history' | 'close' | 'new' | 'fund'
const TITLES: Record<Exclude<Open, null>, string> = { details: 'Card details', topup: 'Top up', history: 'Transactions', close: 'Close card', new: 'New card', fund: 'Add money' }

function Action({ Icon, label, onClick, disabled }: { Icon: ElementType; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '6px 2px', border: 'none', background: 'transparent', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1, fontFamily: F }}>
      <span style={{ width: 54, height: 54, borderRadius: 27, background: 'var(--nan-surface2)', color: 'var(--nan-blue)', border: '1px solid var(--nan-bdr)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={22} strokeWidth={1.9} /></span>
      <span style={{ fontSize: 13, color: T2, textAlign: 'center', lineHeight: 1.25 }}>{label}</span>
    </button>
  )
}

export function CardsTab({ address, arc }: { address: string; arc: string }) {
  const [test, setTest] = useState(false)
  const [balance, setBalance] = useState<number | null>(null)
  const [cards, setCards] = useState<VirtualCard[] | null>(null)
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Open>(null)
  const [busy, setBusy] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try { const me = await callCustomer<{ environment?: string }>(address, 'me'); setTest(me.environment === 'test') } catch { /* shown below */ }
    callCustomer<{ arcUsdc: number }>(address, 'balance').then(r => setBalance(r.arcUsdc)).catch(() => setBalance(null))
    try { setCards((await callCustomer<{ cards?: VirtualCard[] }>(address, 'cards')).cards ?? []); setError('') } catch (e) { setCards([]); setError(errText(e)) }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const list = cards ?? []
  const card = list[Math.min(index, Math.max(0, list.length - 1))]
  const frozen = (c?: VirtualCard) => /block|freez|frozen/i.test(c?.status ?? '')
  const done = () => { setOpen(null); void load() }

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

      {/* The card */}
      {list.length > 0 ? (
        <div ref={scroller} onScroll={onScroll} style={{ display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', gap: 12, margin: '0 -2px', padding: '4px 2px 10px' }}>
          {list.map(c => (
            <div key={c.cardId} style={{ flex: '0 0 100%', scrollSnapAlign: 'center' }}><CardVisual single={c.cardType === 'disposable'} frozen={frozen(c)} /></div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '4px 0 10px' }}><CardVisual muted /></div>
      )}
      {list.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 12 }}>
          {list.map((c, i) => <span key={c.cardId} style={{ width: 6, height: 6, borderRadius: 3, background: i === index ? 'var(--nan-blue)' : 'var(--nan-bdr)' }} />)}
        </div>
      )}

      {/* Number pill: tap to see the full details */}
      {card ? (
        <>
          <button onClick={() => setOpen('details')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, margin: '6px auto 0', padding: '12px 22px', borderRadius: 16, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: TEXT, fontFamily: MONO, fontSize: 17, letterSpacing: '0.06em', cursor: 'pointer' }}>
            •••• •••• •••• {card.last4 ?? '••••'} <ChevronRight size={16} color={T3} />
          </button>
          <div style={{ textAlign: 'center', fontSize: 13, color: T2, margin: '10px 0 18px', fontFamily: F }}>{money(card.availableUsd)} available{card.cardName ? ` · ${card.cardName}` : ''}</div>
        </>
      ) : (
        cards !== null && (
          <div style={{ textAlign: 'center', margin: '8px 0 18px' }}>
            <button onClick={() => setOpen('new')} style={{ padding: '12px 24px', borderRadius: 16, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>Create your first card</button>
          </div>
        )
      )}

      {/* Actions */}
      <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 22, padding: '14px 8px 10px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 10, marginBottom: 16 }}>
        <Action Icon={CreditCard} label="Details" onClick={() => setOpen('details')} disabled={!card} />
        <Action Icon={Plus} label="Top up" onClick={() => setOpen('topup')} disabled={!card} />
        <Action Icon={Snowflake} label={frozen(card) ? 'Unfreeze' : 'Freeze'} onClick={() => void toggleFreeze()} disabled={!card || busy} />
        <Action Icon={ReceiptText} label="Transactions" onClick={() => setOpen('history')} disabled={!card} />
        <Action Icon={Trash2} label="Close card" onClick={() => setOpen('close')} disabled={!card} />
        <Action Icon={CirclePlus} label="New card" onClick={() => setOpen('new')} />
      </div>

      {/* Card wallet */}
      <button onClick={() => setOpen('fund')} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', borderRadius: 20, border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: F, color: '#fff', background: 'linear-gradient(120deg, #0B5FFF 0%, #1677FF 55%, #5AA2FF 100%)' }}>
        <span style={{ width: 44, height: 44, borderRadius: 22, background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><CircleDollarSign size={24} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13, opacity: 0.85 }}>Card wallet</span>
          <span style={{ display: 'block', fontSize: 22, fontWeight: 800 }}>{balance === null ? '-' : money(balance)}</span>
        </span>
        <span style={{ fontSize: 13, fontWeight: 700, background: '#000', borderRadius: 999, padding: '8px 14px' }}>Add money</span>
      </button>

      {open && (
        <Sheet title={TITLES[open]} onClose={() => setOpen(null)}>
          {open === 'details' && card && <DetailsSheet address={address} card={card} />}
          {open === 'topup' && card && <TopUpSheet address={address} card={card} onDone={done} />}
          {open === 'history' && card && <HistorySheet address={address} card={card} />}
          {open === 'close' && card && <CloseSheet address={address} card={card} onDone={() => { setIndex(0); done() }} />}
          {open === 'new' && <NewCardSheet address={address} onDone={done} />}
          {open === 'fund' && <FundSheet arc={arc} test={test} onDone={() => { setOpen(null); setTimeout(() => { void load() }, 8000) }} />}
        </Sheet>
      )}
    </div>
  )
}
