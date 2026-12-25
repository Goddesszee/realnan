/**
 * fetch that gives up instead of spinning for ever. Without this a request that stalls (a server waking up, a bad
 * connection) leaves a screen loading until the person closes the app. When it gives up it throws an error with a
 * plain message, so the screen can show it and let the person try again.
 */
export class RequestTimeout extends Error {
  constructor(message = 'This is taking longer than usual. Check your connection and try again.') { super(message); this.name = 'RequestTimeout' }
}

export async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, ms = 25_000): Promise<Response> {
  const ctrl = new AbortController()
  // If the caller already passes a signal, aborting it still stops this request too.
  init.signal?.addEventListener('abort', () => ctrl.abort(), { once: true })
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; ctrl.abort() }, ms)
  try {
    return await fetch(input, { ...init, signal: ctrl.signal })
  } catch (e) {
    if (timedOut) throw new RequestTimeout()
    throw e
  } finally {
    clearTimeout(timer)
  }
}
