/**
 * Circle's Google login leaves the site and comes back with the result in the address (#state=...&id_token=...).
 * The page is "returning from Google" only while that result is in the address. Keys saved in sessionStorage for the
 * trip are not proof on their own: after an abandoned or failed try they stay behind, and every later open of the app
 * would be sent back to the Google wallet step again and again.
 *
 * This is read once, when the app first loads, before Circle's SDK reads the address and clears it.
 */
import { tripClear, tripGet } from './google-trip'

let lost = false

function read(): boolean {
  try {
    const hasResult = /(^#|&)(id_token|access_token|error)=/.test(window.location.hash)
    const hasTrip = !!tripGet('nan_g_deviceToken')
    if (hasResult && hasTrip) return true
    // Nothing is coming back, so anything left over from an earlier try is stale.
    if (hasTrip) { lost = true; tripClear() }
  } catch { /* storage unavailable */ }
  return false
}

/** True only for the page load that Google just sent the person back to. */
export const RETURNING_FROM_GOOGLE_WALLET = typeof window !== 'undefined' && read()

/** True when a Google trip had started but this page load carries no result from it (the address came back empty). */
export const GOOGLE_TRIP_CAME_BACK_EMPTY = lost
