/**
 * profile-sync - keeps the person's name, bio and photo on their account, not just in this browser.
 * The browser copy can be lost (cleared storage, a new phone, a full storage quota), so every change is also
 * sent to the server, and the photo gets a second small local copy that survives a full storage quota.
 */
import { useAppStore } from '../store/appStore'

const AVATAR_KEY = 'nan_avatar_v1'

export interface SavedProfile { displayName?: string; bio?: string; avatarUrl?: string; logoUrl?: string }

/** The wallet address that identifies this person on the server, or an empty string. */
export function profileAddress(wagmiAddress?: string): string {
  const a = useAppStore.getState().auth
  return wagmiAddress ?? a?.circleWalletAddress ?? a?.walletAddress ?? ''
}

function headers(): Record<string, string> {
  const t = useAppStore.getState().auth?.sessionToken
  return { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }
}

const PENDING_KEY = 'nan_profile_pending'

/** Changes that could not reach the server (offline, or signed out at that moment). They are sent again the next time Home loads. */
function savePending(patch: SavedProfile) {
  try {
    const now = JSON.parse(localStorage.getItem(PENDING_KEY) ?? '{}') as SavedProfile
    // The photo can be big and has its own local copy, so only the name and bio wait here.
    const { displayName, bio } = patch
    localStorage.setItem(PENDING_KEY, JSON.stringify({ ...now, ...(displayName !== undefined ? { displayName } : {}), ...(bio !== undefined ? { bio } : {}) }))
  } catch { /* storage blocked */ }
}
export function pendingProfile(): SavedProfile | null {
  try { const p = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') as SavedProfile | null; return p && (p.displayName !== undefined || p.bio !== undefined) ? p : null } catch { return null }
}
export function clearPending() { try { localStorage.removeItem(PENDING_KEY) } catch { /* storage blocked */ } }

/** Save a change to the account. Never throws: the local copy has already been updated, and a change the server did not take is kept to try again. */
export async function pushProfile(patch: SavedProfile, wagmiAddress?: string): Promise<boolean> {
  const ok = await pushNow(patch, wagmiAddress)
  if (!ok) savePending(patch)
  return ok
}

async function pushNow(patch: SavedProfile, wagmiAddress?: string): Promise<boolean> {
  if (patch.avatarUrl !== undefined) {
    try {
      if (patch.avatarUrl) localStorage.setItem(AVATAR_KEY, patch.avatarUrl)
      else localStorage.removeItem(AVATAR_KEY)
    } catch { /* storage full or blocked */ }
  }
  try {
    const r = await fetch('/api/account/profile', { method: 'PATCH', headers: headers(), body: JSON.stringify({ ...patch, address: profileAddress(wagmiAddress) }) })
    return r.ok
  } catch { return false }
}

/** Read what is saved on the account. Returns null when nothing can be read. */
export async function pullProfile(wagmiAddress?: string): Promise<SavedProfile | null> {
  const address = profileAddress(wagmiAddress)
  const hasSession = !!useAppStore.getState().auth?.sessionToken
  if (!address && !hasSession) return null
  try {
    const r = await fetch(`/api/account/profile?address=${encodeURIComponent(address)}`, { headers: headers() })
    if (!r.ok) return null
    const d = await r.json() as { profile?: SavedProfile | null }
    return d.profile ?? null
  } catch { return null }
}

/** The small local copy of the photo, for when the main saved state had to drop it. */
export function localAvatar(): string {
  try { return localStorage.getItem(AVATAR_KEY) ?? '' } catch { return '' }
}
