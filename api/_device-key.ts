/**
 * api/_device-key.ts - "unlock with your phone's own lock" for accounts that sign in with email or Google.
 *
 * A person can add a key that lives in this phone's secure hardware (WebAuthn). Using it needs the phone's fingerprint, face, PIN or
 * pattern (user verification is required, so a bare tap is refused). The server keeps only the key's PUBLIC half. When the app locks,
 * the session is marked locked and serves nothing; unlocking is the phone proving, with a signature over a fresh one-time challenge,
 * that the same key is in front of the app. Nothing here can be copied from the browser and replayed.
 */
import type { VercelRequest } from '@vercel/node'
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server'
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server'
import { siteHost, type Kv } from './_auth-core.js'

const RP_NAME = 'Nαn'
const MAX_KEYS = 5
const CHALLENGE_SEC = 300

interface Cred { uid: string; pub: string; counter: number; created: number; transports?: string[]; /** Last time it opened the app. A key not used for 90 days stops opening it. */ lastUsed?: number; /** How the person signed in when they turned it on, so the new session carries the same label. */ method?: string }

/** A phone lock that has not been used for this long no longer signs anyone in (it still unlocks a live session). */
const SIGNIN_IDLE_MS = 90 * 24 * 60 * 60 * 1000

const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64url')
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'))

/** The site's own name (no port), which the phone ties every key to. */
export const rpIdOf = (req: VercelRequest) => siteHost(req).split(':')[0]
/** The page the request came from. It was already checked against the site by the caller. */
const originOf = (req: VercelRequest) => String(req.headers.origin ?? '')

const credKey = (id: string) => `auth:devcred:${id}`
const setKey = (uid: string) => `auth:devcreds:${uid}`
const chalKey = (uid: string, purpose: 'reg' | 'unlock') => `auth:devchal:${purpose}:${uid}`

export async function deviceKeyIds(kv: Kv, uid: string): Promise<string[]> {
  return ((await kv.smembers(setKey(uid))) as string[]).filter(Boolean)
}

/** What the phone is asked to create. The person's own other keys are excluded so one phone does not add the same key twice. */
export async function registerOptions(kv: Kv, req: VercelRequest, user: { uid: string; email: string }) {
  const ids = await deviceKeyIds(kv, user.uid)
  if (ids.length >= MAX_KEYS) return null
  const options = await generateRegistrationOptions({
    rpName: RP_NAME, rpID: rpIdOf(req), userName: user.email || 'Nαn account', userID: new TextEncoder().encode(user.uid),
    attestationType: 'none', timeout: 60_000,
    excludeCredentials: ids.map(id => ({ id })),
    // A key in this phone only, and always behind the phone's own lock.
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
  })
  await kv.set(chalKey(user.uid, 'reg'), options.challenge, { ex: CHALLENGE_SEC })
  return options
}

/** Checks the phone's answer and saves the public key. Returns the key's id, or null when anything does not check out. */
export async function registerKey(kv: Kv, req: VercelRequest, uid: string, response: RegistrationResponseJSON, method?: string): Promise<string | null> {
  const challenge = (await kv.getdel(chalKey(uid, 'reg'))) as string | null
  if (!challenge) return null
  try {
    const v = await verifyRegistrationResponse({
      response, expectedChallenge: challenge, expectedOrigin: originOf(req), expectedRPID: rpIdOf(req),
      requireUserPresence: true, requireUserVerification: true,
    })
    if (!v.verified) return null
    const c = v.registrationInfo.credential
    if (await kv.get(credKey(c.id))) return null
    const rec: Cred = { uid, pub: b64(c.publicKey), counter: c.counter, created: Date.now(), lastUsed: Date.now(), ...(method ? { method } : {}), ...(c.transports ? { transports: c.transports } : {}) }
    await kv.set(credKey(c.id), rec)
    await kv.sadd(setKey(uid), c.id)
    return c.id
  } catch { return null }
}

/** What the phone is asked to sign to unlock. Null when the person has no key to ask for. */
export async function unlockOptions(kv: Kv, req: VercelRequest, uid: string) {
  const ids = await deviceKeyIds(kv, uid)
  if (!ids.length) return null
  const options = await generateAuthenticationOptions({ rpID: rpIdOf(req), allowCredentials: ids.map(id => ({ id })), userVerification: 'required', timeout: 60_000 })
  await kv.set(chalKey(uid, 'unlock'), options.challenge, { ex: CHALLENGE_SEC })
  return options
}

