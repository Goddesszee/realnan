import { useState, useEffect, useRef, useCallback } from 'react'
import { Send, History, Headset, Plus, ChevronRight, Loader2, BookOpen } from 'lucide-react'
import { useAppStore } from '../../store/appStore'

const SANS = "var(--nan-font, 'DM Sans', sans-serif)"
const API = (import.meta.env.VITE_RAILWAY_URL as string | undefined) ?? (import.meta.env.VITE_API_URL as string | undefined) ?? ''
const STORE_KEY = 'nan-support-chat'

interface TicketMessage { id: string; author: 'customer' | 'admin'; content: string; timestamp: string }
interface Ticket { id: string; subject: string; status: 'open' | 'in_progress' | 'resolved'; messages: TicketMessage[]; createdAt: string; updatedAt: string; hasUnreadAdmin: boolean }
/** One bubble in the chat. `ai` is the assistant, `agent` is a person from support, `note` is a centred line. */
interface Bubble { id: string; from: 'user' | 'ai' | 'agent' | 'note'; text: string; /** The assistant could not solve it: point to the FAQ, then live support. */ handoff?: boolean }

const GREETING: Bubble = { id: 'hello', from: 'ai', text: 'Ask about adding money, bank transfers, cards, fees or your account. For quick answers you can also browse the FAQ.' }
const TOPICS = ['Add money', 'Send to a bank', 'My card', 'Fees', 'Can\'t sign in']
const uid = () => Math.random().toString(36).slice(2, 9)

async function json<T>(res: Response): Promise<T | null> {
  try { return JSON.parse(await res.text()) as T } catch { return null }
}

