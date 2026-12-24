/**
 * One Send screen: Home's Send card. Anything that used to open the plain "Transfer to" page asks Home to open the card instead.
 * The request lives in session storage for one trip to Home and is read once.
 */
const KEY = 'nan_open_send_card'

export function requestSendCard(): void {
  try { sessionStorage.setItem(KEY, '1') } catch { /* storage blocked: Home still opens */ }
}

/** When the request was last taken. A draw that runs twice while Home opens (React does this in development) still sees it. */
let takenAt = 0

/** True when a Send card was asked for. The request is used up, but stays visible for a few seconds to a second read. */
export function takeSendCardRequest(): boolean {
  if (Date.now() - takenAt < 3000) return true
  try {
    if (sessionStorage.getItem(KEY) !== '1') return false
    sessionStorage.removeItem(KEY)
    takenAt = Date.now()
    return true
  } catch { return false }
}