/** True only when one of this person's own keys signed the fresh challenge with the phone's lock. The challenge works once. */
export async function checkUnlock(kv: Kv, req: VercelRequest, uid: string, response: AuthenticationResponseJSON): Promise<boolean> {
  const challenge = (await kv.getdel(chalKey(uid, 'unlock'))) as string | null
  if (!challenge || typeof response?.id !== 'string') return false
  const rec = await kv.get<Cred>(credKey(response.id))
  // A key that belongs to someone else never unlocks this account.
  if (!rec || rec.uid !== uid) return false
  try {
    const v = await verifyAuthenticationResponse({
      response, expectedChallenge: challenge, expectedOrigin: originOf(req), expectedRPID: rpIdOf(req),
      credential: { id: response.id, publicKey: unb64(rec.pub), counter: rec.counter, ...(rec.transports ? { transports: rec.transports as never } : {}) },
      requireUserVerification: true,
    })
    if (!v.verified) return false
    await kv.set(credKey(response.id), { ...rec, counter: v.authenticationInfo.newCounter, lastUsed: Date.now() })
    return true
  } catch { return false }
}

/** Removes one of the person's keys. Returns false when it is not theirs. */
export async function removeKey(kv: Kv, uid: string, id: string): Promise<boolean> {
  const rec = await kv.get<Cred>(credKey(id))
  if (!rec || rec.uid !== uid) return false
  await kv.del(credKey(id))
  await kv.srem(setKey(uid), id)
  return true
}

/** Removes every key (signing out everywhere). */
export async function removeAllKeys(kv: Kv, uid: string): Promise<void> {
  for (const id of await deviceKeyIds(kv, uid)) await kv.del(credKey(id))
  await kv.del(setKey(uid))
}

const signinChalKey = (id: string) => `auth:devchal:signin:${id}`

/**
 * Signing in with the phone's lock when there is NO session (the 7 days ended, or the session was ended). The phone names its key by id;
 * the server finds the account that owns it and asks that key, and only that key, to sign a fresh one-time challenge.
 * Null when the key is unknown or has not been used for 90 days.
 */
export async function signinOptions(kv: Kv, req: VercelRequest, credentialId: string) {
  const rec = typeof credentialId === 'string' && /^[A-Za-z0-9_-]{16,512}$/.test(credentialId) ? await kv.get<Cred>(credKey(credentialId)) : null
  if (!rec || Date.now() - (rec.lastUsed ?? rec.created) > SIGNIN_IDLE_MS) return null
  const options = await generateAuthenticationOptions({ rpID: rpIdOf(req), allowCredentials: [{ id: credentialId }], userVerification: 'required', timeout: 60_000 })
  await kv.set(signinChalKey(credentialId), options.challenge, { ex: CHALLENGE_SEC })
  return options
}

/** The account (and the sign-in label) the phone proved it owns, or null. The challenge works once. */
export async function checkSignin(kv: Kv, req: VercelRequest, response: AuthenticationResponseJSON): Promise<{ uid: string; method?: string } | null> {
  if (typeof response?.id !== 'string') return null
  const challenge = (await kv.getdel(signinChalKey(response.id))) as string | null
  const rec = challenge ? await kv.get<Cred>(credKey(response.id)) : null
  if (!challenge || !rec || Date.now() - (rec.lastUsed ?? rec.created) > SIGNIN_IDLE_MS) return null
  try {
    const v = await verifyAuthenticationResponse({
      response, expectedChallenge: challenge, expectedOrigin: originOf(req), expectedRPID: rpIdOf(req),
      credential: { id: response.id, publicKey: unb64(rec.pub), counter: rec.counter, ...(rec.transports ? { transports: rec.transports as never } : {}) },
      requireUserVerification: true,
    })
    if (!v.verified) return null
    await kv.set(credKey(response.id), { ...rec, counter: v.authenticationInfo.newCounter, lastUsed: Date.now() })
    return { uid: rec.uid, ...(rec.method ? { method: rec.method } : {}) }
  } catch { return null }
}
