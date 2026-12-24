import { beforeEach, expect, test } from 'bun:test'
import crypto from 'crypto'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import type { VercelRequest } from '@vercel/node'
import { checkUnlock, registerKey, registerOptions, removeKey, unlockOptions } from '../api/_device-key'
import type { Kv } from '../api/_auth-core'

// A phone's secure hardware, played by Node's own crypto: it makes a P-256 key, and signs only what a real authenticator would.
const store = new Map<string, unknown>()
const sets = new Map<string, Set<string>>()
const kv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => { store.set(k, v); return 'OK' },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  del: async (k: string) => { store.delete(k); return 1 },
  sadd: async (k: string, v: string) => { (sets.get(k) ?? sets.set(k, new Set()).get(k)!).add(v); return 1 },
  srem: async (k: string, v: string) => { sets.get(k)?.delete(v); return 1 },
  smembers: async (k: string) => [...(sets.get(k) ?? [])],
} as unknown as Kv

const ORIGIN = 'https://nanarc.xyz'
const req = (origin = ORIGIN) => ({ headers: { host: 'nanarc.xyz', origin, 'x-forwarded-proto': 'https' } } as unknown as VercelRequest)
const b64 = (b: Buffer | Uint8Array) => Buffer.from(b).toString('base64url')
const sha = (b: Buffer | string) => crypto.createHash('sha256').update(b).digest()

class Phone {
  key = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  credId = crypto.randomBytes(32)
  counter = 0
  private authData(flags: number, withKey: boolean) {
    const head = Buffer.concat([sha('nanarc.xyz'), Buffer.from([flags]), Buffer.from([0, 0, 0, this.counter])])
    if (!withKey) return head
    const jwk = this.key.publicKey.export({ format: 'jwk' }) as { x: string; y: string }
    const cose = isoCBOR.encode(new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]))
    const len = Buffer.alloc(2); len.writeUInt16BE(this.credId.length)
    return Buffer.concat([head, Buffer.alloc(16), len, this.credId, Buffer.from(cose)])
  }
  register(challenge: string, o: { origin?: string; flags?: number } = {}) {
    const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge, origin: o.origin ?? ORIGIN, crossOrigin: false }))
    const attestationObject = isoCBOR.encode(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', this.authData(o.flags ?? 0x45, true)]]))
    return { id: b64(this.credId), rawId: b64(this.credId), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(clientDataJSON), attestationObject: b64(attestationObject), transports: ['internal'] } }
  }
  sign(challenge: string, o: { origin?: string; flags?: number } = {}) {
    this.counter++
    const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: o.origin ?? ORIGIN, crossOrigin: false }))
    const authenticatorData = this.authData(o.flags ?? 0x05, false)
    const signature = crypto.sign('sha256', Buffer.concat([authenticatorData, sha(clientDataJSON)]), this.key.privateKey)
    return { id: b64(this.credId), rawId: b64(this.credId), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(clientDataJSON), authenticatorData: b64(authenticatorData), signature: b64(signature) } }
  }
}

beforeEach(() => { store.clear(); sets.clear() })

async function enrolled(uid = 'u1') {
  const phone = new Phone()
  const o = await registerOptions(kv, req(), { uid, email: 'a@b.co' })
  expect(o).not.toBeNull()
  // the phone is only ever asked for its own lock, on this phone
  expect(o!.authenticatorSelection).toMatchObject({ authenticatorAttachment: 'platform', userVerification: 'required' })
  const id = await registerKey(kv, req(), uid, phone.register(o!.challenge) as never)
  expect(id).toBe(b64(phone.credId))
  return phone
}
const unlock = async (uid: string, answer: (challenge: string) => unknown) => {
  const o = await unlockOptions(kv, req(), uid)
  return o ? checkUnlock(kv, req(), uid, answer(o.challenge) as never) : false
}

test('only the public half of the phone key is stored', async () => {
  await enrolled()
  const saved = JSON.stringify([...store.entries()])
  expect(saved).toContain('"pub"')
  expect(saved).not.toContain('PRIVATE')
})

test('the phone that was enrolled unlocks; the same answer cannot be used twice', async () => {
  const phone = await enrolled()
  const o = await unlockOptions(kv, req(), 'u1')
  const answer = phone.sign(o!.challenge)
  expect(await checkUnlock(kv, req(), 'u1', answer as never)).toBe(true)
  // the challenge was burned: replaying the same signed answer fails
  expect(await checkUnlock(kv, req(), 'u1', answer as never)).toBe(false)
  // and a new challenge works again
  expect(await unlock('u1', c => phone.sign(c))).toBe(true)
})

test('a key from the wrong site, or without the phone lock, or from another account, never unlocks', async () => {
  const phone = await enrolled()
  expect(await unlock('u1', c => phone.sign(c, { origin: 'https://evil.example' }))).toBe(false)
  // present but not verified by the phone's lock (flag 0x01 = presence only)
  expect(await unlock('u1', c => phone.sign(c, { flags: 0x01 }))).toBe(false)
  // someone else's phone (a different key that pretends to be this credential)
  const thief = new Phone(); thief.credId = phone.credId
  expect(await unlock('u1', c => thief.sign(c))).toBe(false)
  // a signature for an old challenge
  const o = await unlockOptions(kv, req(), 'u1')
  expect(await checkUnlock(kv, req(), 'u1', phone.sign('not-the-challenge') as never)).toBe(false)
  void o
  // another account cannot use this account's key
  await enrolled('u2').catch(() => undefined)
  const other = new Phone()
  const o2 = await registerOptions(kv, req(), { uid: 'u2', email: '' })
  await registerKey(kv, req(), 'u2', other.register(o2!.challenge) as never)
  expect(await unlock('u2', c => phone.sign(c))).toBe(false)
  // the real owner still unlocks after all of that
  expect(await unlock('u1', c => phone.sign(c))).toBe(true)
})

test('a key cannot be enrolled from another site or without the phone lock, and nobody without a key gets an unlock challenge', async () => {
  expect(await unlockOptions(kv, req(), 'nobody')).toBeNull()
  const a = new Phone(); const o = await registerOptions(kv, req(), { uid: 'u1', email: '' })
  expect(await registerKey(kv, req(), 'u1', a.register(o!.challenge, { origin: 'https://evil.example' }) as never)).toBeNull()
  const o2 = await registerOptions(kv, req(), { uid: 'u1', email: '' })
  expect(await registerKey(kv, req(), 'u1', a.register(o2!.challenge, { flags: 0x41 }) as never)).toBeNull()
  expect([...sets.values()].flatMap(s => [...s])).toHaveLength(0)
})

test('a removed key no longer unlocks, and only its owner can remove it', async () => {
  const phone = await enrolled()
  expect(await removeKey(kv, 'u2', b64(phone.credId))).toBe(false)
  expect(await unlock('u1', c => phone.sign(c))).toBe(true)
  expect(await removeKey(kv, 'u1', b64(phone.credId))).toBe(true)
  expect(await unlockOptions(kv, req(), 'u1')).toBeNull()
})
