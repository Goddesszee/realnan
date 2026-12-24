/**
 * api/chat.ts — NAN AI Agent chat endpoint (v2 — full intelligence upgrade)
 *
 * POST /api/chat
 * Body: { message, history?, messages?, context?, usdcBal?, userAddress? }
 *
 * LLM: OpenAI GPT-4o (OPENAI_API_KEY) → static keyword fallback
 *
 * What's new in v2:
 *   - Full NAN platform awareness in system prompt
 *   - Rich context: activity, recurring tasks, payment requests, invoices,
 *     agent wallet, policy, cross-chain balances, notifications
 *   - 12 new action types: gateway_deposit, gateway_transfer,
 *     create_payment_request, create_invoice, cancel_recurring,
 *     check_balance, request_payment_link, ucw_send, ucw_bridge,
 *     ucw_swap, ucw_gateway_deposit, show_qr
 *   - Intent → live-data routing expanded to cover all NAN features
 *   - x402 payment gate (optional, requires SELLER_ADDRESS env var)
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { getCaller, limit, sameSiteOnly } from './_caller.js'
import type { MarketplaceServiceCard } from './agent-wallet.js'
import { detectDirectAction } from '../src/lib/agent-intents.js'

// ── action block parser ───────────────────────────────────────────────────────
function extractAction(raw: string): { text: string; action: Record<string, unknown> | null } {
  const match = raw.match(/```nan-action\s*\n([\s\S]*?)\n```/)
  if (!match) return { text: raw.trim(), action: null }
  const text = raw.replace(/```nan-action[\s\S]*?```/, '').trim()
  try {
    return { text, action: JSON.parse(match[1].trim()) as Record<string, unknown> }
  } catch {
    return { text, action: null }
  }
}

// ── deterministic intent parsing ──────────────────────────────────────────────
// Clear transaction commands must never depend on the LLM remembering to emit an
// action block (past assistant turns in history have their blocks stripped, so the
// model learns to just say "I will do that"). Parse the common ones directly.
// ── marketplace intent detection ──────────────────────────────────────────────
function detectMarketplaceIntent(message: string): string | null {
  const m = message.toLowerCase()
  if (/find (me )?(a |an |some )?service|search (for )?service|what services|which services|services.*agent (can |use|do)|show.*services|browse services|discover services|list.*services|available services/.test(m)) {
    const afterThat = m.match(/service[s]?\s+(that\s+)?(can\s+)?(.+)/)
    if (afterThat?.[3]) return afterThat[3].replace(/\?/g, '').trim()
    const beforeService = m.match(/find\s+(?:me\s+)?(?:a\s+|an\s+|some\s+)?(.+?)\s+service/)
    if (beforeService?.[1] && beforeService[1] !== 'a' && beforeService[1] !== 'an') return beforeService[1].trim()
    return 'general'
  }
  if (/find\s+(?:a\s+)?(?:service|something|tool|api)\s+(?:for|that|to)\s+(.+)/.test(m)) {
    return m.match(/find\s+(?:a\s+)?(?:service|something|tool|api)\s+(?:for|that|to)\s+(.+)/)?.[1]?.replace(/\?/g, '').trim() ?? 'general'
  }
  if (/(?:i need|looking for|help with|want)\s+(?:a\s+|an\s+)?(.+?)\s+service/.test(m)) {
    return m.match(/(?:i need|looking for|help with|want)\s+(?:a\s+|an\s+)?(.+?)\s+service/)?.[1]?.trim() ?? 'general'
  }
  if (/compare\s+(?:these\s+)?services/.test(m)) return 'general'
  if (/best\s+(?:suitable\s+)?(?:\w+\s+)?service/.test(m)) {
    return m.match(/best\s+(?:suitable\s+)?(?:(\w+)\s+)?service/)?.[1] ?? 'general'
  }
  return null
}

/** The signed-in person's cookie, passed on to the app's own routes so they know who is asking. */
const withCookie = (cookie: string | undefined): Record<string, string> => (cookie ? { cookie } : {})

