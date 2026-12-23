/**
 * agent-intents.ts — deterministic, offline command recognition for the NAN Agent.
 *
 * Pure functions (no network, no node-only APIs) shared by the server (api/chat.ts) and the app
 * (AgentPage), so transaction commands like "send 5 USDC to @ada" are recognised instantly on the
 * device and keep working even if the chat service is slow, rate-limited or gated.
 */

const SWAP_TOKENS: Record<string, string> = { usdc: 'USDC', eurc: 'EURC', cirbtc: 'cirBTC' }

function normalizeChain(raw: string): string | null {
  const c = raw.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!c) return null
  if (/\bbase\b/.test(c)) return 'Base'
  if (/\barb/.test(c)) return 'Arbitrum One'
  if (/\boptimism\b|\bop\b/.test(c)) return 'OP Mainnet'
  if (/\bpolygon\b|\bamoy\b|\bpol\b/.test(c)) return 'Polygon'
  if (/\bavalanche\b|\bfuji\b|\bavax\b/.test(c)) return 'Avalanche'
  if (/\bunichain\b/.test(c)) return 'Unichain'
  if (/\blinea\b/.test(c)) return 'Linea'
  if (/\bsei\b/.test(c)) return 'Sei'
  if (/\bworld\b/.test(c)) return 'World Chain'
  if (/\barc\b/.test(c)) return 'Arc'
  if (/\bethereum\b|\beth\b|\bsepolia\b/.test(c)) return 'Ethereum'
  return null
}

