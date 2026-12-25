/**
 * api/_support-ai.ts - the Nαn support assistant.
 *
 * People talk to this first. It answers from the app's own help content. When it cannot solve the problem (or the person asks for a human,
 * or money is stuck), it says so and sets `handoff`, and the app then opens a ticket for a live agent with the chat attached.
 * Order: OpenAI, then Groq, then a keyword match on the FAQ so the chat still works with no AI key.
 */
import { FAQS } from '../src/lib/about-faq-content.js'

export interface SupportTurn { role: 'user' | 'assistant'; content: string }
export interface SupportAiResult { reply: string; handoff: boolean }

const MARKER = '[[HANDOFF]]'
const HUMAN = /\b(human|real person|live agent|agent please|support agent|representative|someone from|talk to (a |an )?(person|agent|someone)|speak (to|with) (a |an )?(person|agent|someone)|customer care|customer service)\b/i

const FACTS = `Fees: send and receive USDC free; swaps 0.3%; bridging 0.5%; buying USDC with card or bank 1%; card load or top-up 2%; safe payments 1% from the seller; naira deposits and bank payouts 0.6% (at most N1,000); converting held USD, EUR, GBP, CAD or AED to USDC and payouts in other currencies 3%; a Nαn name costs 2 USDC for 1 year, 3 for 2 years, 8 for 5 years.
Sign in: Google, passkey, email code, or an existing wallet. Email and passkey wallets need no seed phrase. Transfers on a blockchain cannot be reversed.
Add money: by naira bank transfer (N1,000 to N500,000) or by card or bank with Buy USDC. Send to a bank pays naira to any Nigerian bank account (minimum N1,000).
Cards: virtual Mastercard made with your card PIN. Add at least $5 to the card wallet first, then create the card. Freeze, top up, show details and close from the Cards tab.
Business: a separate account with its own wallet, PIN, cards, bank accounts and Nαn name. Switch between Personal and Business from the name at the top of Home.
Sections: Home (balance, accounts), Cards, Agent Wallet, Profile, and a menu with Send, Receive, Swap, Bridge, Gateway, Recurring, Invoices, Statement, Settings, Support, FAQ.`

function systemPrompt(): string {
  const faq = FAQS.map(f => `[${f.category}] Q: ${f.question}\nA: ${f.answer}`).join('\n\n').slice(0, 16000)
  return `You are Nαn Support, the help chat inside the Nαn money app (USDC on Arc). Be exact and brief: at most 70 words, plain text, no markdown, no emoji.
Answer the person's actual question with the specific steps, screen names, amounts and fees from the facts and help content below. No filler, no generic advice, no "contact support" unless it is the right next step.
Never invent features, fees, limits, times or addresses. If the help content does not cover it, say so.
Never ask for a PIN, passkey, seed phrase, private key or full card number, and tell people not to share them.
When you could not solve it, or the person asks for a human, or money is missing or stuck, a payment went to the wrong place, they are locked out, fraud is suspected, or there is a dispute: say in one sentence what to check in the FAQ (name the FAQ section), say a live agent can take it if the FAQ does not help, and end your reply with ${MARKER}. Do not say you are connecting them: they request live support themselves with a button.
If you solved it, give the answer and stop.

FACTS
${FACTS}

HELP CONTENT
${faq}`
}

const clean = (turns: SupportTurn[]): SupportTurn[] =>
  turns.filter(t => (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string' && t.content.trim())
    .slice(-12).map(t => ({ role: t.role, content: t.content.trim().slice(0, 1000) }))

async function callLlm(url: string, key: string, model: string, messages: Array<{ role: string; content: string }>): Promise<string | null> {
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, max_tokens: 300, temperature: 0.2 }),
      signal: AbortSignal.timeout(20_000),
    })
    const d = await r.json() as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } }
    if (d.error) throw new Error(d.error.message)
    return d.choices?.[0]?.message?.content?.trim() || null
  } catch (e) {
    console.error('[support-ai] LLM error:', e instanceof Error ? e.message : e)
    return null
  }
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3))

/** No AI key: pick the FAQ answer that shares the most words with the question, or hand off. */
function faqAnswer(question: string): SupportAiResult {
  const q = words(question)
  let best: { score: number; answer: string } = { score: 0, answer: '' }
  for (const f of FAQS) {
    const hay = words(`${f.question} ${f.question} ${f.answer}`)
    let score = 0
    for (const w of q) if (hay.has(w)) score++
    if (score > best.score) best = { score, answer: f.answer }
  }
  if (best.score >= 2) return { reply: best.answer.slice(0, 600), handoff: false }
  return { reply: 'I could not find that in our help pages. Check the FAQ, and if it does not help, request live support and an agent will reply here.', handoff: true }
}

export async function supportAi(turns: SupportTurn[]): Promise<SupportAiResult> {
  const history = clean(turns)
  const last = [...history].reverse().find(t => t.role === 'user')
  if (!last) return { reply: 'How can I help?', handoff: false }
  if (HUMAN.test(last.content)) return { reply: 'A live agent can take this. Check the FAQ first, as it may be quicker. If it does not help, request live support below.', handoff: true }

  const messages = [{ role: 'system', content: systemPrompt() }, ...history]
  const raw =
    (process.env.OPENAI_API_KEY ? await callLlm('https://api.openai.com/v1/chat/completions', process.env.OPENAI_API_KEY, 'gpt-4o-mini', messages) : null)
    ?? (process.env.GROQ_API_KEY ? await callLlm('https://api.groq.com/openai/v1/chat/completions', process.env.GROQ_API_KEY, 'llama-3.3-70b-versatile', messages) : null)
  if (!raw) return faqAnswer(last.content)
  const handoff = raw.includes(MARKER)
  const reply = raw.split(MARKER).join('').trim() || (handoff ? 'Check the FAQ, and if it does not help, request live support below.' : 'How else can I help?')
  return { reply, handoff }
}