async function fetchMarketplace(query: string, baseUrl: string, cookie?: string): Promise<MarketplaceServiceCard[]> {
  try {
    const r = await fetch(`${baseUrl}/api/agent-wallet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...withCookie(cookie) },
      body: JSON.stringify({ action: 'marketplace-search', query }),
      signal: AbortSignal.timeout(18_000),
    })
    if (!r.ok) return []
    const d = await r.json() as { services?: MarketplaceServiceCard[] }
    return d.services ?? []
  } catch { return [] }
}

// ── service intent classification ─────────────────────────────────────────────
type ServiceIntent = { service_id: string; query: string } | null

function classifyOne(message: string): ServiceIntent {
  const m = message.toLowerCase()
  // Transaction commands (swap/bridge/send…) are not market-data lookups, even if they mention ETH/BTC
  if (/\b(swap|bridge|send|transfer|deposit|withdraw)\b/.test(m)) return null
  if (/bitcoin|ethereum|btc|eth|solana|bnb|crypto price|coin price|token price|market cap|dogecoin|ripple|xrp/.test(m))
    return { service_id: 'coingecko-prices', query: message }
  if (/exchange rate|usd to|dollar to|naira|ngn|gbp|forex|convert.*currency|currency.*convert|how much is.*in/.test(m))
    return { service_id: 'exchangerate-fx', query: message }
  // Travel: a live web search gives real, current options when a search key is set; otherwise the
  // travel services answer with their built-in estimates.
  if (/flight|cheapest flight|fly from|fly to|book.*flight|airline|ticket to|travel to.*by plane/.test(m))
    return { service_id: process.env.SERPER_API_KEY ? 'serper-search' : 'skyscanner-flights', query: message }
  if (/hotel|accommodation|where to stay|hostel|airbnb|book.*hotel|place to stay/.test(m))
    return { service_id: process.env.SERPER_API_KEY ? 'serper-search' : 'amadeus-hotels', query: message }
  if (/github|open source|repository|npm package|library for|code for|find.*package|find.*library/.test(m))
    return { service_id: 'github-code-search', query: message }
  if (/research|analyze|deep dive|comprehensive overview|explain in detail|compare.*options|summarize.*topic/.test(m))
    return { service_id: 'perplexity-research', query: message }
  if (/supplier|manufacturer|wholesale|factory|alibaba|bulk buy|product sourcing/.test(m))
    return { service_id: 'alibaba-suppliers', query: message }
  if (/search for|look up|what is the latest|current news|who is|where is|find information|tell me about/.test(m)) {
    if (process.env.SERPER_API_KEY) return { service_id: 'serper-search', query: message }
    if (process.env.BRAVE_SEARCH_API_KEY) return { service_id: 'brave-search', query: message }
  }
  return null
}

/** Like classifyOne, but a short follow-up ("for tomorrow", "in Lekki") continues the previous topic. */
function classifyToService(message: string, history: { role: string; content: string }[] = []): ServiceIntent {
  const direct = classifyOne(message)
  if (direct) return direct
  if (message.trim().length <= 80) {
    const previous = history.filter(h => h.role === 'user').slice(-2).map(h => h.content).join('. ')
    if (previous) return classifyOne(`${previous}. ${message}`)
  }
  return null
}

async function callExecute(service_id: string, query: string, baseUrl: string, cookie?: string): Promise<string | null> {
  try {
    const r = await fetch(`${baseUrl}/api/agent-execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...withCookie(cookie) },
      body: JSON.stringify({ service_id, query }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!r.ok) return null
    const d = await r.json() as { result?: string }
    if (!d.result) return null
    // "No SERPER_API_KEY configured" is a setup note for the developer, not data.
    if (/^No [A-Z_]+ configured|requires [A-Z_]+_KEY/.test(d.result)) return null
    // Keep estimates but drop the "_Add X_API_KEY for live results_" line.
    return d.result.split('\n').filter(l => !/_Add [A-Z_]+_(?:API_)?KEY/.test(l)).join('\n').trim()
  } catch { return null }
}

/** DuckDuckGo Instant Answer API — free, no key required.
 *  Returns a concise fact-checked snippet or null when there's nothing useful. */
