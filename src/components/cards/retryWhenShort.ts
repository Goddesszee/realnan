/**
 * The card partner is the one that knows what its account can pay. When it refuses a card request with "Insufficient balance. Needed $X, available $Y",
 * this sends exactly the missing amount from the person's wallet to the account the card is charged against, waits for the partner to show it,
 * and asks again, instead of trusting our own idea of that balance. If the partner still shows the same balance after the money was sent, it says so plainly.
 */
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** "Needed $2.65, available $1.56" from the partner's refusal. */
export function readShort(message: string): { needed: number; available: number } | null {
  const m = /needed\s*\$?\s*([\d,]+(?:\.\d+)?)[^$\d]*available\s*\$?\s*([\d,]+(?:\.\d+)?)/i.exec(message)
  if (!m) return null
  const needed = Number(m[1].replace(/,/g, '')), available = Number(m[2].replace(/,/g, ''))
  return Number.isFinite(needed) && Number.isFinite(available) && needed > available ? { needed, available } : null
}

export async function retryWhenShort<T>(
  run: () => Promise<T>,
  /** Sends `shortUsd` from the person's wallet to the account the card is charged against. */
  send: (shortUsd: number) => Promise<void>,
  opts: { notify: (message: string) => void; /** Gives the next ask a new attempt id (the last one was plainly refused, so nothing happened). */ fresh: () => void; maxWaitMs?: number; pollMs?: number },
): Promise<T> {
  const started = Date.now()
  let sent = 0
  let first = -1
  for (;;) {
    try { return await run() } catch (e) {
      const need = readShort(e instanceof Error ? e.message : String(e))
      if (!need) throw e
      if (sent === 0) {
        const short = Math.ceil((need.needed - need.available + 0.02) * 100) / 100
        opts.notify(`The card account is short by $${short.toFixed(2)}. Adding it from your wallet…`)
        await send(short)
        sent = short; first = need.available
      } else if (Date.now() - started > (opts.maxWaitMs ?? 120_000)) {
        throw new Error(need.available <= first + 0.005
          ? `The card account still shows $${need.available.toFixed(2)} after $${sent.toFixed(2)} was sent to it, so your money has not reached the account the card is paid from. Please contact support with this message. Nothing else was taken.`
          : `The card account shows $${need.available.toFixed(2)} but needs $${need.needed.toFixed(2)}. Please try again in a moment.`)
      } else opts.notify('Waiting for the card account to show your money…')
      opts.fresh()
      await sleep(opts.pollMs ?? 3000)
    }
  }
}