function timeAgo(iso: string): string {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  return h < 24 ? `${h}h ago` : new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const ticketBubbles = (t: Ticket): Bubble[] =>
  t.messages.slice(1).map(m => ({ id: m.id, from: m.author === 'admin' ? 'agent' : 'user', text: m.content }))

export function SupportPage() {
  const { auth, fetchNotifications, setActiveView } = useAppStore()
  const token = auth?.sessionToken
  const walletAddress = auth?.walletAddress ?? ''
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(STORE_KEY) ?? 'null') as { bubbles: Bubble[]; ticketId: string | null } | null } catch { return null } })()
  const [bubbles, setBubbles] = useState<Bubble[]>(saved?.bubbles?.length ? saved.bubbles : [GREETING])
  const [ticket, setTicket] = useState<Ticket | null>(null)
  const [ticketId, setTicketId] = useState<string | null>(saved?.ticketId ?? null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [solved, setSolved] = useState(false)
  const [view, setView] = useState<'chat' | 'history'>('chat')
  const [past, setPast] = useState<Ticket[]>([])
  const [error, setError] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  const headers = useCallback((extra?: Record<string, string>) => {
    const h: Record<string, string> = { ...extra }
    if (token) h.authorization = `Bearer ${token}`
    else if (walletAddress) h['x-wallet-address'] = walletAddress
    return h
  }, [token, walletAddress])

  const live = ticketId !== null
  // What is on screen: the chat so far, then (once a person has it) the live conversation.
  const shown = ticket ? [...bubbles, ...ticketBubbles(ticket)] : bubbles

  useEffect(() => { sessionStorage.setItem(STORE_KEY, JSON.stringify({ bubbles, ticketId })) }, [bubbles, ticketId])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [shown.length, busy, view])

  const loadTicket = useCallback(async (id: string) => {
    try {
      const r = await fetch(`${API}/api/support/tickets/${id}`, { headers: headers() })
      const d = await json<{ ticket?: Ticket }>(r)
      if (d?.ticket) setTicket(d.ticket)
    } catch { /* keep what is on screen */ }
  }, [headers])

  // With a person on the chat, check for their replies while this page is open.
  useEffect(() => {
    if (!ticketId) return
    const first = setTimeout(() => { void loadTicket(ticketId) }, 0)
    const t = setInterval(() => { void loadTicket(ticketId) }, 12000)
    return () => { clearTimeout(first); clearInterval(t) }
  }, [ticketId, loadTicket])

  const connect = useCallback(async (chat: Bubble[]) => {
    setBusy(true); setError('')
    const talk = chat.filter(b => b.from === 'user' || b.from === 'ai')
    const firstUser = talk.find(b => b.from === 'user')?.text ?? 'Live support request'
    const transcript = talk.map(b => `${b.from === 'user' ? 'Customer' : 'Nαn AI'}: ${b.text}`).join('\n\n')
    try {
      const r = await fetch(`${API}/api/support/tickets`, {
        method: 'POST', headers: headers({ 'content-type': 'application/json' }),
        body: JSON.stringify({ subject: firstUser.slice(0, 80), source: 'chat', message: (transcript ? `Chat with Nαn AI before this request:\n\n${transcript}` : 'The customer asked for live support.').slice(0, 3900) }),
      })
      const d = await json<{ ticket?: Ticket; error?: string }>(r)
      if (!d?.ticket) throw new Error(d?.error ?? 'Could not reach support. Please try again.')
      setTicket(d.ticket); setTicketId(d.ticket.id)
      setBubbles([...chat, { id: uid(), from: 'note', text: 'Your request is with live support. An agent will reply here, and we will notify you.' }])
      void fetchNotifications()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach support. Please try again.')
    } finally { setBusy(false) }
  }, [headers, fetchNotifications])

  const send = useCallback(async (raw: string) => {
    const text = raw.trim()
    if (!text || busy) return
    setInput(''); setError(''); setSolved(false)
    if (ticketId) {
      setBusy(true)
      try {
        const r = await fetch(`${API}/api/support/tickets/${ticketId}/reply`, { method: 'POST', headers: headers({ 'content-type': 'application/json' }), body: JSON.stringify({ message: text }) })
        const d = await json<{ ticket?: Ticket }>(r)
        if (d?.ticket) setTicket(d.ticket); else throw new Error('Not sent')
      } catch { setError('Your message was not sent. Try again.'); setInput(text) }
      setBusy(false)
      return
    }
    const next: Bubble[] = [...bubbles, { id: uid(), from: 'user', text }]
    setBubbles(next); setBusy(true)
    try {
      const turns = next.filter(b => b.from === 'user' || b.from === 'ai').map(b => ({ role: b.from === 'user' ? 'user' : 'assistant', content: b.text }))
      const r = await fetch(`${API}/api/support/ai`, { method: 'POST', headers: headers({ 'content-type': 'application/json' }), body: JSON.stringify({ messages: turns }) })
      const d = await json<{ reply?: string; handoff?: boolean; error?: string }>(r)
      if (!d?.reply) throw new Error(d?.error ?? 'Support is busy. Please try again.')
      setBubbles([...next, { id: uid(), from: 'ai', text: d.reply, handoff: !!d.handoff }])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Support is busy. Please try again.')
    }
    setBusy(false)
  }, [bubbles, busy, ticketId, headers])

  const newChat = () => { setTicket(null); setTicketId(null); setBubbles([GREETING]); setSolved(false); setError(''); setView('chat') }
  const openPast = (t: Ticket) => {
    setBubbles([{ id: 'past', from: 'note', text: t.subject }]); setTicket(t); setTicketId(t.id); setView('chat')
  }
  const showHistory = async () => {
    setView('history')
    try {
      const r = await fetch(`${API}/api/support/tickets`, { headers: headers() })
      const d = await json<{ tickets?: Ticket[] }>(r)
      if (d?.tickets) setPast(d.tickets)
    } catch { /* empty list */ }
  }

  const lastAi = [...shown].reverse().find(b => b.from === 'ai')
  const canRate = !live && !solved && !busy && lastAi && lastAi.id !== 'hello' && shown[shown.length - 1]?.id === lastAi.id
  const pill = { height: 32, padding: '0 12px', borderRadius: 16, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: 'var(--nan-text)', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 6 } as const

  if (view === 'history') return (
    <div style={{ fontFamily: SANS }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>Past chats</span>
        <button onClick={newChat} style={pill}><Plus size={14} /> New chat</button>
      </div>
      {past.length === 0 && <p style={{ fontSize: 14, color: 'var(--nan-text2)', margin: '16px 0' }}>No chats with an agent yet.</p>}
      {past.map(t => (
        <button key={t.id} onClick={() => openPast(t)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '14px 0', background: 'none', border: 'none', borderBottom: '1px solid var(--nan-bdr)', textAlign: 'left', cursor: 'pointer', fontFamily: SANS }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 500, color: 'var(--nan-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.subject}</span>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--nan-text3)', marginTop: 2 }}>{t.status === 'resolved' ? 'Resolved' : t.hasUnreadAdmin ? 'New reply' : 'Open'} · {timeAgo(t.updatedAt)}</span>
          </span>
          <ChevronRight size={18} color="var(--nan-text3)" />
        </button>
      ))}
    </div>
  )

  return (
    <div style={{ fontFamily: SANS, display: 'flex', flexDirection: 'column', height: 'calc(100dvh - 134px)', minHeight: 360 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8, gap: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13.5, color: 'var(--nan-text2)' }}>
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: '#10B981' }} />
          {live ? 'Support agent' : 'Nαn AI'}
        </span>
        <span style={{ display: 'inline-flex', gap: 8 }}>
          {!live && <button onClick={() => void connect(bubbles)} disabled={busy} style={pill}><Headset size={14} /> Live support</button>}
          <button onClick={() => void showHistory()} aria-label="Past chats" style={{ ...pill, padding: '0 10px' }}><History size={15} /></button>
        </span>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0 8px' }}>
        {shown.map((b, i) => b.from === 'note' ? (
          <div key={b.id} style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--nan-text3)', padding: '6px 12px' }}>{b.text}</div>
        ) : (
          <div key={b.id} style={{ alignSelf: b.from === 'user' ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
            {b.from === 'agent' && shown[i - 1]?.from !== 'agent' && <div style={{ fontSize: 11.5, color: 'var(--nan-text3)', margin: '0 0 3px 4px' }}>Nαn Support</div>}
            <div style={{
              padding: '10px 14px', fontSize: 14.5, lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
              borderRadius: b.from === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
              background: b.from === 'user' ? 'var(--nan-blue)' : 'var(--nan-surface2, #F3F5FA)', color: b.from === 'user' ? '#fff' : 'var(--nan-text)',
            }}>{b.text}</div>
          </div>
        ))}
        {busy && !live && <div style={{ alignSelf: 'flex-start', display: 'inline-flex', gap: 5, padding: '12px 14px', borderRadius: '18px 18px 18px 4px', background: 'var(--nan-surface2, #F3F5FA)' }} aria-label="Nαn AI is typing">
          {[0, 1, 2].map(i => <span key={i} style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--nan-text3)', animation: `nan-typing 1s ${i * 0.15}s infinite ease-in-out` }} />)}
        </div>}
        {shown.length === 1 && !live && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            {TOPICS.map(t => <button key={t} onClick={() => void send(t)} style={pill}>{t}</button>)}
            <button onClick={() => setActiveView('faq')} style={pill}><BookOpen size={14} /> Browse FAQ</button>
          </div>
        )}
        {canRate && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
            {!lastAi?.handoff && <button onClick={() => { setSolved(true); setBubbles(b => [...b, { id: uid(), from: 'note', text: 'Glad that helped.' }]) }} style={pill}>That solved it</button>}
            <button onClick={() => setActiveView('faq')} style={pill}><BookOpen size={14} /> Open FAQ</button>
            <button onClick={() => void connect(bubbles)} style={{ ...pill, background: lastAi?.handoff ? 'var(--nan-blue)' : 'var(--nan-surface)', color: lastAi?.handoff ? '#fff' : 'var(--nan-text)', border: lastAi?.handoff ? 'none' : pill.border }}><Headset size={14} /> Request live support</button>
          </div>
        )}
        {error && <div role="alert" style={{ textAlign: 'center', fontSize: 13, color: 'var(--nan-red, #EF4444)' }}>{error}</div>}
        <div ref={endRef} />
      </div>

      <form onSubmit={e => { e.preventDefault(); void send(input) }} style={{ display: 'flex', gap: 8, alignItems: 'center', paddingTop: 8, paddingBottom: 6, borderTop: '1px solid var(--nan-bdr)' }}>
        <input value={input} onChange={e => setInput(e.target.value)} placeholder={live ? 'Message support' : 'Ask Nαn Support'} aria-label="Message" maxLength={1000}
          style={{ flex: 1, minWidth: 0, height: 44, padding: '0 16px', borderRadius: 22, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: 'var(--nan-text)', fontSize: 16, fontFamily: SANS, outline: 'none', boxSizing: 'border-box' }} />
        <button type="submit" disabled={!input.trim() || busy} aria-label="Send"
          style={{ width: 44, height: 44, borderRadius: 22, border: 'none', background: 'var(--nan-blue)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: !input.trim() || busy ? 0.5 : 1, flexShrink: 0 }}>
          {busy ? <Loader2 size={18} style={{ animation: 'nan-spin 0.9s linear infinite' }} /> : <Send size={18} />}
        </button>
      </form>
      <style>{'@keyframes nan-typing{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}@media (prefers-reduced-motion: reduce){[aria-label="Nαn AI is typing"] span{animation:none!important}}'}</style>
    </div>
  )
}