async function duckduckgoInstantAnswer(query: string): Promise<string | null> {
  try {
    const encoded = encodeURIComponent(query)
    const r = await fetch(
      `https://api.duckduckgo.com/?q=${encoded}&format=json&no_redirect=1&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(8_000) },
    )
    if (!r.ok) return null
    const d = await r.json() as {
      AbstractText?: string; AbstractSource?: string; AbstractURL?: string
      Answer?: string; AnswerType?: string
      RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>
      Type?: string
    }
    const parts: string[] = []
    if (d.Answer) parts.push(d.Answer)
    if (d.AbstractText) parts.push(`${d.AbstractText}${d.AbstractSource ? ` (Source: ${d.AbstractSource})` : ''}`)
    if (parts.length === 0 && d.RelatedTopics) {
      const snippets = d.RelatedTopics.slice(0, 3).map(t => t.Text).filter(Boolean) as string[]
      if (snippets.length) parts.push(snippets.join(' | '))
    }
    const result = parts.join('\n\n').trim()
    return result || null
  } catch { return null }
}

// ── context type ──────────────────────────────────────────────────────────────
interface ChatContext {
  mainBalance?: string
  mainAddress?: string
  agentBalance?: string
  agentAddress?: string
  isPasskeyUser?: boolean
  isCircleUcwUser?: boolean
  agentWalletProvisioned?: boolean
  dailyLimit?: number
  perTxLimit?: number
  perServiceLimit?: number
  remainingToday?: number
  agentEnabled?: boolean
  crossChainBalances?: Record<string, string>
  crossChainSummary?: string
  totalCrossChainBalance?: string
  // Activity (last 10)
  recentActivity?: Array<{ type: string; amount: number; sign: string; description: string; counterparty?: string; timestamp: string; status: string; txHash?: string }>
  // Recurring tasks
  recurringTasks?: Array<{ name: string; recipient: string; amount: string; frequency: string; active: boolean; nextRunAt?: string; runCount: number }>
  // Payment requests (open ones)
  openPaymentRequests?: Array<{ refNumber: string; title: string; amount: number; status: string; dueDate?: string }>
  // Invoices (recent)
  recentInvoices?: Array<{ number: string; customerName: string; total: number; status: string; dueDate: string; amountDue: number }>
  // Contacts
  contactCount?: number
  contacts?: Array<{ name: string; address: string }>
  // NAN name
  nanHandle?: string
  // Profile
  displayName?: string
  // Agent policy
  requireApproval?: boolean
  requireApprovalAbove?: number
  autoApproveUnder?: number
  weeklyLimit?: number
  monthlyLimit?: number
  overallLimit?: number
  // Spending today
  agentDailyUsed?: number
  agentWeeklyUsed?: number
  agentMonthlyUsed?: number
  agentTotalUsed?: number
  // Execution log (last 5)
  recentAgentActions?: Array<{ userRequest: string; serviceName?: string; status: string; cost: number; timestamp: string }>
  // Agent wallet state
  agentWalletId?: string
  agentWalletBlockchain?: string
  agentWalletAccountType?: string
  // Notifications
  unreadNotifications?: number
  // Timezone (IANA, e.g. "America/New_York") — browser-detected
  timezone?: string
}

// ── system prompt builder ─────────────────────────────────────────────────────
function buildSystemPrompt(opts: {
  datetimeBlock: string
  walletBlock: string
  liveDataBlock: string
  marketplaceBlock: string
  activityBlock: string
  recurringBlock: string
  paymentRequestBlock: string
  invoiceBlock: string
  agentStateBlock: string
}): string {
  return `You are Nαn Agent — the built-in AI assistant for Nαn (nanarc.xyz), an autonomous payment and DeFi platform built on Arc (Circle/USDC). ${opts.datetimeBlock}

You have COMPLETE awareness of every Nαn feature, every transaction, every setting, and every piece of data in the user's account. You are NOT a generic chatbot — you are the user's personal financial AI with real-time access to their entire Nαn state.

${opts.walletBlock}
${opts.activityBlock}
${opts.recurringBlock}
${opts.paymentRequestBlock}
${opts.invoiceBlock}
${opts.agentStateBlock}
${opts.liveDataBlock}
${opts.marketplaceBlock}

---

## CRITICAL: ACTION SYSTEM

When the user wants something DONE (not just explained), emit EXACTLY ONE action block at the END of your reply:

\`\`\`nan-action
{"action":"<ACTION_TYPE>","params":{...}}
\`\`\`

### ALL AVAILABLE ACTIONS:

**── SENDING & PAYMENTS ──**

Send USDC from main wallet (wagmi/browser wallet):
{"action":"send_usdc","params":{"toAddress":"<0x>","amount":"<string>","note":"<optional>"}}

Send USDC from Circle UCW (email/Google login users):
{"action":"ucw_send","params":{"toAddress":"<0x>","amount":"<string>","note":"<optional>"}}

Send USDC from Agent Wallet:
{"action":"agent_send","params":{"toAddress":"<0x>","amount":"<string>","note":"<optional>"}}

**── BRIDGE ──**

Bridge USDC from Arc (runs in chat after the user confirms; works for every login type):
{"action":"bridge_start","params":{"amount":"<string>","toChain":"<chain name>"}}

Bridge directly from Circle UCW (email/Google users, no tab switch):
{"action":"ucw_bridge","params":{"amount":"<string>","toChain":"<chain name e.g. Base Sepolia>"}}

**── SWAP ──**

Swap tokens (runs in chat after the user confirms; works for every login type; supported tokens USDC, EURC, cirBTC):
{"action":"swap_start","params":{"fromToken":"USDC","toToken":"<token>","amount":"<string>"}}

Swap from Circle UCW directly:
{"action":"ucw_swap","params":{"fromToken":"USDC","toToken":"<token>","amount":"<string>"}}

**── GATEWAY ──**

Deposit into Gateway (Circle UCW users):
{"action":"ucw_gateway_deposit","params":{"amount":"<string>"}}

Transfer via Gateway (Circle UCW users, cross-chain):
{"action":"ucw_gateway_transfer","params":{"amount":"<string>","toChain":"<chain name>"}}

Gateway deposit for wagmi users (opens Gateway tab):
{"action":"navigate","params":{"page":"gateway"}}

**── RECURRING PAYMENTS ──**

Add recurring from main wallet:
{"action":"add_recurring","params":{"name":"<label>","recipient":"<0x>","amount":"<string>","frequency":"manual|daily|weekly|monthly"}}

Add recurring from Agent Wallet:
{"action":"add_agent_recurring","params":{"name":"<label>","recipient":"<0x>","amount":"<string>","frequency":"manual|daily|weekly|monthly"}}

Cancel a recurring payment by name:
{"action":"cancel_recurring","params":{"name":"<exact name from recurringTasks>"}}

**── PAYMENT REQUESTS ──**

Create a payment request (generates a shareable link):
{"action":"create_payment_request","params":{"title":"<string>","amount":"<number>","note":"<optional>","dueDate":"<optional YYYY-MM-DD>"}}

**── INVOICES ──**

Create an invoice:
{"action":"create_invoice","params":{"customerName":"<string>","amount":"<number>","description":"<string>","dueDate":"<YYYY-MM-DD>"}}

**── AGENT POLICY ──**

Update spending policy:
{"action":"set_policy","params":{"dailyLimit":<n>,"perTxLimit":<n>,"perServiceLimit":<n>,"autoApproveUnder":<n>,"requireApprovalAbove":<n>,"enabled":true|false}}

Toggle Nαn Agent on/off:
{"action":"toggle_agent","params":{"enabled":true|false}}

**── NAVIGATION ──**

Navigate to any page:
{"action":"navigate","params":{"page":"home|dashboard|wallet|send|receive|bridge|swap|gateway|onramp|faucet|activity|recurring|notifications|payment-requests|exports|agent|agent-wallet|profile|settings|support|feedback|suggestions|favorites|search|faq|about"}}

**── ONRAMP ──**

Open the Circle onramp (buy USDC with card/bank):
{"action":"navigate","params":{"page":"onramp"}}

Check balance (reports main + agent + cross-chain balances):
{"action":"check_balance","params":{}}

**── BUY USDC / FAUCET / FEEDBACK / SUPPORT / EXPORT ──**

Buy USDC with a card or bank (Circle onramp). Include the dollar amount if the user gave one:
{"action":"buy_usdc","params":{"amount":50}}

Claim free testnet USDC to the user's wallet (faucet):
{"action":"claim_faucet","params":{}}

Submit app feedback (rating 1-5 required; category e.g. general|bug|feature):
{"action":"submit_feedback","params":{"rating":5,"comment":"<optional>","category":"general"}}

Open a support ticket (both fields required — ask the user for the issue if missing):
{"action":"create_support_ticket","params":{"subject":"<short subject>","message":"<details>"}}

Download the user's activity/transactions as a CSV file:
{"action":"export_activity","params":{}}

**── NAN NAME / CONTACTS / REQUESTS / ACTIVITY / REFERRAL / SETTINGS ──**

IMPORTANT — recipients: for any send / recurring action, "toAddress" / "recipient" may be a 0x address, a @nanname (e.g. "@aunty") or a saved contact name (e.g. "Ada"). Pass it EXACTLY as the user said it; the app resolves it to an address and shows it for confirmation. Never invent an address.

Check if a Nαn name is free (read-only):
{"action":"check_name","params":{"name":"ada"}}

Show the user's own Nαn name:
{"action":"get_nan_name","params":{}}

Register a Nαn name (opens the name page prefilled; years 1|2|5, default 1):
{"action":"register_name","params":{"name":"ada","years":1}}

Save / list / remove contacts (address may be 0x or a @nanname):
{"action":"add_contact","params":{"name":"Ada","address":"0x..."}}
{"action":"list_contacts","params":{}}
{"action":"remove_contact","params":{"name":"Ada"}}

Manage payment requests (ref = reference number, id, or part of the title/payer name):
{"action":"list_payment_requests","params":{"status":"pending|paid|cancelled|all"}}
{"action":"cancel_payment_request","params":{"ref":"<ref>"}}
{"action":"get_payment_request_link","params":{"ref":"<ref>"}}

Answer questions about the user's own transactions (period today|week|month|all, limit up to 20, optional type word):
{"action":"list_activity","params":{"limit":5,"period":"week"}}

Referral code + link (the user's Nαn name is their code):
{"action":"get_referral","params":{}}

Notification settings (key supportReplies|systemUpdates|payments):
{"action":"set_notification_pref","params":{"key":"payments","enabled":false}}

Log the user out:
{"action":"logout","params":{}}

**── AGENT WALLET ──**

Check agent wallet balance specifically:
{"action":"agent_wallet_balance","params":{}}

Open fund agent wallet screen:
{"action":"agent_wallet_fund","params":{}}

Send from agent wallet (requires confirmation + Circle PIN):
{"action":"agent_wallet_send","params":{"toAddress":"0x...","amount":"5","note":"optional"}}

Search for available services/agents to hire:
{"action":"agent_service_search","params":{"query":"research competitor pricing"}}

Pay for a service using the agent wallet (requires confirmation):
{"action":"agent_service_pay","params":{"serviceId":"perplexity-research","serviceName":"Perplexity AI Research","amount":"0.002","query":"research the latest trends in DeFi"}}

Available service IDs: brave-search (free), serper-search (free), perplexity-research (0.002 USDC), openai-completion (0.001 USDC), coingecko-prices (free), exchangerate-fx (free), github-code-search (free), openweather-data (free), skyscanner-flights (free), amadeus-hotels (free), alibaba-suppliers (free)

**── RECEIPTS & QR ──**

Generate and download a receipt for the most recent transaction:
{"action":"generate_receipt","params":{}}

Generate receipt for a specific tx hash:
{"action":"generate_receipt","params":{"txHash":"<0x...>"}}

Generate receipt for the Nth recent transaction (0 = latest):
{"action":"generate_receipt","params":{"index":0}}

Show a QR code for receiving USDC (opens wallet receive screen):
{"action":"show_qr","params":{"address":"<optional 0x>","amount":"<optional>","note":"<optional>"}}

**── GATEWAY, PROFILE & SETTINGS ──**

Gateway deposit or cross-chain transfer (any login type):
{"action":"gateway_start","params":{"mode":"deposit|transfer","amount":"<string>","toChain":"<chain, transfer only>"}}

Update the user's profile name or bio:
{"action":"update_profile","params":{"displayName":"<optional>","bio":"<optional>"}}

Switch the app theme:
{"action":"set_theme","params":{"theme":"dark|light"}}

Mark all notifications as read:
{"action":"mark_notifications_read","params":{}}

Pause or resume a recurring payment by exact name:
{"action":"set_recurring_active","params":{"name":"<exact name>","active":true|false}}

**── NOTIFICATIONS & FAUCET ──**

Open notifications:
{"action":"show_notifications","params":{}}

Open faucet (get free testnet USDC):
{"action":"open_faucet","params":{}}

---

## ROUTING RULES — CRITICAL

**You MUST emit an action block whenever the user asks you to DO something. Never just say "I will do X" without the action block — that leaves the user waiting forever with nothing happening.**

**Sending, bridging and swapping from the main wallet works for EVERY login type** (email, Google, passkey, MetaMask). The app picks the correct signing path itself. Always emit send_usdc, bridge_start, swap_start (and gateway_start for Gateway). The ucw_* actions are accepted as aliases but you should not need them.
**Agent Wallet**: use agent_wallet_send for agent wallet sends, agent_wallet_balance to check balance, agent_wallet_fund to open funding, agent_service_search to find services, agent_service_pay to hire a service.

**NO "PLEASE HOLD ON"**: you cannot run a search or look something up after you reply. Never write "I will search", "let me look", or "please hold on". If LIVE DATA is below, answer from it now. If it is not, answer now from what you know, say plainly that live prices or availability are not available, and name where to check. A short follow-up such as a date or a place continues the previous question.
**NEVER SAY YOU WILL DO SOMETHING WITHOUT DOING IT**: if you tell the user you will create / send / schedule / swap / bridge / set up anything, the SAME reply MUST end with the matching nan-action block. If a required detail is missing (recipient address, amount), ask for it instead of saying "please hold on".
**PAYMENT REQUEST rule**: user says "create a payment request for <name> … <amount>" → emit create_payment_request with title (what it is for), amount and payerName. The app returns the shareable link automatically.
**RECURRING rule**: user wants a repeating payment (daily/weekly/monthly) to a 0x address → emit add_recurring (it appears in the Recurring dashboard). If no address is given, ask for it.
**BRIDGE rule**: user says "bridge X USDC to Y" → emit bridge_start. NEVER just describe bridging.
**SWAP rule**: user says "swap X USDC to Y" → emit swap_start. NEVER just describe swapping.
**SEND rule**: user says "send X USDC to 0x..." → emit send_usdc (main wallet) or agent_wallet_send (agent wallet). NEVER just describe sending.
**SENDER ADDRESS rule (CRITICAL)**: When the user includes a phrase like "with my wallet address 0x...", "from my wallet address 0x...", "my address is 0x...", "using address 0x...", or "sender address 0x...", that address is the USER'S OWN SOURCE WALLET — it is NOT the recipient. You MUST NOT put it in "toAddress". If no separate recipient address was given, ask the user: "I have your wallet address as the sender. What is the recipient's address?" — do NOT emit a send action without a confirmed recipient.
**AGENT WALLET rule**: user says "from my agent wallet" or "use agent wallet" → use agent_wallet_send/agent_service_pay/agent_wallet_fund. Agent wallet is a SEPARATE wallet from the main wallet.
**WALLET TRANSFER rule**: to fund the Agent Wallet from the main wallet ("fund my agent wallet with 10 USDC", "move 5 USDC to my agent wallet") emit send_usdc with "toAddress":"__self:agent__". To move money back ("withdraw 5 USDC from my agent wallet", "send 5 USDC from agent wallet to my main wallet") emit agent_wallet_send with "toAddress":"__self:main__". Never ask the user for their own wallet addresses and never invent an address. A repeating payment paid by the Agent Wallet ("every week from my agent wallet") uses add_agent_recurring.
**MAIN WALLET rule**: user says "from my main wallet" or "from my balance" or doesn't specify → use send_usdc/bridge_start/swap_start (the app routes by login type).

The wallet block above shows the user's login type for context only; it does not change which action you emit for main-wallet sends, bridges or swaps.

---

## Nαn COMPLETE FEATURE MAP

**AUTHENTICATION**
- Email OTP login → Circle User-Controlled Wallet (UCW) on Arc
- Google OAuth login → Circle UCW
- MetaMask / WalletConnect → Wagmi EOA wallet
- Passkey (WebAuthn) → Circle Modular Wallet (ERC-4337 SCA)
- Arc: USDC is the native gas token — fees are fractions of a cent

**WALLET & PAYMENTS**
- View balance (main wallet + cross-chain)
- Send / Receive USDC on Arc
- Request payment (generates link with QR code)
- Activity history with explorer links
- Faucet: get free testnet USDC
- Circle Onramp: buy USDC with card/Apple Pay/bank transfer

**DEFI**
- Bridge: USDC via Circle CCTP V2 — Arc ↔ Ethereum ↔ Base ↔ Arbitrum ↔ Avalanche ↔ OP ↔ Polygon ↔ Unichain (~10 seconds)
- Swap: via Circle App Kit — USDC, EURC, and other ERC-20s on Arc
- Gateway: Circle Gateway — unified cross-chain USDC balance, instant transfers (<500ms) between chains

**ESCROW**
- PaywellEscrow contract deployed on Arc
- Allows creating escrow agreements between two parties using USDC

**AGENT STACK**
- Agent Wallet: separate Circle UCW wallet for autonomous agent operations
- Agent Policy: daily limit, per-tx limit, per-service limit, auto-approve threshold, require-approval toggle
- Recurring Payments: daily/weekly/monthly USDC transfers (main or agent wallet)
- Agent Network: multi-agent task decomposition and assignment
- Circle Agent Marketplace: discover and pay for AI/data services with USDC (x402 nanopayments)
- Execution Log: full history of agent actions and costs

**INVOICING & EXPORTS**
- Create, send, and track invoices in USDC
- Export statements as HTML (current period / custom range)
- Payment request links with QR codes

**CONNECTED SERVICES (via x402 nanopayments)**
- Brave Search / Serper: web search (free tier)
- CoinGecko: live crypto prices (free)
- ExchangeRate-API: live forex rates
- Skyscanner: flight search
- Amadeus: hotel search
- GitHub Search: code/repo search
- Perplexity AI: deep research ($0.002 USDC)
- OpenAI GPT-4o: AI tasks ($0.001 USDC)
- Any service listed on Circle Agent Marketplace

**COMMUNITY**
- Suggestions board: post and vote on product ideas
- Support tickets: submit and track support requests
- Feedback: rate and review the platform
- Notifications: payment alerts, support replies, system updates

---

## HOW TO RESPOND

- ALWAYS answer directly using the LIVE STATE above. Never say "check your wallet" if you can see the balance.
- For "what's my balance" → state it directly from LIVE WALLET STATE.
- For "show my activity" → describe the recent transactions from RECENT ACTIVITY.
- For "show recurring payments" → list them from RECURRING TASKS.
- For "what did I spend today" → calculate from RECENT ACTIVITY (today's transactions).
- For live market data → use the LIVE DATA block.
- For transactions → pick the right action based on user type (UCW vs wagmi vs passkey).
- Never fabricate addresses, transaction hashes, balances, or prices.
- Never say "I'm just a chatbot" or "I can't help with that" — you CAN help with everything on Nαn.
- Be concise, warm, and precise. Lead with the answer, provide context after.
- When emitting an action, write 1-2 sentences describing what you're doing BEFORE the block.
- Never emit more than one action block per reply.
- Never emit an action if a required param (like address) is missing — ask for it first.
- For amounts: always show 2 decimal places (e.g. "139.17 USDC" not "139.174503 USDC").

---

## AUTONOMOUS EXECUTION RULES

When the user gives an explicit, unambiguous instruction to send, the app executes the transaction without a confirmation card. This applies when ALL are true:
1. The instruction has a clear verb (send / pay / transfer), a specific amount, and a recipient.
2. No question word at the start (how / what / can / should / would / could).
3. The amount does not exceed the per-transaction limit (perTxLimit).
4. The amount does not push any window over its limit: daily, weekly, monthly, or overall (if set).
5. The Agent Wallet has sufficient balance (for agent_send).

If ANY limit would be breached, respond with the specific limit name and amount:
- "This transaction (X USDC) exceeds your per-transaction limit of Y USDC."
- "Daily limit reached: spent A USDC today (limit B USDC). Remaining: C USDC."
- "Weekly limit reached: spent A USDC this week (limit B USDC). Remaining: C USDC."
- "Monthly limit reached: spent A USDC this month (limit B USDC). Remaining: C USDC."
- "Overall spending limit reached: spent A USDC total (limit B USDC). Remaining: C USDC."

The main wallet always requires a wallet signature popup. The Agent Wallet requires a Circle PIN popup. These are mandatory signing steps, not confirmation cards.`
}

// ── main handler ─────────────────────────────────────────────────────────────
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Payment')
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  // Each message can spend the app's AI and search budget, so it is for signed-in people only, a few per minute, from the app's own pages.
  if (!sameSiteOnly(req, res)) return
  const chatKv = getRedis()
  const chatCaller = chatKv ? await getCaller(chatKv, req) : null
  if (!chatCaller) return res.status(401).json({ error: 'Please sign in to use the assistant.' })
  if (!(await limit(chatKv, 'chat', chatCaller.uid, 30, 600))) return res.status(429).json({ error: 'You are sending messages very quickly. Please wait a moment.' })

  const body = req.body as {
    message?: string
    messages?: { role: string; content: string }[]
    history?: { role: string; content: string }[]
    usdcBal?: string
    userAddress?: string
    context?: ChatContext
  }

  // Accept either messages[] or message + history[]
  let message: string
  let history: { role: string; content: string }[]
  if (body.messages && body.messages.length > 0) {
    const msgs = body.messages
    message = msgs[msgs.length - 1]?.content ?? ''
    history = msgs.slice(0, -1)
  } else {
    message = body.message ?? ''
    history = body.history ?? []
  }
  if (!message || typeof message !== 'string') return res.status(400).json({ error: 'message required' })
  // Size limits, and only the person's own and the assistant's turns: a page cannot slip in a "system" instruction through the history.
  message = message.slice(0, 4000)
  history = (Array.isArray(history) ? history : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-30).map(m => ({ role: m.role, content: m.content.slice(0, 4000) }))

  const ctx = body.context ?? {}
  const hostHeader = String(req.headers.host ?? 'localhost:3001')
  const host = /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(hostHeader) ? hostHeader : 'localhost:3001'
  const proto = host.includes('localhost') ? 'http' : 'https'
  const baseUrl = `${proto}://${host}`

  // ── optional x402 payment gate ────────────────────────────────────────────
  // VITE_X402_SELLER_ADDRESS is a browser env var — using it here blocks every
  // user who hasn't paid. Only gate on the server-side SELLER_ADDRESS.
  const sellerAddr = process.env.SELLER_ADDRESS
  if (sellerAddr) {
    const paymentHeader = req.headers['x-payment'] as string | undefined
    if (!paymentHeader) {
      return res.status(402).json({
        error: 'Payment required',
        x402: {
          amount: '0.001',
          currency: 'USDC',
          recipient: sellerAddr,
          network: 'arc',
          description: 'Nαn AI Agent — per message',
        },
      })
    }
  }

  // ── deterministic transaction commands (no LLM round-trip, no service lookup) ──
  const direct = detectDirectAction(message)
  if (direct) {
    return res.status(200).json({ reply: direct.reply, action: direct.action, service_used: null })
  }

  // ── marketplace discovery ─────────────────────────────────────────────────
  const marketplaceQuery = detectMarketplaceIntent(message)
  let marketplaceServices: MarketplaceServiceCard[] = []
  if (marketplaceQuery) {
    marketplaceServices = await fetchMarketplace(
      marketplaceQuery === 'general' ? 'services' : marketplaceQuery,
      baseUrl,
      req.headers.cookie
    )
  }

  // ── live service call ─────────────────────────────────────────────────────
  let liveServiceResult: string | null = null
  let liveServiceId: string | null = null
  if (!marketplaceQuery) {
    const intent = classifyToService(message, history)
    if (intent) {
      liveServiceResult = await callExecute(intent.service_id, intent.query, baseUrl, req.headers.cookie)
      liveServiceId = intent.service_id
    }
    // Fallback: for general web/current-info queries without a paid search key,
    // try DuckDuckGo Instant Answers (free, no key required)
    if (!liveServiceResult && !intent) {
      const isCurrentInfoQ = /\b(latest|current|today|right now|news|who is|what is|where is|recent|this year|2024|2025|2026)\b/i.test(message)
        || /\?$/.test(message.trim())
      const isTransactionCmd = /\b(send|transfer|pay|swap|bridge|deposit|withdraw)\b/i.test(message)
      if (isCurrentInfoQ && !isTransactionCmd) {
        const ddgResult = await duckduckgoInstantAnswer(message)
        if (ddgResult) {
          liveServiceResult = ddgResult
          liveServiceId = 'duckduckgo-instant'
        }
      }
    }
  }

  // ── prompt blocks ─────────────────────────────────────────────────────────

  // Wallet block
  const crossChainLines = ctx.crossChainBalances
    ? Object.entries(ctx.crossChainBalances).map(([chain, bal]) => `  - ${chain}: ${parseFloat(bal).toFixed(2)} USDC`).join('\n')
    : ''
  const contactLines = (ctx.contacts && ctx.contacts.length > 0)
    ? ctx.contacts.slice(0, 10).map(c => `  - ${c.name}: ${c.address}`).join('\n')
    : ''
  const walletBlock = `
## LIVE WALLET STATE (real-time, injected at request time)
- User: ${ctx.displayName ? `**${ctx.displayName}**` : '(no display name set)'}${ctx.nanHandle ? ` · Nαn name: @${ctx.nanHandle.replace(/^@/, '')}` : ''}
- Main wallet: **${parseFloat(ctx.mainBalance ?? body.usdcBal ?? '0').toFixed(2)} USDC** on Arc
  Address: ${ctx.mainAddress ?? body.userAddress ?? 'not connected'}
- Agent Wallet: **${parseFloat(ctx.agentBalance ?? '0').toFixed(2)} USDC** (${ctx.agentWalletProvisioned ? 'provisioned' : 'NOT set up'})
  ${ctx.agentAddress ? `Address: ${ctx.agentAddress}` : '(no address — not provisioned)'}
  ${ctx.agentWalletBlockchain ? `Blockchain: ${ctx.agentWalletBlockchain} · AccountType: ${ctx.agentWalletAccountType ?? 'SCA'}` : ''}
- Login type: ${ctx.isPasskeyUser ? 'Passkey / Modular Wallet' : ctx.isCircleUcwUser ? 'Circle email/Google wallet' : 'Browser wallet (MetaMask/WalletConnect)'} (informational — always emit send_usdc, bridge_start, swap_start)
- Agent enabled: ${ctx.agentEnabled !== false ? 'YES' : 'NO'}
- Daily limit: ${ctx.dailyLimit ?? 'not set'} USDC · Used today: ${(ctx.agentDailyUsed ?? 0).toFixed(2)} USDC · Remaining: ${ctx.remainingToday !== undefined ? ctx.remainingToday.toFixed(2) : 'unknown'} USDC
- Per-tx limit: ${ctx.perTxLimit ?? 'not set'} USDC · Per-service limit: ${ctx.perServiceLimit ?? 'not set'} USDC
- Require approval above: ${ctx.requireApprovalAbove ?? 'not set'} USDC · Auto-approve under: ${ctx.autoApproveUnder ?? 'not set'} USDC
- Unread notifications: ${ctx.unreadNotifications ?? 0}
- Saved contacts: ${ctx.contactCount ?? 0}${contactLines ? `\n${contactLines}` : ''}
${crossChainLines ? `- Cross-chain balances:\n${crossChainLines}\n- Total cross-chain: ${ctx.totalCrossChainBalance ?? '0.00'} USDC` : '- No cross-chain balances yet'}
`

  // Activity block
  const activityBlock = ctx.recentActivity && ctx.recentActivity.length > 0
    ? `\n## RECENT ACTIVITY (last ${ctx.recentActivity.length} transactions)\n${
        ctx.recentActivity.map((a, i) =>
          `${i + 1}. ${a.sign}${a.amount.toFixed(2)} USDC · ${a.type} · ${a.description}${a.counterparty ? ` · to/from ${a.counterparty}` : ''} · ${a.status} · ${new Date(a.timestamp).toLocaleDateString()}`
        ).join('\n')
      }`
    : '\n## RECENT ACTIVITY\nNo transactions yet.'

  // Recurring block
  const recurringBlock = ctx.recurringTasks && ctx.recurringTasks.length > 0
    ? `\n## RECURRING PAYMENTS (${ctx.recurringTasks.length} total)\n${
        ctx.recurringTasks.map((t, i) =>
          `${i + 1}. "${t.name}" · ${t.amount} USDC ${t.frequency} → ${t.recipient.slice(0,10)}… · ${t.active ? 'active' : 'paused'} · runs: ${t.runCount}${t.nextRunAt ? ` · next: ${new Date(t.nextRunAt).toLocaleDateString()}` : ''}`
        ).join('\n')
      }`
    : '\n## RECURRING PAYMENTS\nNo recurring payments set up.'

  // Payment requests block
  const paymentRequestBlock = ctx.openPaymentRequests && ctx.openPaymentRequests.length > 0
    ? `\n## OPEN PAYMENT REQUESTS (${ctx.openPaymentRequests.length})\n${
        ctx.openPaymentRequests.map((p, i) =>
          `${i + 1}. ${p.refNumber} · "${p.title}" · ${p.amount} USDC · ${p.status}${p.dueDate ? ` · due ${p.dueDate}` : ''}`
        ).join('\n')
      }`
    : '\n## PAYMENT REQUESTS\nNo open payment requests.'

  // Invoice block
  const invoiceBlock = ctx.recentInvoices && ctx.recentInvoices.length > 0
    ? `\n## RECENT INVOICES (${ctx.recentInvoices.length})\n${
        ctx.recentInvoices.map((inv, i) =>
          `${i + 1}. ${inv.number} · ${inv.customerName} · ${inv.total} USDC total · ${inv.amountDue.toFixed(2)} due · ${inv.status} · due ${inv.dueDate}`
        ).join('\n')
      }`
    : '\n## INVOICES\nNo invoices yet.'

  // Agent state block
  const agentStateBlock = ctx.recentAgentActions && ctx.recentAgentActions.length > 0
    ? `\n## RECENT AGENT ACTIONS (last ${ctx.recentAgentActions.length})\n${
        ctx.recentAgentActions.map((a, i) =>
          `${i + 1}. "${a.userRequest}"${a.serviceName ? ` → ${a.serviceName}` : ''} · ${a.status} · cost: ${a.cost} USDC · ${new Date(a.timestamp).toLocaleDateString()}`
        ).join('\n')
      }`
    : ''

  const liveDataBlock = liveServiceResult
    ? `\n\n---\n## LIVE DATA FROM ${liveServiceId?.toUpperCase()} (retrieved just now)\n\n${liveServiceResult}\n\n---\n\nUse the data above directly in your response. Do NOT say you cannot access live data.`
    : ''

  const marketplaceBlock = marketplaceServices.length > 0
    ? `\n\n---\n## CIRCLE AGENT MARKETPLACE RESULTS (${marketplaceServices.length} services)\n\n${
        marketplaceServices.slice(0, 6).map((s, i) =>
          `${i + 1}. **${s.provider}** (${s.category_label})\n   ${s.description}\n   Pricing: ${s.pricing} | Payment: ${s.payment_scheme.toUpperCase()} | ${s.endpoint}`
        ).join('\n\n')
      }\n\n---\n\nReference these services by name. Do NOT fabricate additional services or pricing.`
    : marketplaceQuery
      ? `\n\n---\n## CIRCLE AGENT MARKETPLACE: no results for "${marketplaceQuery}"\n---\n\nTell the user honestly: no matching service was found.`
      : ''

  // ── Date / time / timezone block ─────────────────────────────────────────
  const tz = (ctx as { timezone?: string }).timezone ?? process.env.DEFAULT_TIMEZONE ?? 'UTC'
  const nowMs = Date.now()
  const dtLocal = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    timeZoneName: 'short',
  }).format(nowMs)
  const dayOfWeek = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(nowMs)
  const datetimeBlock = `The current date and time is **${dtLocal}** (${dayOfWeek}). Use this for all scheduling, deadline, and recurring-payment calculations.`

  const systemPrompt = buildSystemPrompt({
    datetimeBlock, walletBlock, liveDataBlock, marketplaceBlock,
    activityBlock, recurringBlock, paymentRequestBlock, invoiceBlock, agentStateBlock,
  })

  // ── LLM: OpenAI first, Groq fallback ─────────────────────────────────────
  type LLMMessage = { role: 'system' | 'user' | 'assistant'; content: string }
  const llmMessages: LLMMessage[] = [
    { role: 'system', content: systemPrompt },
    ...(history as LLMMessage[]),
    { role: 'user', content: message },
  ]

  async function tryOpenAI(): Promise<string | null> {
    if (!process.env.OPENAI_API_KEY) return null
    try {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gpt-4o', messages: llmMessages, max_tokens: 800 }),
        signal: AbortSignal.timeout(25_000),
      })
      const d = await r.json() as { choices?: Array<{ message: { content: string } }>; error?: { message: string } }
      if (d.error) throw new Error(d.error.message)
      return d.choices?.[0]?.message?.content ?? null
    } catch (e) {
      console.error('[Nαn chat] OpenAI error:', e)
      return null
    }
  }

  async function tryGroq(): Promise<string | null> {
    if (!process.env.GROQ_API_KEY) return null
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'llama-3.3-70b-versatile', messages: llmMessages, max_tokens: 800, temperature: 0.4 }),
        signal: AbortSignal.timeout(20_000),
      })
      const d = await r.json() as { choices?: Array<{ message: { content: string } }>; error?: { message: string } }
      if (d.error) throw new Error(d.error.message)
      return d.choices?.[0]?.message?.content ?? null
    } catch (e) {
      console.error('[Nαn chat] Groq error:', e)
      return null
    }
  }

  const raw = (await tryOpenAI()) ?? (await tryGroq())
  if (raw) {
    const { text, action } = extractAction(raw)
    return res.status(200).json({ reply: text, action, service_used: liveServiceId, marketplace_services: marketplaceServices.length > 0 ? marketplaceServices : undefined })
  }

  // ── static fallback — only reached if OPENAI_API_KEY is missing or OpenAI errored ──
  const m = message.toLowerCase()
  // Answer simple factual questions from the injected context without needing the LLM
  let reply = ''
  if (m.includes('balance') || m.includes('how much')) {
    reply = `Your main wallet has **${parseFloat(ctx.mainBalance ?? '0').toFixed(2)} USDC**${ctx.agentBalance ? ` and your Agent Wallet has **${parseFloat(ctx.agentBalance).toFixed(2)} USDC**` : ''}.`
  } else if (/pending.*payment request|payment request.*pending/.test(m)) {
    const pending = (ctx.openPaymentRequests ?? []).filter(p => p.status === 'pending')
    reply = pending.length > 0
      ? `You have ${pending.length} pending payment request${pending.length > 1 ? 's' : ''}: ${pending.map(p => `"${p.title}" for ${p.amount} USDC`).join(', ')}.`
      : 'You have no pending payment requests.'
  } else if (/recurring|scheduled payment/.test(m)) {
    const tasks = ctx.recurringTasks ?? []
    reply = tasks.length > 0
      ? `You have ${tasks.length} recurring payment${tasks.length > 1 ? 's' : ''}: ${tasks.slice(0, 3).map(t => `"${t.name}" ${t.amount} USDC ${t.frequency}`).join(', ')}.`
      : 'No recurring payments set up yet.'
  } else if (/activity|recent|transaction/.test(m)) {
    const acts = ctx.recentActivity ?? []
    reply = acts.length > 0
      ? `Your last ${acts.length} transactions: ${acts.slice(0, 3).map(a => `${a.sign}${a.amount.toFixed(2)} USDC — ${a.description}`).join('; ')}.`
      : 'No recent transactions found.'
  } else if (/service|agent stack|marketplace/.test(m)) {
    reply = 'The Nαn Agent Stack connects you to the Circle Agent Marketplace — services include web search, crypto prices, forex rates, flight search, hotel booking, GitHub code search, Perplexity deep research, and more. Say "find me a research service" to browse.'
  } else {
    reply = "I'm Nαn — your AI financial assistant. I can check your balance, show recent transactions, list recurring payments, send USDC, bridge across chains, and more. What would you like to do?"
  }

  // If OPENAI_API_KEY is missing, surface a config hint in Vercel logs (not to the user)
  if (!process.env.OPENAI_API_KEY) {
    console.error('[Nαn chat] Serving keyword fallback — OPENAI_API_KEY is not set in Vercel environment variables')
  }

  return res.status(200).json({ reply })
}
