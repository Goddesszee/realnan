import { describe, expect, test } from 'bun:test'
import { accountTypeFor, toRoleRecords, type RoleRecord } from '../api/_admin-roles'

const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), C = '0x' + 'c'.repeat(40)

describe('admin account types', () => {
  const recs = toRoleRecords(
    [`proxim:cust:live:${A}`, `proxim:cust:live:${B}`, `proxim:cust:live:${B}:business`, `proxim:cust:live:${C}:business`],
    [JSON.stringify({ owner: true }), JSON.stringify({ userId: 5 }), JSON.stringify({ businessName: 'Acme Ltd' }), { businessName: 'Solo Co' }],
  )
  const map = new Map<string, RoleRecord>(recs.map(r => [r.address, r]))

  test('records are folded into one row per wallet', () => { expect(recs.length).toBe(3) })
  test('the owner-linked wallet is an owner', () => { expect(accountTypeFor([A], map).accountType).toBe('owner') })
  test('a person with a business workspace is a business, with its name', () => {
    expect(accountTypeFor([B], map)).toEqual({ accountType: 'business', businessName: 'Acme Ltd' })
    expect(accountTypeFor([C], map).accountType).toBe('business')
  })
  test('anyone else is personal, and owner beats business across wallets', () => {
    expect(accountTypeFor(['0x' + 'd'.repeat(40)], map).accountType).toBe('personal')
    expect(accountTypeFor([], map).accountType).toBe('personal')
    expect(accountTypeFor([B, A], map).accountType).toBe('owner')
  })
  test('keys that are not partner customer records are ignored', () => {
    expect(toRoleRecords(['proxim:cust:rl:5', 'proxim:cust:live:notanaddress'], [{}, {}])).toEqual([])
  })
})
