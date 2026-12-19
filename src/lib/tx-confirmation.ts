/** Helpers for showing a sent payment as a receipt: read the confirmation text, shorten and copy a hash. */
import { toast } from 'sonner'

export interface Confirmation {
  amount: string
  token: string
  to: string
  source: string
  network: string
  status: string
  txHash: string
}

const field = (text: string, label: string): string =>
  new RegExp(`^[•\\-*\\s]*${label}:\\s*(.+?)\\s*$`, 'im').exec(text)?.[1]?.trim() ?? ''

/** Reads the "Transaction confirmed" message the app writes after a USDC send. Returns null for anything else. */
export function parseConfirmation(text: string): Confirmation | null {
  if (!/transaction confirmed/i.test(text)) return null
  const txHash = /0x[a-fA-F0-9]{64}/.exec(field(text, 'Tx hash'))?.[0] ?? ''
  const amountLine = field(text, 'Amount')
  const amount = /(\d[\d,]*(?:\.\d+)?)/.exec(amountLine)?.[1] ?? ''
  if (!amount || !txHash) return null
  const token = /\b(USDC|EURC)\b/i.exec(amountLine)?.[1]?.toUpperCase() ?? 'USDC'
  return {
    amount, token, txHash,
    to: field(text, 'Recipient'),
    source: field(text, 'Source wallet') || 'Main wallet',
    network: field(text, 'Network') || 'Arc',
    status: field(text, 'Status') || 'Confirmed',
  }
}

/** 0x30182339…ac366a: enough to recognise, short enough to fit a phone. */
export function shortHash(hash: string, head = 10, tail = 8): string {
  return hash.length > head + tail + 1 ? `${hash.slice(0, head)}…${hash.slice(-tail)}` : hash
}

/** Copies text, also in in-app browsers that block the clipboard API. Shows a message either way. */
export async function copyText(value: string, what = 'Copied'): Promise<boolean> {
  let ok = false
  try {
    await navigator.clipboard.writeText(value)
    ok = true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = value
      ta.setAttribute('readonly', '')
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;'
      document.body.appendChild(ta)
      ta.select()
      ta.setSelectionRange(0, value.length)
      ok = document.execCommand('copy')
      ta.remove()
    } catch { ok = false }
  }
  if (ok) toast.success(what)
  else toast.error('Could not copy. Press and hold the text to copy it.')
  return ok
}
