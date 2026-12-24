/* eslint-disable react/purity */
import React, { useState, useRef, useEffect, useCallback } from 'react'
import {
  Send, Trash2, Coins, Loader2, Mic, Paperclip, Image as ImageIcon, } from 'lucide-react'
import { toast } from 'sonner'
import { useNanTheme } from '../../hooks/useNanTheme'
import { BotAvatar } from '../agent/BotAvatar'
import { AgentRobot } from './AgentRobot'
import { useWriteContract, useAccount, useSwitchChain } from 'wagmi'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { sendFromPasskeyWallet } from '../CirclePasskeyLogin'
import { parseUnits } from 'viem'

import { useAppStore } from '../../store/appStore'
import type { } from '../../store/appStore'

import { nanChat, backendConfigured } from '../../lib/api'
import type { } from '../../lib/api'
import { getUsdc } from '../../onchain-facts'
import {
  classifyIntent, checkPolicy, orchestrate,
  type AgentPolicy, type OrchestrationUpdate,
} from '../../lib/agent-orchestrator'
import {
  discoverServices, type ServiceDiscoveryResult,
  } from '../../lib/agent-registry'
import {
  parseAction, requiresConfirmation, executeAction, settleAgentReservation,
  type NanAction,
} from '../../lib/agent-actions'
import { runAgentBridge, runAgentSwap } from '../../lib/agent-exec'
import { resolveActionRecipients } from '../../lib/agent-resolve'
import { detectDirectAction } from '../../lib/agent-intents'
import { executeWithGuard } from '../../lib/circle-execute'
import { AgentWalletExperience } from './AgentWalletExperience'
import { AGENT_OPEN_CHAT_EVENT, peekAgentPrefill, clearAgentPrefill } from '../agent-wallet/agent-ask'
import { getClientKey } from '../../lib/circle-session'
import { ActionConfirmCard, AgentStatusLine, InlineChatSwap, MoreMenu, MsgBubble, OrchestratorStream, ServiceExecutionFlow, type AgentTab, type OrchestratorStep, type ServiceExecResult, type ServiceExecState, type _X402Service } from '../agent/AgentChatParts'
import { PolicyTab, NetworkTab, ExecutionLogTab } from '../agent/AgentNetworkTabs'

const F       = "'DM Sans', -apple-system, sans-serif"
const TEXT    = 'var(--nan-text)'
const SURF    = 'var(--nan-surface)'
const SURF2   = 'var(--nan-surface2)'
const BDR     = 'var(--nan-bdr)'
const BLUE    = 'var(--nan-blue)'
const TEXT2   = 'var(--nan-text2)'
const TEXT3   = 'var(--nan-text3)'
const BLACK   = TEXT
const SURFACE = SURF
const BORDER  = BDR

/** Faint currency signs tiled behind the messages, in a tint that suits the light or dark theme. */
function currencyPattern(dark: boolean): string {
  const fill = dark ? 'rgba(255,255,255,0.06)' : 'rgba(18,89,245,0.07)'
  const t = (x: number, y: number, r: number, ch: string, size = 26) => `<text x='${x}' y='${y}' font-size='${size}' transform='rotate(${r} ${x} ${y})'>${ch}</text>`
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 220 220' fill='${fill}' font-family='DM Sans, Arial, sans-serif' font-weight='600'>${t(24, 44, -12, '$')}${t(116, 34, 10, '€', 24)}${t(180, 96, -8, '£')}${t(70, 118, 14, '₦', 24)}${t(150, 168, -10, '¥', 24)}${t(28, 196, 8, '₿', 24)}${t(104, 206, -6, '$', 20)}${t(196, 30, 6, '¢', 18)}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

const X402_PRICE = '0.001'
const USDC_TRANSFER_ABI = [{
  name: 'transfer', type: 'function', stateMutability: 'nonpayable',
  inputs: [{ name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }],
  outputs: [{ name: '', type: 'bool' }],
}] as const


/**
 * The planner answers "__EXECUTE__:<service id>" when a service should be called. This makes the call
 * (trying a live search first when the planned service is not switched on) and returns the text for
 * the chat, so the raw marker never reaches the screen.
 */
async function resolveServiceSentinel(result: string, query: string): Promise<string> {
  const m = result.match(/^__EXECUTE__:([a-z0-9-]+)$/i)
  if (!m) return result
  const planned = m[1]
  // The offline planner can pick the wrong service (a news question once went to weather), so the
  // wording of the question decides first and the planned service is only a last resort.
  const wantsHotel = /\b(hotel|hotels|accommodation|hostel|where to stay|place to stay)\b/i.test(query)
  const wantsFlight = /\b(flight|flights|airline|fly)\b/i.test(query)
  const wantsWeather = /\b(weather|forecast|temperature|rain|climate)\b/i.test(query)
  const wantsWebSearch = /\b(news|latest|headlines|search|look up|who is|what is|tell me about)\b/i.test(query)
  const order = Array.from(new Set(
    wantsHotel ? ['serper-search', 'amadeus-hotels']
      : wantsFlight ? ['serper-search', 'skyscanner-flights']
        : wantsWeather ? ['openweather-data', 'serper-search']
          : wantsWebSearch ? ['serper-search', 'brave-search']
            : [planned, 'serper-search', 'brave-search'],
  ))
  const notSetUp = /API_KEY|API_SECRET|not configured/i
  let estimate: string | null = null
  for (const id of order) {
    try {
      const r = await fetch('/api/agent-execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service_id: id, query }),
      })
      const d = await r.json().catch(() => ({})) as { result?: string }
      const text = d.result
      if (!r.ok || !text) continue
      if (!notSetUp.test(text)) return text
      // A service that answers with an estimate plus a developer note: keep the estimate, drop the note.
      if (/estimate/i.test(text) && !estimate) estimate = text.split('\n').filter(l => !/API_KEY|API_SECRET/i.test(l)).join('\n').trim()
    } catch { /* try the next service */ }
  }
  if (estimate) return `${estimate}\n\nThese are estimates, not live prices.`
  return "I couldn't get live results for that right now. Please try again later."
}

export function AgentPage() {
  const [tab, setTab] = useState<AgentTab>('chat')
  const [menuOpen, setMenuOpen] = useState(false)
  // Nαn AI waves first and waits to be tapped. A request sent from the wallet tab skips the wave.
  const [awake, setAwake] = useState(() => !!peekAgentPrefill())
  const { setActiveView } = useAppStore()

  // The wallet tab can ask NAN AI to open with a request already typed in.
  useEffect(() => {
    const open = (e: Event) => { e.preventDefault(); setTab('chat'); setAwake(true) }
    window.addEventListener(AGENT_OPEN_CHAT_EVENT, open)
    return () => window.removeEventListener(AGENT_OPEN_CHAT_EVENT, open)
  }, [])

  return (
    /* Chat fills AppShell's flex container — no padding, no gaps */
    <div style={{
      fontFamily: F,
      display: 'flex',
      flexDirection: 'column',
      flex: 1,
      minHeight: 0,
      overflow: 'hidden',
      position: 'relative',
    }}>

      {/* ── Conversation header ── */}
      <div style={{
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 12px',
        borderBottom: `1px solid ${BDR}`,
        background: SURF,
        position: 'relative',
        zIndex: 10,
      }}>
        {/* ← back to Home */}
        <button
          onClick={() => setActiveView('home')}
          style={{
            width: 36, height: 36, borderRadius: '50%',
            background: 'transparent', border: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', flexShrink: 0, padding: 0,
          }}
          aria-label="Back"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={TEXT2} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        {/* Avatar */}
        <BotAvatar size={40} glow />

        {/* Name + status */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: TEXT, letterSpacing: '-0.01em', lineHeight: 1.2 }}>
            Nαn Agent
          </div>
          <AgentStatusLine />
        </div>

        {/* Back to chat pill — only when on a non-chat tab */}
        {tab !== 'chat' && (
          <button
            onClick={() => setTab('chat')}
            style={{
              display: 'flex', alignItems: 'center', gap: 4,
              height: 28, padding: '0 10px',
              background: 'rgba(18,89,245,0.1)',
              border: '1px solid rgba(18,89,245,0.22)',
              borderRadius: 20, cursor: 'pointer',
              fontSize: 11, fontWeight: 600, color: BLUE,
              fontFamily: F, flexShrink: 0,
            }}
          >
            ← Chat
          </button>
        )}

        {/* ⋮ menu button */}
        <button
          onClick={() => setMenuOpen(v => !v)}
          style={{
            width: 36, height: 36, borderRadius: '50%',
            background: menuOpen ? 'rgba(18,89,245,0.08)' : 'transparent',
            border: 'none', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 20, color: TEXT2, lineHeight: 1, letterSpacing: 2, fontWeight: 600 }}>⋮</span>
        </button>

        {/* Dropdown */}
        {menuOpen && (
          <MoreMenu
            active={tab}
            onSelect={t => { setTab(t); setMenuOpen(false) }}
            onClose={() => setMenuOpen(false)}
          />
        )}
      </div>

      {/* ── Content area — chat fills the remaining height; other tabs scroll ── */}
      <div style={{
        flex: 1,
        minHeight: 0,
        overflow: tab === 'chat' ? 'hidden' : 'auto',
        display: 'flex',
        flexDirection: 'column',
        ...(tab !== 'chat' && {
          padding: '12px 16px',
          paddingBottom: 'max(80px, calc(env(safe-area-inset-bottom) + 80px))',
        }),
        scrollbarWidth: 'none',
        WebkitOverflowScrolling: 'touch' as React.CSSProperties['WebkitOverflowScrolling'],
      }}>
        {tab === 'chat'    && !awake && <AgentIntro onWake={() => setAwake(true)} />}
        {tab === 'chat'    && awake  && <AgentChat onNavigate={(page, _query) => { setActiveView(page); setTab('chat') }} />}
        {tab === 'wallet'  && <AgentWalletExperience backView="agent" />}
        {tab === 'network' && <NetworkTab />}
        {tab === 'policy'  && <PolicyTab />}
        {tab === 'log'     && <ExecutionLogTab />}
      </div>
    </div>
  )
}

