/**
 * onramp-fee.ts - talks to /api/onramp-fee (server: api/_onramp-fee.ts).
 *
 * NAN's 1% fee on buying USDC is collected after the purchase: the deposit is reported, the server reads it on the chain and works
 * out the fee, the person pays it to NAN's fee wallet, and the server reads that payment on the chain. The amounts and the wallet
 * always come from the server. The sign-in cookie identifies the person, so nothing here is a secret.
 */
export interface OnrampFeeStatus { dueUsd: number; blocking: boolean; to: string; bps: number }

export class OnrampFeeError extends Error {
  code?: string
}

interface Reply { success?: boolean; error?: string; code?: string; dueUsd?: number; blocking?: boolean; to?: string; bps?: number; addedUsd?: number; paidUsd?: number }

async function call(action: 'status' | 'record' | 'claim', address: string, txHash?: string): Promise<Reply> {
  const res = await fetch('/api/onramp-fee', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, address, ...(txHash ? { txHash } : {}) }),
  })
  const j = await res.json().catch(() => ({})) as Reply
  if (!res.ok || j.success === false) {
    const e = new OnrampFeeError(j.error ?? `Request failed (${res.status})`)
    e.code = j.code
    throw e
  }
  return j
}

const toStatus = (j: Reply): OnrampFeeStatus => ({ dueUsd: j.dueUsd ?? 0, blocking: j.blocking === true, to: j.to ?? '', bps: j.bps ?? 100 })

/** What this wallet owes, if anything. */
export const fetchOnrampFee = async (address: string): Promise<OnrampFeeStatus> => toStatus(await call('status', address))
/** Reports a deposit transaction. The server reads it on the chain and adds the fee due. */
export const recordOnrampDeposit = async (address: string, txHash: string): Promise<OnrampFeeStatus> => toStatus(await call('record', address, txHash))
/** Reports the fee payment. The server reads it on the chain and lowers the fee due. */
export const claimOnrampFeePayment = async (address: string, txHash: string): Promise<OnrampFeeStatus> => toStatus(await call('claim', address, txHash))
