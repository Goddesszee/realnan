/**
 * What Circle's Google login needs to remember across its full-page trip to Google and back: the device token and key
 * (and the browser's device id). Circle's guide keeps these in cookies, "not React state, because the OAuth redirect
 * reloads the page". Cookies survive the trip in every browser and in-app browser; sessionStorage is kept as a second copy.
 * They live for 15 minutes and are removed as soon as the login finishes.
 */
const NAMES = ['nan_g_deviceToken', 'nan_g_deviceEncryptionKey', 'nan_g_deviceId', 'nan_g_silent'] as const
type Name = typeof NAMES[number]
const MAX_AGE_SEC = 15 * 60

export function tripGet(name: Name): string {
  try {
    for (const part of document.cookie.split(';')) {
      const i = part.indexOf('=')
      if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
    }
  } catch { /* cookies unavailable */ }
  try { return sessionStorage.getItem(name) ?? '' } catch { return '' }
}

export function tripSet(name: Name, value: string): void {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${MAX_AGE_SEC}; SameSite=Lax${secure}`
  } catch { /* cookies unavailable */ }
  try { sessionStorage.setItem(name, value) } catch { /* storage unavailable */ }
}

export function tripClear(): void {
  for (const name of NAMES) {
    try { document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax` } catch { /* ignore */ }
    try { sessionStorage.removeItem(name) } catch { /* ignore */ }
  }
}

/**
 * Starting Google's trip by itself (right after the first Google sign-in) may happen once. If the person comes back without
 * a result, the screen waits for a tap instead of sending them to Google again and again.
 */
const AUTO_FLAG = 'nan_g_auto'
export const autoStartUsed = (): boolean => {
  try { if (document.cookie.split(';').some(p => p.trim().startsWith(`${AUTO_FLAG}=`))) return true } catch { /* ignore */ }
  try { return sessionStorage.getItem(AUTO_FLAG) === '1' } catch { return false }
}
export const markAutoStart = (): void => {
  try { document.cookie = `${AUTO_FLAG}=1; Path=/; Max-Age=${10 * 60}; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}` } catch { /* ignore */ }
  try { sessionStorage.setItem(AUTO_FLAG, '1') } catch { /* ignore */ }
}
export const clearAutoStart = (): void => {
  try { document.cookie = `${AUTO_FLAG}=; Path=/; Max-Age=0; SameSite=Lax` } catch { /* ignore */ }
  try { sessionStorage.removeItem(AUTO_FLAG) } catch { /* ignore */ }
}