/** Nαn AI waves hello and waits to be tapped. Tapping the robot opens the chat. */
function AgentIntro({ onWake }: { onWake: () => void }) {
  const C = useNanTheme()
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: '24px 24px 56px', textAlign: 'center', fontFamily: F, backgroundColor: C.bg, backgroundImage: currencyPattern(C.isDark) }}>
      <style>{`
        @keyframes nan-intro-pulse { 0% { transform: scale(0.9); opacity: 0.55 } 100% { transform: scale(1.35); opacity: 0 } }
        @keyframes nan-intro-pop { 0% { transform: translateY(8px) scale(0.96); opacity: 0 } 100% { transform: none; opacity: 1 } }
        @media (prefers-reduced-motion: reduce) { .nan-intro-ring, .nan-intro-say { animation: none !important } }
      `}</style>
      <div className="nan-intro-say" style={{ position: 'relative', maxWidth: 270, padding: '12px 16px', borderRadius: 18, background: SURF, border: `1px solid ${BDR}`, color: TEXT, fontSize: 15, lineHeight: 1.45, animation: 'nan-intro-pop 0.5s ease-out both' }}>
        Hi, I'm Nαn AI. Tap me if you need help.
        <span aria-hidden style={{ position: 'absolute', left: '50%', bottom: -7, width: 14, height: 14, marginLeft: -7, background: SURF, borderRight: `1px solid ${BDR}`, borderBottom: `1px solid ${BDR}`, transform: 'rotate(45deg)' }} />
      </div>
      <button onClick={onWake} aria-label="Tap Nαn AI to start chatting" className="nan-home-hit"
        style={{ position: 'relative', width: 220, height: 220, padding: 0, border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span aria-hidden className="nan-intro-ring" style={{ position: 'absolute', width: 170, height: 170, borderRadius: '50%', border: '2px solid rgba(18,89,245,0.7)', animation: 'nan-intro-pulse 2.2s ease-out infinite' }} />
        <AgentRobot size={200} mood="wave" label="Nαn AI robot waving hello" />
      </button>
      <div style={{ fontSize: 13, color: TEXT3 }}>Tap the robot to start</div>
    </div>
  )
}

