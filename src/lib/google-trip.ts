/**
 * What Circle's Google login needs to remember across its full-page trip to Google and back: the device token and key
 * (and the browser's device id). Circle's guide keeps these in cookies, "not React state, because the OAuth redirect
 * reloads the page". Cookies survive the trip in every browser and in-app browser; sessionStorage is kept as a second copy.
 * They live for 15 minutes and are removed as soon as the login finishes.
 */
const NAMES = ['nan_g_deviceToken', 'nan_g_deviceEncryptionKey', 'nan_g_deviceId'] as const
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
