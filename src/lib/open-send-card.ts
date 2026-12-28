/**
 * One Send screen: Home's Send card. Anything that used to open the plain "Transfer to" page asks Home to open the card instead.
 * The request lives in session storage for one trip to Home and is read once.
 */
const KEY = 'nan_open_send_card'

export const OPEN_SEND_EVENT = 'nan-open-send-card'

/** Asks Home to open its Send card. `homeIsOpen` says Home is already showing, so it hears the event instead of reading the request on arrival. */
export function requestSendCard(homeIsOpen = false): void {
  if (homeIsOpen) { window.dispatchEvent(new Event(OPEN_SEND_EVENT)); return }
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

/** Home's "Add money" card, asked for from the desktop sidebar. Same idea: one request, read once on arrival, or heard live when Home is already open. */
const ADD_KEY = 'nan_open_add_money'
export const OPEN_ADD_MONEY_EVENT = 'nan-open-add-money'

/** Asks Home to open Add money. `homeIsOpen` says Home is already showing, so it hears the event instead of reading the request on arrival. */
export function requestAddMoney(homeIsOpen: boolean): void {
  if (homeIsOpen) { window.dispatchEvent(new Event(OPEN_ADD_MONEY_EVENT)); return }
  try { sessionStorage.setItem(ADD_KEY, '1') } catch { /* storage blocked: Home still opens */ }
}

let addTakenAt = 0
/** True when Add money was asked for; used up, but still visible for a few seconds to a second read (development draws twice). */
export function takeAddMoneyRequest(): boolean {
  if (Date.now() - addTakenAt < 3000) return true
  try {
    if (sessionStorage.getItem(ADD_KEY) !== '1') return false
    sessionStorage.removeItem(ADD_KEY)
    addTakenAt = Date.now()
    return true
  } catch { return false }
}

/** Home's History (the same screen a phone shows): asked for from anywhere that used to open the older Activity page. */
const HISTORY_KEY = 'nan_open_history'
export const OPEN_HISTORY_EVENT = 'nan-open-history'

/** Asks Home to open its History. `homeIsOpen` says Home is already showing, so it hears the event instead of reading the request on arrival. */
export function requestHistory(homeIsOpen: boolean): void {
  if (homeIsOpen) { window.dispatchEvent(new Event(OPEN_HISTORY_EVENT)); return }
  try { sessionStorage.setItem(HISTORY_KEY, '1') } catch { /* storage blocked: Home still opens */ }
}

let historyTakenAt = 0
/** True when History was asked for; used up, but still visible for a few seconds to a second read (development draws twice). */
export function takeHistoryRequest(): boolean {
  if (Date.now() - historyTakenAt < 3000) return true
  try {
    if (sessionStorage.getItem(HISTORY_KEY) !== '1') return false
    sessionStorage.removeItem(HISTORY_KEY)
    historyTakenAt = Date.now()
    return true
  } catch { return false }
}
