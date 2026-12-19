/**
 * balance-text.ts - decides whether an agent reply is a wallet balance report, so the chat can show a balance card.
 */

// Detects patterns like "main wallet balance: 0 usdc" or "main wallet\n0.00 usdc"
export function extractBalances(text: string): { main?: string; agent?: string } | null {
  const lower = text.toLowerCase()
  if (!lower.includes('usdc')) return null
  // A list of services, spending or receipts is not a balance report, even when it names the
  // agent wallet and an amount in USDC.
  if (/\bservices?\b|\bper request\b|\bspent\b|\btransaction confirmed\b|^\s*sent\b/.test(lower)) return null
  // Only a message that talks about a wallet balance counts.
  const talksBalance = /\bbalances?\b|\b(?:main|agent) wallet has\b|\b(?:main|agent) wallet:\s*\*{0,2}\d/.test(lower)
  if (!talksBalance) return null
  // The amount must sit right next to the wallet name, never somewhere further down the text.
  const mainMatch = lower.match(/\bmain(?: wallet)?\b[^0-9\n]{0,30}(\d+(?:\.\d+)?)\s*usdc/)
  const agentMatch = lower.match(/\bagent(?: wallet)?\b[^0-9]{0,30}(\d+(?:\.\d+)?)\s*usdc/)
  if (!mainMatch && !agentMatch) return null
  return { main: mainMatch?.[1], agent: agentMatch?.[1] }
}