function AgentChat({ onNavigate }: { onNavigate?: (page: string, query?: string) => void }) {
  const C = useNanTheme()
  const {
    agentMessages, addAgentMessage, agentPermissions, agentDailyUsed,
    approveAgentPurchase, rejectAgentPurchase, clearAgentMessages,
    auth,
    addExecutionLog, addAgentSpend,
    agentWallet,
  } = useAppStore()

  const { address, chainId, connector } = useAccount()
  const { writeContractAsync } = useWriteContract()
  const { switchChainAsync } = useSwitchChain()
  const circleTx = useCircleTransaction()
  const isCircleUcwUser = !!(auth?.userToken && !auth?.isPasskeyUser)
  const isPasskeyUser = !!auth?.isPasskeyUser

  // Universal send callback for passkey and email/Google users.
  // Always throws on failure so the agent never reports a send that did not happen.
  const triggerCircleSend = useCallback(async ({ toAddress, amount, note: _note }: { toAddress: string; amount: string; note?: string }) => {
    if (isPasskeyUser) {
      const clientKey = getClientKey()
      if (!clientKey) throw new Error('VITE_CLIENT_KEY is not configured.')
      const rawAmount = BigInt(Math.round(parseFloat(amount) * 1e6))
      const hash = await sendFromPasskeyWallet({ clientKey, to: toAddress as `0x${string}`, amount: rawAmount })
      return hash ?? ''
    }
    if (isCircleUcwUser) {
      // Same token address the Wallet tab uses for USDC sends (proven path)
      const hash = await circleTx.sendTransfer({
        destinationAddress: toAddress,
        amount,
        tokenAddress: '0x3600000000000000000000000000000000000000',
        blockchain: 'ARC',
      })
      if (!hash) throw new Error(circleTx.getLastError() ?? 'Circle transfer was cancelled or did not complete.')
      return hash
    }
    throw new Error('Not signed in with a Circle wallet. Sign in again or connect a browser wallet.')
  }, [isPasskeyUser, isCircleUcwUser, circleTx])

  // In-chat bridge / swap runners (all login types). Progress is posted as agent messages.
  const runBridge = useCallback((p: { amount: string; toChain: string }) =>
    runAgentBridge(p, { address, chainId, connector, switchChainAsync },
      (m) => addAgentMessage({ role: 'agent', content: m, action: 'info' })),
  [address, chainId, connector, switchChainAsync, addAgentMessage])
  const runSwap = useCallback((p: { fromToken: string; toToken: string; amount: string }) =>
    runAgentSwap(p, { address, chainId, connector, switchChainAsync },
      (m) => addAgentMessage({ role: 'agent', content: m, action: 'info' })),
  [address, chainId, connector, switchChainAsync, addAgentMessage])

  const [input, setInput] = useState(() => peekAgentPrefill())
  useEffect(() => { clearAgentPrefill() }, [])

  // The chat opens empty: the robot's wave on the way in is the only greeting.
  const [typing, setTyping] = useState(false)
  const [_loadingMessage, setLoadingMessage] = useState('Let me check on that...')
  const [x402Paying, setX402Paying] = useState(false)
  const [orchSteps, setOrchSteps] = useState<OrchestratorStep[]>([])
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false)
  const [pendingConfirmCb, setPendingConfirmCb] = useState<(() => void) | null>(null)
  // NAN action state
  const [pendingAction, setPendingAction] = useState<NanAction | null>(null)
  const [actionExecuting, setActionExecuting] = useState(false)
  const [actionResult, setActionResult]   = useState<string | undefined>()
  const [actionError,  setActionError]    = useState<string | undefined>()
  const endRef    = useRef<HTMLDivElement>(null)
  const listRef   = useRef<HTMLDivElement>(null)
  const [showNewMsg, setShowNewMsg] = useState(false)
  const isNearBottom = useRef(true)
  const sellerAddress = import.meta.env.VITE_X402_SELLER_ADDRESS as string | undefined
  const [serviceExecState, setServiceExecState] = useState<ServiceExecState>({ phase: 'idle' })
  // Inline swap state — drives InlineChatSwap rendered at bottom of message list
  const [inlineSwap, setInlineSwap] = useState<{ fromToken: string; toToken: string; amount: string } | null>(null)
  // Pending confirmation params — stored so confirm button can re-call with confirmed=1
  const pendingServiceRef = useRef<{ svcId: string | null; endpoint: string | null; query: string } | null>(null)

  // Track whether the user is near the bottom of the list
  const handleScroll = useCallback(() => {
    const el = listRef.current
    if (!el) return
    const threshold = 80
    isNearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < threshold
    if (isNearBottom.current) setShowNewMsg(false)
  }, [])

  // When messages or typing change: scroll if near bottom, else show indicator
  useEffect(() => {
    if (isNearBottom.current) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' })
      setShowNewMsg(false)
    } else {
      setShowNewMsg(true)
    }
  }, [agentMessages, typing, orchSteps])

  // When user sends a message always scroll to bottom
  const scrollToBottom = useCallback(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
    setShowNewMsg(false)
    isNearBottom.current = true
  }, [])

  const payX402 = async () => {
    if (!sellerAddress || !address || !chainId) return false
    try {
      setX402Paying(true)
      const usdc = getUsdc(chainId)
      if (!usdc) return false
      await writeContractAsync({
        address: usdc.address as `0x${string}`,
        abi: USDC_TRANSFER_ABI,
        functionName: 'transfer',
        args: [sellerAddress as `0x${string}`, parseUnits(X402_PRICE, usdc.decimals)],
      })
      setX402Paying(false)
      return true
    } catch { setX402Paying(false); return false }
  }

  // ── Service execution via backend execute-service route ──────────────────
  const runServiceExecution = async (opts: {
    svcId: string | null
    endpoint: string | null
    query: string
    confirmed?: boolean
  }) => {
    const { svcId, endpoint, query, confirmed } = opts
    pendingServiceRef.current = { svcId, endpoint, query }

    // Show appropriate loading state
    setServiceExecState(confirmed
      ? { phase: 'paying' }
      : { phase: 'checking', label: 'Let me check the service and your Agent Wallet...' }
    )
    if (confirmed) {
      // Brief delay so user sees the "Processing payment..." state
      await new Promise(r => setTimeout(r, 600))
      setServiceExecState({ phase: 'executing' })
      await new Promise(r => setTimeout(r, 400))
    }

    const storeSnap = useAppStore.getState()
    const aw = storeSnap.agentWallet
    const perms = storeSnap.agentPermissions

    try {
      const body: Record<string, string> = {
        action: 'execute-service',
        query,
        dailyLimit: String(perms.dailyLimit),
        dailyUsed: String(storeSnap.agentDailyUsed),
        perServiceLimit: String(perms.perServiceLimit ?? 5),
        requireApproval: String(perms.requireApproval),
        requireApprovalAbove: String(perms.requireApprovalAbove ?? 5),
      }
      if (svcId) body.service_id = svcId
      if (endpoint) body.endpoint = endpoint
      if (confirmed) body.confirmed = '1'

      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (aw.userToken) headers['x-user-token'] = aw.userToken

      const r = await fetch('/api/agent-wallet', { method: 'POST', headers, body: JSON.stringify(body) })
      const d = await r.json() as ServiceExecResult

      // ── Blocked by policy or balance ───────────────────────────────────────
      if (d.blocked || (!d.ok && !d.awaiting_confirmation)) {
        const friendlyReason = (() => {
          const msg = d.reason ?? ''
          if (/insufficient|not enough|doesn't have/i.test(msg)) return "Your Agent Wallet doesn't have enough USDC for this payment."
          if (/per.service limit|service limit/i.test(msg)) return `This payment exceeds your per-service spending limit.`
          if (/daily|budget/i.test(msg)) return `You've reached your daily spending limit.`
          if (/policy/i.test(msg)) return `This payment isn't permitted by your current spending policy.`
          return msg || "I couldn't complete that request."
        })()
        setServiceExecState({ phase: 'error', reason: friendlyReason })
        addAgentMessage({ role: 'agent', content: `I couldn't complete that request. ${friendlyReason}`, action: 'info' })
        return
      }

      // ── Awaiting confirmation ──────────────────────────────────────────────
      if (d.awaiting_confirmation) {
        setServiceExecState({
          phase: 'awaiting_confirmation',
          cost_usdc: d.cost_usdc ?? 0,
          real_balance: d.real_balance ?? '0',
          service: d.service ?? null,
          svcId, endpoint, query,
        })
        return
      }

      // ── Execute error ──────────────────────────────────────────────────────
      if (d.execute_error) {
        setServiceExecState({ phase: 'error', reason: "I couldn't retrieve the results from that service right now." })
        addAgentMessage({ role: 'agent', content: "I couldn't retrieve the results right now. The service may be temporarily unavailable.", action: 'info' })
        return
      }

      // ── Success ────────────────────────────────────────────────────────────
      if (d.executed && d.result) {
        setServiceExecState({ phase: 'idle' })
        const providerName = d.service?.provider ?? svcId ?? 'the service'
        const costNote = (d.cost_usdc ?? 0) > 0
          ? ` · ${(d.cost_usdc ?? 0).toFixed(4)} USDC deducted from Agent Wallet`
          : ''
        addAgentMessage({
          role: 'agent',
          content: `Done. Here's what I found.\n\n${d.result}`,
          action: 'info',
          serviceSource: providerName + costNote,
        })
        // Record activity
        storeSnap.addExecutionLog({
          taskId: `svc-${Date.now()}`,
          userRequest: query,
          serviceId: svcId ?? d.service?.id ?? '',
          serviceName: providerName,
          status: 'complete',
          cost: d.cost_usdc ?? 0,
          result: d.result.slice(0, 200),
        })
        if ((d.cost_usdc ?? 0) > 0) {
          storeSnap.addAgentSpend({
            id: `spend-${Date.now()}`,
            service_id: svcId ?? d.service?.id ?? '',
            service_name: providerName,
            amount_usdc: d.cost_usdc ?? 0,
            txId: d.tx_ref ?? `nan-${Date.now().toString(36)}`,
            paid: true,
            timestamp: new Date().toISOString(),
          })
        }
        return
      }

      // Free service executed but no result body
      if (d.ok && !d.result) {
        setServiceExecState({ phase: 'idle' })
        addAgentMessage({ role: 'agent', content: "The service completed but returned no data. Try rephrasing your request.", action: 'info' })
      }
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Unknown error'
      setServiceExecState({ phase: 'error', reason: "I couldn't reach the backend right now. Please check your connection." })
      addAgentMessage({ role: 'agent', content: `I couldn't reach the backend right now. (${errMsg})`, action: 'info' })
    }
  }

  const runOrchestration = async (text: string) => {
    const steps: OrchestratorStep[] = []
    const push = (step: OrchestratorStep) => { steps.push(step); setOrchSteps([...steps]) }
    const updateLast = (step: OrchestratorStep) => { steps[steps.length - 1] = step; setOrchSteps([...steps]) }

    // Step 1 — classify intent
    push({ label: 'Understanding your request…', status: 'running' })
    const intent = classifyIntent(text)
    updateLast({ label: `Intent: ${intent.replace(/_/g, ' ')}`, status: 'done' })

    // Step 2 — discover services
    push({ label: 'Discovering services…', status: 'running' })
    await new Promise(r => setTimeout(r, 400))
    const found: ServiceDiscoveryResult[] = discoverServices(text, 3)
    if (found.length === 0) {
      updateLast({ label: 'No matching service found', detail: 'Falling back to AI knowledge.', status: 'error' })
      addExecutionLog({ taskId: `t-${Date.now()}`, userRequest: text, status: 'error', cost: 0, result: 'No service found' })
      return false
    }
    const best = found[0]
    const svc = best.service
    updateLast({ label: `Found: ${svc.name}`, detail: `${svc.category} · ${svc.price_usdc > 0 ? svc.price_usdc + ' USDC' : 'Free'}`, status: 'done' })

    // Step 3 — agent wallet balance check (before policy)
    push({ label: 'Checking Agent Wallet balance…', status: 'running' })
    await new Promise(r => setTimeout(r, 150))
    const agentWalletState = useAppStore.getState().agentWallet
    const agentBalance = parseFloat(agentWalletState.balance_usdc || '0')
    if (svc.price_usdc > 0 && !agentWalletState.provisioned) {
      updateLast({ label: 'Agent Wallet not set up', detail: 'Go to Agent Wallet tab to create your wallet.', status: 'error' })
      addExecutionLog({ taskId: `t-${Date.now()}`, userRequest: text, serviceId: svc.service_id, serviceName: svc.name, status: 'blocked', cost: svc.price_usdc, result: 'Agent Wallet not provisioned' })
      return false
    }
    if (svc.price_usdc > 0 && agentBalance < svc.price_usdc) {
      updateLast({ label: 'Insufficient Agent Wallet balance', detail: `Need ${svc.price_usdc} USDC. Wallet has ${agentBalance.toFixed(4)} USDC. Fund your Agent Wallet first.`, status: 'error' })
      addExecutionLog({ taskId: `t-${Date.now()}`, userRequest: text, serviceId: svc.service_id, serviceName: svc.name, status: 'blocked', cost: svc.price_usdc, result: 'Insufficient balance' })
      return false
    }
    updateLast({ label: `Balance: ${agentBalance.toFixed(4)} USDC`, detail: svc.price_usdc > 0 ? `Cost: ${svc.price_usdc} USDC` : 'Free service', status: 'done' })

    // Step 4 — policy check
    push({ label: 'Checking spending policy…', status: 'running' })
    await new Promise(r => setTimeout(r, 200))
    const policy: AgentPolicy = {
      dailyLimit: agentPermissions.dailyLimit,
      dailyUsed: agentDailyUsed,
      perServiceLimit: agentPermissions.perServiceLimit ?? 5,
      requireApprovalAbove: agentPermissions.requireApprovalAbove ?? 5,
      requireApproval: agentPermissions.requireApproval,
      enabled: agentPermissions.enabled,
    }
    const policyResult = checkPolicy(svc, policy)
    if (!policyResult.allowed) {
      updateLast({ label: 'Blocked by policy', detail: policyResult.reason ?? 'Policy limit exceeded', status: 'error' })
      addExecutionLog({ taskId: `t-${Date.now()}`, userRequest: text, serviceId: svc.service_id, serviceName: svc.name, status: 'blocked', cost: svc.price_usdc, result: policyResult.reason ?? 'Blocked' })
      return false
    }
    updateLast({ label: 'Policy approved', detail: svc.price_usdc > 0 ? `Cost: ${svc.price_usdc} USDC` : 'Free service', status: 'done' })

    // Step 4 — confirmation if needed
    if (policyResult.requiresConfirmation && svc.price_usdc > 0) {
      push({ label: `Confirm: use ${svc.name} for ${svc.price_usdc} USDC?`, status: 'pending' })
      setOrchSteps([...steps])
      setAwaitingConfirmation(true)
      await new Promise<void>(resolve => {
        setPendingConfirmCb(() => () => {
          setAwaitingConfirmation(false)
          setPendingConfirmCb(null)
          resolve()
        })
      })
      updateLast({ label: 'Confirmed. Executing service', status: 'done' })
    }

    // Step 5 — execute via orchestrate()
    push({ label: `Executing ${svc.name}…`, status: 'running' })
    // No made-up result: if the service gives nothing back, say so and record nothing as bought.
    let finalResult = `${svc.name} did not return a result for "${text}". You were not charged.`
    let delivered = false
    try {
      const orchResult = await orchestrate(text, policy, (update: OrchestrationUpdate) => {
        updateLast({ label: update.message, status: update.step === 'error' ? 'error' : 'running' })
      }, svc.service_id)
      if (orchResult.result) { finalResult = await resolveServiceSentinel(orchResult.result, text); delivered = true }
    } catch { /* nothing came back: the message above stands */ }

    updateLast({ label: delivered ? 'Service complete' : 'No result', detail: finalResult.slice(0, 80), status: delivered ? 'done' : 'error' })
    const txRef = `nan-${Date.now().toString(36)}`
    addExecutionLog({ taskId: `t-${Date.now()}`, userRequest: text, serviceId: svc.service_id, serviceName: svc.name, status: delivered ? 'complete' : 'error', cost: delivered ? svc.price_usdc : 0, result: finalResult })
    if (delivered && svc.price_usdc > 0) {
      addAgentSpend({ id: `spend-${Date.now()}`, service_id: svc.service_id, service_name: svc.name, amount_usdc: svc.price_usdc, txId: txRef, paid: true, timestamp: new Date().toISOString() })
      // Refresh agent wallet balance after a paid service call
      const { agentWallet: aw, setAgentWallet } = useAppStore.getState()
      if (aw.userToken) {
        fetch('/api/agent-wallet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-user-token': aw.userToken },
          body: JSON.stringify({ action: 'status', userToken: aw.userToken }),
        }).then(r => r.json()).then((d: { balance_usdc?: string; provisioned?: boolean; address?: string; walletId?: string; blockchain?: string; accountType?: string; custodyType?: string; createDate?: string | null; walletState?: string }) => {
          setAgentWallet({ balance_usdc: d.balance_usdc ?? aw.balance_usdc, lastRefreshed: new Date().toISOString() })
        }).catch(() => {})
      }
    }
    addAgentMessage({ role: 'agent', content: finalResult, action: 'info' })
    setTimeout(() => setOrchSteps([]), 3000)
    return true
  }

  // ── Action confirm / execute ────────────────────────────────────────────────
  const handleActionConfirm = async () => {
    if (!pendingAction) return
    setActionExecuting(true); setActionError(undefined); setActionResult(undefined)
    try {
      const store = useAppStore.getState()
      const result = await executeAction(pendingAction, {
        store,
        navigate: (page: string, query?: string) => {
          if (onNavigate) onNavigate(page, query)
        },
        agentWalletUserToken: agentWallet.userToken,
        writeContractAsync,
        connectedAddress: address,
        chainId: chainId ?? 5042,
        isCircleUcwUser,
        isPasskeyUser,
        triggerCircleSend,
        runBridge,
        runSwap,
      })
      // Handle special signal strings from agent-actions executor
      if (result?.startsWith('__AGENT_WALLET_CHALLENGE__:')) {
        const [, rest] = result.split('__AGENT_WALLET_CHALLENGE__:')
        const [challengeId, toAddr, amt, note, reservationId] = rest.split('::')
        addAgentMessage({ role: 'agent', content: `Ready to send **${amt} USDC** to ${toAddr.slice(0,6)}...${toAddr.slice(-4)} via your Agent Wallet. A Circle PIN popup will open to sign the transaction.`, action: 'info' })
        // Use the module-level agent SDK from AgentWalletExperience via store
        const aw = useAppStore.getState().agentWallet
        const sdk = (window as unknown as Record<string, unknown>)._nanAgentSdk as { setAuthentication: (a: { userToken: string; encryptionKey: string }) => void; execute: (id: string, cb: (err: unknown, res: unknown) => void) => void } | undefined
        if (sdk && aw.userToken && aw.encryptionKey) {
          sdk.setAuthentication({ userToken: aw.userToken, encryptionKey: aw.encryptionKey })
          executeWithGuard(sdk, challengeId, (err, res) => {
            if (err) {
              settleAgentReservation(reservationId, false)
              addAgentMessage({ role: 'agent', content: `Transaction signing failed: ${(err as { message?: string })?.message ?? 'Unknown error'}`, action: 'info' })
            } else {
              const tx = (res as { txHash?: string })?.txHash ?? ''
              settleAgentReservation(reservationId, true, tx)
              addAgentMessage({ role: 'agent', content: `Sent **${amt} USDC** to ${toAddr.slice(0,6)}...${toAddr.slice(-4)}!${tx ? ` [View on explorer](https://explorer.arc.io/tx/${tx})` : ''}${note ? `. "${note}"` : ''}`, action: 'info' })
              useAppStore.getState().addActivity({ type: 'sent', description: `Agent Send → ${toAddr.slice(0,8)}…${toAddr.slice(-4)}`, amount: parseFloat(amt), sign: '-', status: 'confirmed', counterparty: toAddr, txHash: tx || undefined, agentInitiated: true })
            }
          })
        } else {
          addAgentMessage({ role: 'agent', content: 'Please open the Agent Wallet tab and re-authenticate to restore signing access, then try again.', action: 'info' })
        }
        setActionExecuting(false)
        setPendingAction(null)
        return
      }
      if (result === '__AGENT_WALLET_FUND__') {
        if (onNavigate) onNavigate('agent-wallet')
        addAgentMessage({ role: 'agent', content: 'Opening your Agent Wallet funding screen.', action: 'info' })
        setActionExecuting(false)
        setPendingAction(null)
        return
      }
      setActionResult(result)
      addAgentMessage({ role: 'agent', content: `Done. ${result}`, action: 'info' })
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Action failed')
    } finally {
      setActionExecuting(false)
    }
  }

  const send = async () => {
    const text = input.trim()
    if (!text) return
    setInput('')
    // Reset any pending action from last turn
    setPendingAction(null); setActionResult(undefined); setActionError(undefined)
    if (sellerAddress && address) {
      const paid = await payX402()
      if (!paid) { addAgentMessage({ role:'agent', content:'Payment of 0.001 USDC required. Approve in your wallet.', action:'info' }); return }
    }
    addAgentMessage({ role:'user', content:text })
    scrollToBottom()

    // Choose a contextual loading message
    const lower = text.toLowerCase()
    if (/balance|wallet|usdc|fund/.test(lower))      setLoadingMessage('Checking your balance...')
    else if (/swap|quote|rate|convert/.test(lower))   setLoadingMessage('Getting the latest quote...')
    else if (/send|transfer|pay/.test(lower))         setLoadingMessage('Checking your Agent Wallet...')
    else if (/policy|limit|spending/.test(lower))     setLoadingMessage('Checking your spending policy...')
    else if (/bridge|cctp/.test(lower))               setLoadingMessage('Connecting to the bridge...')
    else if (/service|search|find|research/.test(lower)) setLoadingMessage('Finding the right service...')
    else                                               setLoadingMessage('Let me check on that...')

    setTyping(true)
    setOrchSteps([])

    // LLM first — handles all general questions including flights, rates, research
    // Allow for both Circle email users (auth) and wagmi/passkey users (address)
    try {
      if (backendConfigured()) {
        const msgs: Array<{role:'user'|'assistant';content:string}> = [
          ...agentMessages.filter(m=>m.role==='user'||m.role==='agent').slice(-10).map<{role:'user'|'assistant';content:string}>(m=>({role:(m.role==='agent'?'assistant':'user'),content:m.content})),
          {role:'user',content:text},
        ]
        const storeSnap = useAppStore.getState()
        // Build cross-chain summary string for the LLM
        const crossChainEntries = Object.entries(storeSnap.crossChainBalances)
          .filter(([, bal]) => parseFloat(bal) > 0)
        const crossChainSummary = crossChainEntries.length > 0
          ? crossChainEntries.map(([chain, bal]) => `${chain}: ${bal} USDC`).join(', ')
          : 'no balances on other chains yet'
        const totalCrossChain = crossChainEntries
          .reduce((sum, [, bal]) => sum + parseFloat(bal), 0)
          .toFixed(2)

        // Build rich context — NAN Agent now sees the full platform state
        const recentActivity = storeSnap.activity.slice(0, 10).map(a => ({
          type: a.type,
          amount: a.amount,
          sign: a.sign,
          description: a.description,
          counterparty: a.counterparty,
          timestamp: a.timestamp instanceof Date ? a.timestamp.toISOString() : String(a.timestamp),
          status: a.status,
          txHash: a.txHash,
        }))
        const recurringTasks = storeSnap.recurringTasks.map(t => ({
          name: t.name,
          recipient: t.recipient,
          amount: t.amount,
          frequency: t.frequency,
          active: t.active,
          nextRunAt: t.nextRunAt,
          runCount: t.runCount,
        }))
        const openPaymentRequests = storeSnap.paymentRequests
          .filter(p => p.status === 'pending' || p.status === 'viewed')
          .slice(0, 10)
          .map(p => ({ refNumber: p.refNumber, title: p.title, amount: p.amount, status: p.status, dueDate: p.dueDate }))
        const recentInvoices = storeSnap.invoices.slice(0, 5).map(inv => ({
          number: inv.number,
          customerName: inv.customerName,
          total: inv.total,
          status: inv.status,
          dueDate: inv.dueDate,
          amountDue: inv.amountDue,
        }))
        const recentAgentActions = storeSnap.agentExecutionLog.slice(0, 5).map(e => ({
          userRequest: e.userRequest,
          serviceName: e.serviceName,
          status: e.status,
          cost: e.cost,
          timestamp: e.timestamp instanceof Date ? e.timestamp.toISOString() : String(e.timestamp),
        }))

        // Transaction commands ("send 5 USDC to @ada", "swap…", "bridge…") are recognised right here on the
        // device — instant, and independent of the chat service, which can be slow, rate-limited or gated.
        const directLocal = detectDirectAction(text)
        const res = directLocal
          ? ({ reply: directLocal.reply, action: directLocal.action, service_used: null } as unknown as Awaited<ReturnType<typeof nanChat>>)
          : await nanChat({
          messages: msgs,
          usdcBal: storeSnap.mainWalletBalance,
          userAddress: address ?? auth?.walletAddress ?? '',
          sessionToken: auth?.sessionToken,
          context: {
            // Browser-detected IANA timezone so the backend localises date/time
            timezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return 'UTC' } })(),
            mainBalance: storeSnap.mainWalletBalance,
            mainAddress: address ?? auth?.walletAddress ?? '',
            isPasskeyUser: auth?.isPasskeyUser ?? false,
            isCircleUcwUser: !!(auth?.userToken && !auth?.isPasskeyUser),
            agentBalance: agentWallet.balance_usdc ?? '0',
            agentAddress: agentWallet.address,
            agentWalletProvisioned: agentWallet.provisioned,
            agentWalletId: agentWallet.walletId,
            agentWalletBlockchain: agentWallet.blockchain,
            agentWalletAccountType: agentWallet.accountType,
            dailyLimit: agentPermissions.dailyLimit,
            perTxLimit: agentPermissions.perTxLimit,
            perServiceLimit: agentPermissions.perServiceLimit,
            remainingToday: Math.max(0, agentPermissions.dailyLimit - agentDailyUsed),
            agentEnabled: agentPermissions.enabled,
            requireApproval: agentPermissions.requireApproval,
            requireApprovalAbove: agentPermissions.requireApprovalAbove,
            autoApproveUnder: agentPermissions.autoApproveUnder,
            agentDailyUsed,
            crossChainBalances: storeSnap.crossChainBalances,
            crossChainSummary,
            totalCrossChainBalance: totalCrossChain,
            recentActivity,
            recurringTasks,
            openPaymentRequests,
            recentInvoices,
            recentAgentActions,
            displayName: storeSnap.profile.displayName || undefined,
            nanHandle: storeSnap.nanHandle || undefined,
            contactCount: storeSnap.contacts.length,
            contacts: storeSnap.contacts.slice(0, 10).map(c => ({ name: c.name, address: c.address })),
            unreadNotifications: storeSnap.unreadCount,
          },
        })
        setTyping(false)
        // Sanitise any leaked internal command syntax before showing to user
        const clean = res.reply.replace(/__[A-Z_]+__:[a-z\-]+/g, '').trim()
        const SERVICE_LABELS: Record<string, string> = {
          'coingecko-prices': 'CoinGecko live prices',
          'exchangerate-fx': 'ExchangeRate-API live rates',
          'skyscanner-flights': 'Skyscanner flight search',
          'amadeus-hotels': 'Amadeus hotel search',
          'github-code-search': 'GitHub search',
          'perplexity-research': 'Perplexity deep research',
          'brave-search': 'Brave Search',
          'serper-search': 'Google Search via Serper',
          'alibaba-suppliers': 'Supplier directory',
          'openai-completion': 'OpenAI',
          'duckduckgo-instant': 'DuckDuckGo',
        }
        const serviceLabel = res.service_used ? (SERVICE_LABELS[res.service_used] ?? res.service_used) : undefined
        addAgentMessage({
          role: 'agent',
          content: clean || (/__[A-Z_]+__/.test(res.reply) ? "I couldn't finish that just now. Please try again." : res.reply),
          action: 'info',
          serviceSource: serviceLabel,
          marketplaceServices: res.marketplace_services,
        })
        // "Use it" / "use the service" — trigger service execution on last discovered service
        const lowerInput = text.toLowerCase()
        if (/^(use it|use the service|use this service|yes use|proceed|go ahead|use that)\.?$/i.test(lowerInput.trim()) || /use (it|the service|this service)$/i.test(lowerInput)) {
          // Find the last marketplace service from previous messages
          const lastSvcMsg = [...agentMessages].reverse().find(m => m.marketplaceServices && m.marketplaceServices.length > 0)
          const lastSvc = lastSvcMsg?.marketplaceServices?.[0]
          if (lastSvc) {
            const lastUserQ = agentMessages.filter(m => m.role === 'user').slice(-3)[0]?.content ?? text
            void runServiceExecution({ svcId: null, endpoint: lastSvc.endpoint, query: lastUserQ })
          }
        }

        // Parse and handle action block
        if (res.action) {
          let parsed = parseAction(res.action)
          // "@aunty" / "Ada" → real 0x address BEFORE showing the confirmation card
          if (parsed) {
            try { parsed = await resolveActionRecipients(parsed, useAppStore.getState()) }
            catch (resolveErr) {
              addAgentMessage({ role: 'agent', content: resolveErr instanceof Error ? resolveErr.message : 'I could not work out who to send to.', action: 'info' })
              setTimeout(scrollToBottom, 50)
              parsed = null
            }
          }
          if (parsed) {
            // swap_start from the Agent Wallet → inline swap card in chat.
            // Main-wallet swaps open the Swap tab pre-filled (handled by executeAction below).
            if (parsed.action === 'swap_start' && parsed.params.source === 'agent' && agentWallet.provisioned) {
              setInlineSwap({
                fromToken: parsed.params.fromToken ?? 'USDC',
                toToken:   parsed.params.toToken   ?? 'USDC',
                amount:    parsed.params.amount     ?? '',
              })
            } else {
              // Determine whether this send can be executed autonomously:
              // - user gave an unambiguous explicit command (no question word, has address+amount)
              // - action is a financial send (send_usdc / agent_send / ucw_send)
              // - all client-side policy checks pass
              const isSendAction = parsed.action === 'send_usdc' || parsed.action === 'agent_send' || parsed.action === 'ucw_send'
              const lowerText = text.toLowerCase()
              const isExplicitCommand = !lowerText.startsWith('?') && !/^(how|what|why|where|when|can|could|is|are|does|do|which|would|should)\b/.test(lowerText) && /\b(send|pay|transfer)\b/.test(lowerText)
              const storeForCheck = useAppStore.getState()
              const permsForCheck = storeForCheck.agentPermissions

              let autonomousOk = false
              if (isSendAction && isExplicitCommand) {
                const txAmt = parseFloat(('params' in parsed && 'amount' in parsed.params ? parsed.params.amount : '') as string) || 0
                const spendLogForCheck = storeForCheck.agentSpendLog
                const nowMs = Date.now()
                const DAY_MS = 86_400_000, WEEK_MS = 7 * DAY_MS, MONTH_MS = 30 * DAY_MS
                const spentDay   = spendLogForCheck.filter(s => nowMs - new Date(s.timestamp).getTime() < DAY_MS).reduce((t, s) => t + s.amount_usdc, 0)
                const spentWeek  = spendLogForCheck.filter(s => nowMs - new Date(s.timestamp).getTime() < WEEK_MS).reduce((t, s) => t + s.amount_usdc, 0)
                const spentMonth = spendLogForCheck.filter(s => nowMs - new Date(s.timestamp).getTime() < MONTH_MS).reduce((t, s) => t + s.amount_usdc, 0)
                const spentTotal = spendLogForCheck.reduce((t, s) => t + s.amount_usdc, 0)
                const policyOk = txAmt > 0
                  && (permsForCheck.perTxLimit   <= 0 || txAmt <= permsForCheck.perTxLimit)
                  && (permsForCheck.dailyLimit    <= 0 || spentDay   + txAmt <= permsForCheck.dailyLimit)
                  && (permsForCheck.weeklyLimit   <= 0 || spentWeek  + txAmt <= permsForCheck.weeklyLimit)
                  && (permsForCheck.monthlyLimit  <= 0 || spentMonth + txAmt <= permsForCheck.monthlyLimit)
                  && (permsForCheck.overallLimit  <= 0 || spentTotal + txAmt <= permsForCheck.overallLimit)
                autonomousOk = policyOk
              }

              const needsCard = requiresConfirmation(parsed, autonomousOk)

              if (!needsCard) {
                // Execute immediately (non-financial actions OR autonomous sends that pass policy)
                try {
                  const store = useAppStore.getState()
                  const result = await executeAction(parsed, {
                    store,
                    navigate: (page: string, query?: string) => { if (onNavigate) onNavigate(page, query) },
                    agentWalletUserToken: agentWallet.userToken,
                    writeContractAsync,
                    connectedAddress: address,
                    chainId: chainId ?? 5042,
                    isCircleUcwUser,
                    isPasskeyUser,
                    triggerCircleSend,
                    runBridge,
                    runSwap,
                    autonomousExecution: autonomousOk,
                  })
                  // Handle special signal strings
                  if (result === '__AGENT_WALLET_FUND__') {
                    if (onNavigate) onNavigate('agent-wallet')
                    addAgentMessage({ role: 'agent', content: 'Opening your Agent Wallet funding screen.', action: 'info' })
                  } else if (result?.startsWith('__SHOW_QR__:')) {
                    const [, rest] = result.split('__SHOW_QR__:')
                    const [addr] = rest.split('::')
                    addAgentMessage({ role: 'agent', content: `Opening your receive QR code${addr ? ` for address ${addr.slice(0,6)}...${addr.slice(-4)}` : ''}.`, action: 'info' })
                    if (onNavigate) onNavigate('wallet')
                  } else if (result?.startsWith('__AGENT_WALLET_CHALLENGE__:')) {
                    // UCW PIN required — hand off to the challenge flow
                    const [, rest] = result.split('__AGENT_WALLET_CHALLENGE__:')
                    const [challengeId, toAddr, amt, note, reservationId] = rest.split('::')
                    addAgentMessage({ role: 'agent', content: `Ready to send **${amt} USDC** to ${toAddr.slice(0,6)}...${toAddr.slice(-4)} from your Agent Wallet. A Circle PIN popup will open to sign the transaction.`, action: 'info' })
                    const aw = useAppStore.getState().agentWallet
                    const sdk = (window as unknown as Record<string, unknown>)._nanAgentSdk as { setAuthentication: (a: { userToken: string; encryptionKey: string }) => void; execute: (id: string, cb: (err: unknown, res: unknown) => void) => void } | undefined
                    if (sdk && aw.userToken && aw.encryptionKey) {
                      sdk.setAuthentication({ userToken: aw.userToken, encryptionKey: aw.encryptionKey })
                      executeWithGuard(sdk, challengeId, (err, res) => {
                        if (err) {
                          settleAgentReservation(reservationId, false)
                          addAgentMessage({ role: 'agent', content: `Transaction signing failed: ${(err as { message?: string })?.message ?? 'Unknown error'}`, action: 'info' })
                        } else {
                          const tx = (res as { txHash?: string })?.txHash ?? ''
                          settleAgentReservation(reservationId, true, tx)
                          addAgentMessage({ role: 'agent', content: [
                            '**Transaction confirmed**',
                            `• Amount: ${amt} USDC`,
                            `• Asset: USDC on Arc`,
                            `• Recipient: ${toAddr}`,
                            `• Source wallet: Agent Wallet`,
                            `• Network: Arc`,
                            `• Status: Confirmed`,
                            tx ? `• Tx hash: ${tx}` : '',
                            tx ? `• [View on explorer](https://explorer.arc.io/tx/${tx})` : '',
                          ].filter(Boolean).join('\n'), action: 'info' })
                          useAppStore.getState().addActivity({ type: 'sent', description: `Agent Send → ${toAddr.slice(0,8)}…${toAddr.slice(-4)}`, amount: parseFloat(amt), sign: '-', status: 'confirmed', counterparty: toAddr, txHash: tx || undefined, agentInitiated: true })
                          if (note) { /* note recorded in activity description already */ }
                        }
                      })
                    } else {
                      addAgentMessage({ role: 'agent', content: 'Please open the Agent Wallet tab and re-authenticate to restore signing access, then try again.', action: 'info' })
                    }
                  } else {
                    addAgentMessage({ role:'agent', content: result, action:'info' })
                  }
                } catch (e) {
                  addAgentMessage({ role:'agent', content: `Action failed: ${e instanceof Error ? e.message : 'Unknown error'}`, action:'info' })
                }
                setTimeout(scrollToBottom, 50)
              } else {
                // Show confirmation card (non-autonomous sends, policy-gated actions, etc.)
                setPendingAction(parsed)
                setTimeout(scrollToBottom, 50)
              }
            }
          }
        }
        return
      }
    } catch (chatErr) {
      console.warn('[agent] chat request failed. Using the offline fallback', chatErr)
      // LLM call failed — try orchestration for service-like queries, then
      // show an inline keyword-based reply so the user never sees an error card
      const needsService = /flight|hotel|search|research|find|book|supplier|price|compare|weather|news|data|job|career|invoice|translate|image|video|check|lookup/i.test(text)
      if (needsService && agentPermissions.enabled) {
        setTyping(false)
        const handled = await runOrchestration(text)
        if (handled) return
      }
      setTyping(false)

      // Inline keyword fallback — answers balance, activity, recurring directly from store
      const lower = text.toLowerCase()
      const storeSnap2 = useAppStore.getState()
      const mainBal = parseFloat(storeSnap2.mainWalletBalance || '0').toFixed(2)
      const agentBal2 = parseFloat(agentWallet.balance_usdc || '0').toFixed(2)

      if (/balance|how much|my usdc/.test(lower)) {
        addAgentMessage({ role: 'agent', content: `Your main wallet has **${mainBal} USDC** on Arc. Your Agent Wallet has **${agentBal2} USDC**.`, action: 'info' })
      } else if (/recent|activity|transaction|history/.test(lower)) {
        const acts = storeSnap2.activity.slice(0, 5)
        if (acts.length > 0) {
          const lines = acts.map((a, i) => `${i + 1}. ${a.sign}${a.amount.toFixed ? a.amount.toFixed(2) : a.amount} USDC. ${a.description} (${a.status})`).join('\n')
          addAgentMessage({ role: 'agent', content: `Here are your last ${acts.length} transactions:\n\n${lines}`, action: 'info' })
        } else {
          addAgentMessage({ role: 'agent', content: "You don't have any transactions yet.", action: 'info' })
        }
      } else if (/recurring|scheduled/.test(lower)) {
        const tasks = storeSnap2.recurringTasks
        if (tasks.length > 0) {
          const lines = tasks.map((t, i) => `${i + 1}. "${t.name}". ${t.amount} USDC ${t.frequency} (${t.active ? 'active' : 'paused'})`).join('\n')
          addAgentMessage({ role: 'agent', content: `You have ${tasks.length} recurring payment${tasks.length > 1 ? 's' : ''}:\n\n${lines}`, action: 'info' })
        } else {
          addAgentMessage({ role: 'agent', content: "No recurring payments set up yet. Say \"add a weekly payment of 5 USDC to 0x...\" to create one.", action: 'info' })
        }
      } else if (/statement|download.*statement|export|csv|pdf/.test(lower)) {
        addAgentMessage({ role: 'agent', content: "You can download your full transaction statement from the **Exports** page. Tap the menu and go to **Exports** to download a CSV or PDF of your activity.", action: 'info' })
      } else if (/send|pay|transfer/.test(lower)) {
        // Try to parse address and amount from the message
        const addrMatch = text.match(/0x[a-fA-F0-9]{40}/)
        const amtMatch = text.match(/(\d+(?:\.\d+)?)\s*usdc/i) ?? text.match(/(\d+(?:\.\d+)?)\s+usdc/i) ?? text.match(/send\s+(\d+(?:\.\d+)?)/i)
        if (addrMatch && amtMatch) {
          const toAddress = addrMatch[0]
          const amount = amtMatch[1]
          addAgentMessage({ role: 'agent', content: `Sending **${amount} USDC** to ${toAddress.slice(0,6)}...${toAddress.slice(-4)}. Please confirm below.`, action: 'info' })
          setPendingAction({ action: 'send_usdc', params: { toAddress, amount } })
          setTimeout(scrollToBottom, 50)
        } else {
          addAgentMessage({ role: 'agent', content: "I couldn't reach the AI service just now, so I can only handle exact commands. Try: \"Send 10 USDC to @name\" or \"Send 10 USDC to 0x…\" (a 0x address or a @name), or try again in a moment.", action: 'info' })
        }
      } else if (/bridge/.test(lower)) {
        addAgentMessage({ role: 'agent', content: "You can bridge USDC to other chains from the **Bridge** page. Tell me the chain and amount. For example: \"Bridge 20 USDC to Base\"", action: 'info' })
      } else if (/swap/.test(lower)) {
        addAgentMessage({ role: 'agent', content: "You can swap tokens from the **Swap** page. Tell me what you want to swap. For example: \"Swap 10 USDC to ETH\"", action: 'info' })
      } else if (/payment request|invoice/.test(lower)) {
        addAgentMessage({ role: 'agent', content: "You can create and manage payment requests from the **Payment Requests** page. Tell me the amount and I'll set one up. For example: \"Create a payment request for 50 USDC\"", action: 'info' })
      } else if (/hello|hi|hey|good morning|good afternoon|good evening/.test(lower)) {
        addAgentMessage({ role: 'agent', content: `Hey! I'm Nαn, your financial assistant. Your main wallet has **${mainBal} USDC**. What can I help you with today?`, action: 'info' })
      } else {
        const errMsg = chatErr instanceof Error ? chatErr.message : 'Unknown error'
        console.warn('Nαn chat fallback triggered:', errMsg)
        addAgentMessage({ role: 'agent', content: `I can help you with your balance, recent transactions, recurring payments, sending USDC, bridging, swapping, payment requests, and downloading statements. What would you like to do?`, action: 'info' })
      }
      return
    }
  }

  // ── Pictures, documents and voice notes ──
  const imageInput = useRef<HTMLInputElement>(null)
  const docInput = useRef<HTMLInputElement>(null)
  const [recording, setRecording] = useState<number | null>(null)
  const recRef = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: ReturnType<typeof setInterval>; cancel: boolean; start: number } | null>(null)

  const sendFiles = (files: FileList | null, kind: 'image' | 'document') => {
    if (!files?.length) return
    let sent = 0
    for (const f of Array.from(files)) {
      if (f.size > 10 * 1024 * 1024) { toast.error(`${f.name} is larger than 10 MB`); continue }
      addAgentMessage({ role: 'user', content: '', attachment: { kind, name: f.name, url: URL.createObjectURL(f), size: f.size } })
      sent++
    }
    if (sent) {
      addAgentMessage({ role: 'agent', content: `I received ${sent === 1 ? 'your file' : `${sent} files`}. I can only read text messages for now, so tell me what you need help with.`, action: 'info' })
      scrollToBottom()
    }
  }

  const stopRecording = (cancel: boolean) => {
    const st = recRef.current
    if (!st) return
    st.cancel = cancel
    if (st.mr.state !== 'inactive') st.mr.stop()
  }
  useEffect(() => () => { const st = recRef.current; if (st) { st.cancel = true; if (st.mr.state !== 'inactive') st.mr.stop() } }, [])

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast.error('Voice notes are not available in this browser'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      const start = Date.now()
      const st = {
        mr, stream, chunks, cancel: false, start,
        timer: setInterval(() => { const secs = Math.floor((Date.now() - start) / 1000); setRecording(secs); if (secs >= 180) stopRecording(false) }, 500),
      }
      mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      mr.onstop = () => {
        clearInterval(st.timer)
        stream.getTracks().forEach(t => t.stop())
        recRef.current = null
        setRecording(null)
        if (st.cancel || !chunks.length) return
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' })
        addAgentMessage({ role: 'user', content: '', attachment: { kind: 'voice', name: 'Voice note', url: URL.createObjectURL(blob), seconds: Math.max(1, Math.round((Date.now() - start) / 1000)) } })
        addAgentMessage({ role: 'agent', content: 'I got your voice note. I cannot listen to audio yet, so please type what you need.', action: 'info' })
        scrollToBottom()
      }
      recRef.current = st
      mr.start()
      setRecording(0)
    } catch {
      toast.error('Allow microphone access to send a voice note')
    }
  }
  const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`


  return (
    /* Full-height flex column — fills whatever AgentPage gives it */
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>

      {/* ── x402 notice (shrinks, never pushes layout) ── */}
      {sellerAddress && (
        <div style={{ flexShrink: 0, display:'flex', alignItems:'center', gap:8, padding:'7px 14px', background:SURFACE, borderBottom:`1px solid ${BORDER}` }}>
          <Coins size={13} color={BLACK} />
          <span style={{ fontSize:11, color:TEXT2, fontFamily:F }}>
            <strong style={{ color:BLACK }}>x402</strong> · 0.001 USDC per message · paid onchain
          </span>
          {x402Paying && <Loader2 size={11} color={BLACK} style={{ marginLeft:'auto', animation:'spin 1s linear infinite' }} />}
        </div>
      )}

      {/* ── Scrollable message list (the ONLY scrollable area) ── */}
      <div
        ref={listRef}
        onScroll={handleScroll}
        style={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          padding: '10px 12px 6px',
          backgroundColor: C.bg,
          backgroundImage: currencyPattern(C.isDark),
          scrollbarWidth: 'none',
          WebkitOverflowScrolling: 'touch' as React.CSSProperties['WebkitOverflowScrolling'],
          msOverflowStyle: 'none',
        }}
      >
        {agentMessages.map(msg => (
          <MsgBubble
            key={msg.id}
            msg={msg}
            onApprove={approveAgentPurchase}
            onReject={rejectAgentPurchase}
            onUseService={(s) => {
              addAgentMessage({ role: 'user', content: `Use ${s.provider}` })
              addAgentMessage({ role: 'agent', content: `Sure. Let me check the service details and your Agent Wallet.`, action: 'info' })
              scrollToBottom()
              // Derive a reasonable query from the last user message
              const lastUserMsg = agentMessages.filter(m => m.role === 'user').slice(-2)[0]?.content ?? `use ${s.provider}`
              void runServiceExecution({
                svcId: null,
                endpoint: s.endpoint,
                query: lastUserMsg,
              })
            }}
            onInspectService={(s) => {
              addAgentMessage({ role: 'user', content: `Inspect ${s.provider}` })
              addAgentMessage({
                role: 'agent',
                content: `**${s.provider}**\n\nCategory: ${s.category_label}\n${s.description}\n\nEndpoint: ${s.method} ${s.endpoint}\nPricing: ${s.pricing}\nPayment: ${s.payment_scheme === 'x402' ? 'Circle x402 Nanopayment (Base network)' : s.payment_scheme}\n${s.payment_address ? `Payment address: ${s.payment_address.slice(0, 8)}...${s.payment_address.slice(-6)}` : ''}${s.provider_docs ? `\nDocs: ${s.provider_docs}` : ''}`,
                action: 'info',
              })
            }}
          />
        ))}
        {orchSteps.length > 0 && (
          <OrchestratorStream
            steps={orchSteps}
            awaitingConfirmation={awaitingConfirmation}
            onConfirm={() => pendingConfirmCb && pendingConfirmCb()}
            onCancel={() => {
              setAwaitingConfirmation(false)
              setPendingConfirmCb(null)
              setOrchSteps([])
              addAgentMessage({ role:'agent', content:'Service call cancelled.', action:'info' })
            }}
          />
        )}
        {/* Service execution flow — shown when user taps "Use service" */}
        {serviceExecState.phase !== 'idle' && (
          <ServiceExecutionFlow
            state={serviceExecState}
            onConfirm={() => {
              const p = pendingServiceRef.current
              if (!p) return
              void runServiceExecution({ ...p, confirmed: true })
            }}
            onCancel={() => {
              setServiceExecState({ phase: 'idle' })
              addAgentMessage({ role:'agent', content:'Cancelled. I didn\'t send any payment.', action:'info' })
            }}
          />
        )}
        {pendingAction && (
          <ActionConfirmCard
            action={pendingAction}
            executing={actionExecuting}
            result={actionResult}
            error={actionError}
            onConfirm={() => void handleActionConfirm()}
            onCancel={() => {
              setPendingAction(null); setActionResult(undefined); setActionError(undefined)
              addAgentMessage({ role:'agent', content:'Action cancelled.', action:'info' })
            }}
          />
        )}
        {typing && (
          <div style={{ display:'flex', alignItems:'flex-end', gap:7 }}>
            <BotAvatar size={30} />
            {/* Typing bubble */}
            <div style={{ background:SURF, border:`1px solid ${BDR}`, borderRadius:18, borderBottomLeftRadius:4, padding:'11px 16px', display:'flex', alignItems:'center', gap:5 }}>
              <span style={{ width:7, height:7, borderRadius:'50%', background:TEXT3, display:'inline-block', animation:'nanTyping 1.2s ease-in-out infinite', animationDelay:'0s' }} />
              <span style={{ width:7, height:7, borderRadius:'50%', background:TEXT3, display:'inline-block', animation:'nanTyping 1.2s ease-in-out infinite', animationDelay:'0.2s' }} />
              <span style={{ width:7, height:7, borderRadius:'50%', background:TEXT3, display:'inline-block', animation:'nanTyping 1.2s ease-in-out infinite', animationDelay:'0.4s' }} />
            </div>
          </div>
        )}
        {/* ── Inline swap UI — appears in conversation after swap_start ── */}
        {inlineSwap && !agentWallet.provisioned && (
          // Passkey/wagmi users: navigate to Swap tab instead of inline swap
          (() => {
            // Navigate immediately and clear
            if (onNavigate) {
              useAppStore.getState().setSwapPrefill({ fromToken: inlineSwap.fromToken, toToken: inlineSwap.toToken, amount: inlineSwap.amount })
              onNavigate('swap')
            }
            setTimeout(() => setInlineSwap(null), 100)
            return null
          })()
        )}
        {inlineSwap && agentWallet.provisioned && (
          <div style={{ paddingLeft:36, paddingRight:4 }}>
            <InlineChatSwap
              fromToken={inlineSwap.fromToken}
              toToken={inlineSwap.toToken}
              amount={inlineSwap.amount}
              agentUserToken={agentWallet.userToken ?? ''}
              agentAddress={agentWallet.address ?? ''}
              agentBalance={agentWallet.balance_usdc ?? '0'}
              onDone={(msg) => {
                setInlineSwap(null)
                addAgentMessage({ role:'agent', content: msg, action:'info' })
                const store = useAppStore.getState()
                store.addAgentSpend({ id:`spend-${Date.now()}`, service_id:'agent-swap', service_name:`Swap ${inlineSwap.amount} ${inlineSwap.fromToken} → ${inlineSwap.toToken}`, amount_usdc: parseFloat(inlineSwap.amount)||0, paid:true, timestamp:new Date().toISOString() })
                store.addActivity({ type:'swap', description:`Agent Swap: ${inlineSwap.amount} ${inlineSwap.fromToken} → ${inlineSwap.toToken}`, amount:parseFloat(inlineSwap.amount)||0, sign:'-', status:'confirmed', counterparty:inlineSwap.toToken })
              }}
              onCancel={() => {
                setInlineSwap(null)
                addAgentMessage({ role:'agent', content:'Swap cancelled.', action:'info' })
              }}
            />
          </div>
        )}
        {/* Scroll anchor */}
        <div ref={endRef} style={{ height: 1 }} />
      </div>

      {/* ── "New message" indicator — appears when user has scrolled up ── */}
      {showNewMsg && (
        <button
          onClick={scrollToBottom}
          style={{
            position: 'absolute',
            bottom: 72, /* sits above composer */
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '7px 16px',
            borderRadius: 20,
            background: BLUE,
            border: 'none',
            color: '#fff',
            fontSize: 12, fontWeight: 600,
            cursor: 'pointer',
            fontFamily: F,
            boxShadow: '0 4px 16px rgba(18,89,245,0.35)',
            zIndex: 10,
            whiteSpace: 'nowrap',
          }}
        >
          ↓ New message
        </button>
      )}

      {/* ── Composer: a pill for the message, picture and document buttons, and one round button (send, or record a voice note) ── */}
      <input ref={imageInput} type="file" accept="image/*" multiple hidden onChange={e => { sendFiles(e.target.files, 'image'); e.target.value = '' }} />
      <input ref={docInput} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.ppt,.pptx" multiple hidden onChange={e => { sendFiles(e.target.files, 'document'); e.target.value = '' }} />
      <div style={{
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 10px 10px',
        background: C.bg,
      }}>
        <div style={{
          flex: 1, minWidth: 0,
          display: 'flex', alignItems: 'center', gap: 2,
          background: SURF2,
          borderRadius: 26,
          padding: '0 6px 0 16px',
          height: 48,
        }}>
          {recording !== null ? (
            <>
              <span aria-hidden style={{ width: 9, height: 9, borderRadius: '50%', background: '#DC2626', flexShrink: 0, marginRight: 8 }} />
              <span style={{ flex: 1, fontSize: 14.5, color: BLACK, fontVariantNumeric: 'tabular-nums' }}>Recording {mmss(recording)}</span>
              <button onClick={() => stopRecording(true)} aria-label="Cancel voice note" style={{ width: 36, height: 36, borderRadius: '50%', background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
                <Trash2 size={19} color={TEXT2} />
              </button>
            </>
          ) : (
            <>
              <input
                className="nan-bare-input"
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() } }}
                placeholder="Message"
                aria-label="Message Nαn AI"
                style={{ flex: 1, minWidth: 0, height: 44, padding: 0, fontFamily: F, fontSize: 15, color: BLACK }}
              />
              {x402Paying && <Loader2 size={13} color={TEXT3} style={{ flexShrink: 0, animation: 'spin 1s linear infinite' }} />}
              <button onClick={() => docInput.current?.click()} aria-label="Attach a document" title="Document" style={{ width: 36, height: 36, borderRadius: '50%', background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0, flexShrink: 0 }}>
                <Paperclip size={20} color={TEXT2} />
              </button>
              <button onClick={() => imageInput.current?.click()} aria-label="Send a picture" title="Picture" style={{ width: 36, height: 36, borderRadius: '50%', background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0, flexShrink: 0 }}>
                <ImageIcon size={20} color={TEXT2} />
              </button>
              <button onClick={() => { if (window.confirm('Clear this chat? Your messages with Nαn AI will be removed.')) clearAgentMessages() }} aria-label="Clear chat" title="Clear chat" style={{ width: 36, height: 36, borderRadius: '50%', background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0, flexShrink: 0 }}>
                <Trash2 size={18} color={TEXT3} />
              </button>
            </>
          )}
        </div>

        {recording !== null || !input.trim() ? (
          <button onClick={() => (recording !== null ? stopRecording(false) : void startRecording())} aria-label={recording !== null ? 'Send voice note' : 'Record a voice note'}
            style={{ width: 48, height: 48, borderRadius: '50%', background: BLUE, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
            {recording !== null ? <Send size={20} color="#fff" style={{ marginLeft: 2 }} /> : <Mic size={21} color="#fff" />}
          </button>
        ) : (
          <button onClick={() => void send()} disabled={typing || x402Paying} aria-label="Send"
            style={{ width: 48, height: 48, borderRadius: '50%', background: BLUE, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
            <Send size={20} color="#fff" style={{ marginLeft: 2 }} />
          </button>
        )}
      </div>
    </div>
  )
}

// ── Pattern detection helpers ─────────────────────────────────────────────────