/** True when the message points at the Agent Wallet ("from my agent wallet", "using the agent"). */
function mentionsAgent(lower: string): boolean {
  return /\bagent(?:'s|’s)?\s*wallet\b|\b(?:my|the)\s+agent\b|\b(?:from|via|using|with|through)\s+(?:the\s+)?agent\b/.test(lower)
}

/** Drops a polite opener so "can you fund my agent wallet with 5 usdc" reads as a command. */
function stripPolite(text: string): string {
  let t = text.trim()
  for (let i = 0; i < 3; i++) {
    const next = t.replace(/^(?:hey|hi|hello|nan|nan ai|please|kindly|can you|could you|would you|will you|i want to|i would like to|i'd like to|i need to|help me)[\s,:]+/i, '')
    if (next === t) break
    t = next
  }
  return t
}

const AMT = String.raw`\$?(\d+(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?`
const AGENT_W = String.raw`(?:my\s+|the\s+)?agent(?:'s|’s)?\s*wallet`
const MAIN_W = String.raw`(?:my\s+|the\s+)?(?:main|nan|primary)(?:\s*wallet)?`

/** Moves money between the user's own two wallets. Returns null when the message is something else. */
function detectWalletTransfer(text: string): { reply: string; action: Record<string, unknown> } | null {
  const cmd = stripPolite(text)
  const lower = cmd.toLowerCase()
  if (/^(how|what|why|where|when|is|are|does|do|which)\b/.test(lower)) return null

  // Main -> Agent: "fund my agent wallet with 10 usdc", "send 5 usdc to my agent wallet", "move 5 from main to agent wallet"
  const fund = lower.match(new RegExp(String.raw`^(?:fund|top\s*up|topup|load|credit|charge|refill)\s+${AGENT_W}\s*(?:with|using|by|up\s+with|for)?\s*${AMT}`))
    ?? lower.match(new RegExp(String.raw`^(?:send|transfer|move|put|add|deposit|pay)\s+${AMT}\s*(?:from\s+${MAIN_W}\s+)?(?:in)?to\s+${AGENT_W}\b`))
  if (fund) {
    const amount = fund[1]
    if (Number(amount) > 0) {
      return {
        reply: `Ready to move ${amount} USDC from your main wallet to your Agent Wallet. Please confirm below.`,
        action: { action: 'send_usdc', params: { toAddress: '__self:agent__', amount, note: 'Fund Agent Wallet' } },
      }
    }
  }

  // Agent -> Main: "withdraw 5 usdc from my agent wallet", "move 5 usdc from agent wallet to main wallet"
  const back = lower.match(new RegExp(String.raw`^(?:withdraw|take\s+out|pull|return|send|transfer|move)\s+${AMT}\s*from\s+${AGENT_W}\s*(?:back\s+)?(?:to\s+${MAIN_W}\s*(?:wallet)?)?[.!?\s]*$`))
    ?? lower.match(new RegExp(String.raw`^(?:withdraw|take\s+out|pull|return)\s+${AMT}\s*(?:back\s+)?(?:from\s+${AGENT_W}\s+)?to\s+${MAIN_W}\s*(?:wallet)?[.!?\s]*$`))
  if (back) {
    const amount = back[1]
    if (Number(amount) > 0) {
      return {
        reply: `Ready to move ${amount} USDC from your Agent Wallet back to your main wallet. Please confirm below.`,
        action: { action: 'agent_wallet_send', params: { toAddress: '__self:main__', amount, note: 'Withdraw to main wallet' } },
      }
    }
  }
  return null
}

export function detectDirectAction(message: string): { reply: string; action: Record<string, unknown> } | null {
  const text = message.trim()
  const lower = text.toLowerCase()
  const isQuestion = /^(how|what|why|where|when|can|could|is|are|does|do|which)\b/.test(lower)

  // Moving money between the main wallet and the Agent Wallet (checked first: "send 5 to my agent wallet"
  // must never be read as a send to a person called "agent wallet").
  const transfer = detectWalletTransfer(text)
  if (transfer) return transfer

  // Naira to a bank account: "send 50,000 naira to GTBank 0123456789", "cash out to naira".
  // The amount, bank and account are entered on the Send to bank screen, where the account name is checked first.
  if (!isQuestion && /(₦|\bnaira\b|\bngn\b)/i.test(text) && /\b(send|pay|transfer|cash ?out|withdraw|payout)\b/.test(lower) && !/0x[a-f0-9]{40}/i.test(text)) {
    return { reply: 'Opening Send to bank. Enter the amount, pick the bank and account number, and I will show you the exact cost before anything is sent.', action: { action: 'navigate', params: { page: 'cashout' } } }
  }

  // Payment request: "create a payment request for John Fatolu, he bought 2000 usdc worth of children clothing"
  if (!isQuestion && /\bpayment request\b/.test(lower) && /\b(create|make|generate|set up|raise|new|send)\b/.test(lower)) {
    const amt = lower.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:usdc|usd|dollars?)\b|\$\s*(\d[\d,]*(?:\.\d+)?)/) ?? lower.match(/(\d[\d,]*(?:\.\d+)?)/)
    const amount = amt ? Number((amt[1] ?? amt[2]).replace(/,/g, '')) : NaN
    if (Number.isFinite(amount) && amount > 0) {
      const payer = text.match(/\bfor\s+([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+){0,3})/)?.[1]
      const thing = lower.match(/\bworth of\s+(.+?)[.!?]*$/)?.[1] ?? lower.match(/\bfor\s+(?!\d)([a-z][a-z' -]{2,60}?)[.!?]*$/)?.[1]
      const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
      const title = thing && !(payer && thing === payer.toLowerCase()) ? cap(thing.trim()) : payer ? `Payment request - ${payer}` : 'Payment request'
      return {
        reply: `Creating a payment request for ${amount} USDC${payer ? ` for ${payer}` : ''}…`,
        action: { action: 'create_payment_request', params: { title, amount, ...(payer ? { payerName: payer } : {}) } },
      }
    }
  }

  // "What services are available on NAN?": answer straight away with the real list.
  if (/\b(what|which|list|show|see|browse)\b.*\bservices\b|\bavailable services\b|\bservices\b.*\b(available|can you pay|can i pay|can the agent)\b/.test(lower)
      && !/\b(customer|support|fee|charge|account)\b/.test(lower)) {
    return { reply: 'Here are the services your agent can pay for…', action: { action: 'agent_service_search', params: { query: 'all' } } }
  }

  // Ask for money: "request 20 usdc from John", "invoice Ada 20 usdc"
  if (!isQuestion) {
    const ask = text.match(/^(?:please\s+)?(?:request|bill|charge)\s+\$?(\d[\d,]*(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?\s+(?:from|to)\s+([A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){0,2})[.!?]*$/i)
      ?? text.match(/^(?:please\s+)?invoice\s+([A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){0,2}?)\s+\$?(\d[\d,]*(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?[.!?]*$/i)
    if (ask) {
      const swapped = /^(?:please\s+)?invoice/i.test(text)
      const amount = Number((swapped ? ask[2] : ask[1]).replace(/,/g, ''))
      const payer = (swapped ? ask[1] : ask[2]).trim()
      if (Number.isFinite(amount) && amount > 0) {
        return {
          reply: `Creating a payment request for ${amount} USDC for ${payer}…`,
          action: { action: 'create_payment_request', params: { title: `Payment request - ${payer}`, amount, payerName: payer } },
        }
      }
    }
  }

  // Recurring payment: "send 50 usdc to 0x... every week", "set up a monthly payment of 20 usdc to 0x..."
  const recurAddr = text.match(/0x[a-fA-F0-9]{40}\b/)
  const freqMatch = lower.match(/\b(daily|every day|each day|weekly|every week|each week|monthly|every month|each month)\b/)
  if (!isQuestion && recurAddr && freqMatch && /\b(send|pay|transfer|recurring|subscription|schedule|set up|standing)\b/.test(lower)) {
    const noAddr = lower.replace(recurAddr[0].toLowerCase(), ' ')
    const amt = noAddr.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?/)
    const amount = amt ? amt[1].replace(/,/g, '') : ''
    if (amount && Number(amount) > 0) {
      const f = freqMatch[1]
      const frequency = /day|daily/.test(f) ? 'daily' : /week/.test(f) ? 'weekly' : 'monthly'
      const short = `${recurAddr[0].slice(0, 6)}…${recurAddr[0].slice(-4)}`
      const name = `${frequency.charAt(0).toUpperCase() + frequency.slice(1)} payment to ${short}`
      const fromAgent = mentionsAgent(lower)
      return {
        reply: `Ready to set up a ${frequency} payment of ${amount} USDC to ${short}${fromAgent ? ' from your Agent Wallet' : ''}. Please confirm below.`,
        action: { action: fromAgent ? 'add_agent_recurring' : 'add_recurring', params: { name, recipient: recurAddr[0], amount, frequency } },
      }
    }
  }

  const swap = lower.match(/\b(?:swap|convert|exchange)\s+(\d+(?:\.\d+)?)\s*([a-z]{3,6})\s+(?:to|for|into|->|→)\s+([a-z]{3,6})\b/)
  if (swap) {
    const from = SWAP_TOKENS[swap[2]], to = SWAP_TOKENS[swap[3]]
    if (from && to && from !== to) {
      const source = mentionsAgent(lower) ? 'agent' : 'main'
      return {
        reply: `Ready to swap ${swap[1]} ${from} to ${to} from your ${source} wallet. Please confirm below.`,
        action: { action: 'swap_start', params: { fromToken: from, toToken: to, amount: swap[1], source } },
      }
    }
  }

  const bridge = lower.match(/\bbridge\s+(\d+(?:\.\d+)?)/)
  if (bridge) {
    const dest = text.match(/(?:\bto\b|->|→)\s+(.+?)[.!?\s]*$/i)
    const chain = dest ? normalizeChain(dest[1]) : null
    if (chain) {
      const fromAgent = mentionsAgent(lower)
      return {
        reply: `Ready to bridge ${bridge[1]} USDC from Arc to ${chain}${fromAgent ? ' from your Agent Wallet' : ''}. Please confirm below.`,
        action: { action: 'bridge_start', params: { amount: bridge[1], toChain: chain, source: fromAgent ? 'agent' : 'main' } },
      }
    }
  }

  // ── sender-address context phrases ──
  // When the user says "with my wallet address 0x...", "from my address 0x...",
  // "my wallet is 0x...", "using address 0x...", the 0x address is the SOURCE,
  // not the recipient. Detect these and bail out to the LLM so it can ask for
  // the actual recipient address.
  const SENDER_ADDR_RE = /\b(?:with\s+my\s+(?:wallet\s+)?address|from\s+my\s+(?:wallet\s+)?address|my\s+(?:wallet\s+)?(?:address\s+is|address:)|using\s+(?:my\s+)?(?:wallet\s+)?address|sender(?:'s)?\s+address|source\s+address|from\s+address|my\s+address\s+is)\s+0x[a-fA-F0-9]{40}/i

  const addr = text.match(/0x[a-fA-F0-9]{40}\b/)
  // Amount can appear before OR after the address: "send 10 USDC to 0x..." or "send to 0x... 10 USDC" or "0x... 10 USDC"
  const amtAnywhere = lower.replace(/0x[a-f0-9]{40}/gi, ' ').match(/\b(\d+(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?/)
  const send = lower.match(/\b(?:send|transfer|pay)\b/)

  // If the address is preceded by sender-context language, do NOT use it as recipient.
  // Pass through to the LLM which will correctly identify the address as the sender's
  // and ask for the actual recipient's address.
  if (addr && SENDER_ADDR_RE.test(text)) return null

  if (addr && send && amtAnywhere && Number(amtAnywhere[1]) > 0) {
    const fromAgent = mentionsAgent(lower)
    const short = `${addr[0].slice(0, 6)}…${addr[0].slice(-4)}`
    return {
      reply: `Ready to send ${amtAnywhere[1]} USDC to ${short} from your ${fromAgent ? 'Agent Wallet' : 'main wallet'}. Please confirm below.`,
      action: { action: fromAgent ? 'agent_wallet_send' : 'send_usdc', params: { toAddress: addr[0], amount: amtAnywhere[1] } },
    }
  }
  // Address given but no amount — let OpenAI ask for the amount naturally
  if (addr && send && !amtAnywhere) return null

  // Send to a contact name or @nanname from agent wallet:
  // "send 20 USDC to John from my agent wallet" / "pay Ada 5 USDC from agent wallet"
  {
    const agentSendM = text.match(
      /\b(?:send|pay|transfer)\s+\$?(\d+(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?\s+to\s+([@A-Za-z][A-Za-z0-9'._\- ]{1,40}?)\s+(?:from|via|using|with|through)\s+(?:my\s+|the\s+)?agent(?:'s|’s)?(?:\s*wallet)?[.!?\s]*$/i
    ) ?? text.match(
      /\b(?:send|pay|transfer)\s+(?:from\s+(?:my\s+)?agent\s+wallet\s+)?\$?(\d+(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?\s+to\s+([@A-Za-z][A-Za-z0-9'._\- ]{1,40}?)\s*(?:from\s+(?:my\s+)?agent\s+wallet)?[.!?]*$/i
    ) ?? text.match(
      /\b(?:send|pay|transfer)\s+(?:from\s+(?:my\s+)?agent\s+wallet\s+)?\$?(\d+(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?\s+from\s+(?:my\s+|the\s+)?agent(?:'s|’s)?\s*wallet\s+to\s+([@A-Za-z][A-Za-z0-9'._\- ]{1,40}?)[.!?\s]*$/i
    )
    if (!isQuestion && agentSendM) {
      const amt = agentSendM[1]
      const recipient = agentSendM[2].trim()
      // Only fire if there is an explicit agent mention in the original
      if (mentionsAgent(lower)) {
        return {
          reply: `Preparing to send ${amt} USDC to ${recipient} from your Agent Wallet…`,
          action: { action: 'agent_wallet_send', params: { toAddress: recipient, amount: amt } },
        }
      }
    }
  }

  // Agent wallet balance / address — direct lookup without LLM round-trip
  const howTo = /^(how (?:do|can|to|should)|can i|could i|why)\b/.test(lower)
  if (!howTo && /\bagent(?:'s|’s)?\s*wallet\b/.test(lower) && /\b(balance|how much|funds)\b/.test(lower)) {
    return { reply: 'Checking your Agent Wallet balance…', action: { action: 'agent_wallet_balance', params: {} } }
  }
  // "show agent wallet address" / "what is my agent wallet address"
  if (/\bagent wallet\b/.test(lower) && /\b(address|wallet address|show|display|what is|my address)\b/.test(lower)) {
    return { reply: 'Fetching your Agent Wallet address…', action: { action: 'agent_wallet_balance', params: {} } }
  }
  // "show my main wallet address" / "what is my main wallet address"
  if (/\bmain wallet\b/.test(lower) && /\b(address|wallet address|show|display|what is|my address)\b/.test(lower)) {
    return { reply: 'Here is your main wallet address:', action: { action: 'check_balance', params: {} } }
  }

  // Buy USDC with card/bank (Circle onramp) — amount optional
  if (!/^(how|what|why|where|when|can|could|is|are|does|do|which)\b/.test(lower) && /\b(buy|purchase|top ?up|onramp|on-ramp)\b/.test(lower) && /\b(usdc|usd|dollars?|crypto|funds|card|bank)\b/.test(lower) && !/\b(service|agent|shop|swap|bridge)\b/.test(lower)) {
    const amt = lower.match(/\$\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:usdc|usd|dollars?)\b/)
    const amount = amt ? Number(amt[1] ?? amt[2]) : undefined
    return {
      reply: amount ? `Opening Buy USDC with $${amount} filled in.` : 'Opening Buy USDC. Pick an amount to continue.',
      action: { action: 'buy_usdc', params: amount ? { amount } : {} },
    }
  }

  // Faucet / free test USDC requests (not available on mainnet) → point to Buy USDC
  if (!/^(how|what|why|where|when|can|could|is|are|does|do|which)\b/.test(lower) && /\bfaucet\b|\bfree (?:test(?:net)? )?usdc\b|\b(?:get|claim|request)\b.*\btest(?:net)?\b.*\b(usdc|funds|tokens?)\b/.test(lower)) {
    return { reply: 'Nαn runs on Arc mainnet, so there is no free test USDC. Opening Buy USDC so you can add funds with a card or bank transfer.', action: { action: 'navigate', params: { page: 'onramp' } } }
  }

  // Export activity as CSV
  if (/\b(export|download)\b.*\b(activity|transactions?|history|csv)\b/.test(lower)) {
    return { reply: 'Exporting your activity as CSV…', action: { action: 'export_activity', params: {} } }
  }

  // Plain navigation: "open settings", "go to the bridge page", "show my activity"
  const nav = lower.match(/^(?:please\s+)?(?:open|go to|take me to|navigate to|show me|show)\s+(?:the\s+|my\s+)?([a-z -]{3,24}?)(?:\s+(?:page|tab|screen))?[.!?]*$/)
  if (nav) {
    const target = nav[1].trim().replace(/\s+/g, '-')
    const pages: Record<string, string> = {
      home: 'home', dashboard: 'dashboard', wallet: 'wallet', send: 'send', receive: 'receive', agent: 'agent',
      'agent-wallet': 'agent-wallet', bridge: 'bridge', swap: 'swap', gateway: 'gateway', onramp: 'onramp',
      activity: 'activity', history: 'activity', transactions: 'activity', settings: 'settings', recurring: 'recurring',
      notifications: 'notifications', support: 'support', faq: 'faq', about: 'about', feedback: 'feedback',
      suggestions: 'suggestions', profile: 'profile', favorites: 'favorites', exports: 'exports', invoices: 'exports',
      'payment-requests': 'payment-requests', requests: 'payment-requests',
      payroll: 'payroll', 'batch-payroll': 'payroll', converter: 'converter', 'currency-converter': 'converter',
      statement: 'exports', statements: 'exports', 'my-statement': 'exports',
    }
    const page = pages[target]
    if (page) return { reply: `Opening ${page.replace('-', ' ')}.`, action: { action: 'navigate', params: { page } } }
  }

  // Send to a @nanname or contact: "send 5 usdc to @aunty"
  {
    const m = text.match(/\b(?:send|pay|transfer)\s+\$?(\d+(?:\.\d+)?)\s*(?:usdc|usd|dollars?)?\s+to\s+(@[A-Za-z0-9-]{2,32})\b/i)
    if (!isQuestion && m) {
      return { reply: `Preparing to send ${m[1]} USDC to ${m[2]}…`, action: { action: 'send_usdc', params: { toAddress: m[2], amount: m[1] } } }
    }
  }

  // Referral
  if (!/^(how|why|where|when|can|could|does|do|which)\b/.test(lower) && /\b(referral|refer)\b.*\b(link|code)\b|\b(my|get|share|show)\b.*\breferral\b/.test(lower)) {
    return { reply: 'Here is your referral info…', action: { action: 'get_referral', params: {} } }
  }

  // NAN name availability: "is @ada available", "check if ada is available"
  {
    const m = lower.match(/(?:\bis\s+@?([a-z0-9-]{2,32})\s+(?:available|taken|free)\b|\bcheck\s+(?:if\s+)?(?:@([a-z0-9-]{2,32})\b|([a-z0-9-]{2,32})\s+(?:is\s+)?(?:available|free)\b))/)
    if (m && !/\b(usdc|balance|price|transaction)\b/.test(lower)) {
      return { reply: 'Checking the Nαn name registry…', action: { action: 'check_name', params: { name: (m[1] ?? m[2] ?? m[3]) } } }
    }
  }

  // Register a NAN name: "register @ada", "claim @ada for 2 years"
  {
    const m = text.match(/\b(?:register|claim|get)\s+(?:the\s+)?(?:nan\s+name\s+)?@([A-Za-z0-9-]{2,32})(?:\s+for\s+(1|2|5)\s*years?)?/i)
    if (!isQuestion && m) {
      return { reply: `Setting up @${m[1].toLowerCase()}…`, action: { action: 'register_name', params: { name: m[1].toLowerCase(), ...(m[2] ? { years: Number(m[2]) } : {}) } } }
    }
  }

  // Contacts
  if (!isQuestion && /\b(show|list|see)\b.*\b(my\s+)?contacts\b/.test(lower)) {
    return { reply: 'Here are your contacts…', action: { action: 'list_contacts', params: {} } }
  }

  // Payment requests overview
  if (!isQuestion && /\b(show|list|see)\b.*\bpayment requests\b/.test(lower)) {
    return { reply: 'Here are your payment requests…', action: { action: 'list_payment_requests', params: {} } }
  }

  // Recent transactions: "last 5 transactions", "what did I send this week"
  if (/\b(last|recent|latest)\s*(\d+)?\s*(transactions?|payments?|transfers?)\b|\bwhat\s+did\s+i\s+(send|receive|spend)\b|\bhow much\s+(did\s+i|have\s+i)\s+(send|sent|receive|received|spend|spent)\b/.test(lower)) {
    const n = lower.match(/\b(?:last|recent|latest)\s*(\d+)/)
    const period = /\btoday\b/.test(lower) ? 'today' : /\bweek\b/.test(lower) ? 'week' : /\bmonth\b/.test(lower) ? 'month' : undefined
    return { reply: 'Looking at your activity…', action: { action: 'list_activity', params: { ...(n ? { limit: Number(n[1]) } : {}), ...(period ? { period } : {}) } } }
  }

  // Logout
  if (/^(please\s+)?(log\s*out|sign\s*out|logout)[.!]*$/.test(lower)) {
    return { reply: 'Ready to log you out. Please confirm.', action: { action: 'logout', params: {} } }
  }

  return null
}

