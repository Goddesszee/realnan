import { describe, expect, test } from 'bun:test'
import { buildAdminUsers, combine, countUsers, normStatus, type Contact, type KycLike, type RegistryUser } from '../api/_contacts'

const W1 = '0x' + '1'.repeat(40), W2 = '0x' + '2'.repeat(40), W3 = '0x' + '3'.repeat(40), C3 = '0x' + '4'.repeat(40)
const user = (o: Partial<RegistryUser> & { key: string }): RegistryUser => ({
  email: '', loginType: 'wallet', mainWallet: '', circleWallet: '', agentWallet: '', firstSeen: '2026-12-01T00:00:00Z', lastSeen: '2026-12-02T00:00:00Z', sessions: 1, txCount: 0, volume: 0, ...o,
})
const contact = (o: Partial<Contact> & { address: string }): Contact => ({ updatedAt: 1, ...o })

describe('status words', () => {
  test('the words Proxim and NAN use map to four states', () => {
    expect(normStatus('approved')).toBe('verified')
    expect(normStatus('ACTIVE')).toBe('verified')
    expect(normStatus('in_review')).toBe('pending')
    expect(normStatus('submitted')).toBe('pending')
    expect(normStatus('rejected')).toBe('rejected')
    expect(normStatus('declined')).toBe('rejected')
    expect(normStatus('none')).toBe('none')
    expect(normStatus(undefined)).toBe('none')
  })
  test('verified beats waiting, waiting beats rejected', () => {
    expect(combine(['rejected', 'pending'])).toBe('pending')
    expect(combine(['pending', 'verified', 'none'])).toBe('verified')
    expect(combine([])).toBe('none')
  })
})

describe('admin users list', () => {
  test('a wallet record and an email record for the same person are counted once, with their activity added up', () => {
    const list = buildAdminUsers([
      user({ key: W1, mainWallet: W1, txCount: 2, volume: 10 }),
      user({ key: 'a@x.com', email: 'a@x.com', loginType: 'email', mainWallet: W1, txCount: 3, volume: 5 }),
    ], [], [])
    expect(list).toHaveLength(1)
    expect(list[0].email).toBe('a@x.com')
    expect(list[0].txCount).toBe(5)
    expect(list[0].volume).toBe(15)
  })
  test('phone, name and status come from the identity form and the naira check, found through any of the wallets', () => {
    const kyc: KycLike[] = [{ address: C3, status: 'pending', fullName: 'Zara Danjuma', phone: '+2348030000000' }]
    const list = buildAdminUsers([user({ key: W3, mainWallet: W3, circleWallet: C3 })], [contact({ address: W3, email: 'z@x.com', status: 'verified', phone: '+15550001' })], kyc)
    expect(list[0].verification).toBe('verified')
    expect(list[0].phone).toBe('+15550001')
    expect(list[0].fullName).toBe('Zara Danjuma')
    // The account has no email, so the one from the identity form is used and labelled as such.
    expect(list[0].email).toBe('z@x.com')
    expect(list[0].emailFrom).toBe('identity form')
  })
  test('counts: verified, waiting, not verified yet, with and without email', () => {
    const list = buildAdminUsers([
      user({ key: 'a@x.com', email: 'a@x.com', mainWallet: W1 }),
      user({ key: 'b@x.com', email: 'b@x.com', mainWallet: W2 }),
      user({ key: W3, mainWallet: W3 }),
    ], [contact({ address: W1, status: 'verified', phone: '+1555' }), contact({ address: W2, status: 'pending' })], [])
    expect(countUsers(list)).toEqual({ total: 3, verified: 1, waiting: 1, rejected: 0, notVerified: 2, withEmail: 2, withoutEmail: 1, withPhone: 1 })
  })
})
