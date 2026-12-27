import { expect, test } from 'bun:test'
import { recipientOk, recipientProblem } from '../src/lib/bridge-recipient'

const OWN = '0x1111111111111111111111111111111111111111'
const OTHER = '0x2222222222222222222222222222222222222222'

test('an empty box is not an error yet, but it is not ready either', () => {
  expect(recipientProblem('', OWN, 'Base')).toBe('')
  expect(recipientOk('', OWN, 'Base')).toBe(false)
})

test('only a full 42-character address is accepted', () => {
  expect(recipientProblem('0x1234', OWN, 'Base')).toContain('not a full wallet address')
  expect(recipientProblem('hello', OWN, 'Base')).toContain('not a full wallet address')
  expect(recipientProblem(`${OTHER}00`, OWN, 'Base')).toContain('not a full wallet address')
  expect(recipientOk(OTHER, OWN, 'Base')).toBe(true)
})

test('the zero address and the passkey wallet\'s own address are refused', () => {
  expect(recipientProblem('0x0000000000000000000000000000000000000000', OWN, 'Base')).toContain('burn')
  expect(recipientProblem(OWN.toUpperCase().replace('0X', '0x'), OWN, 'Base')).toContain('cannot sign')
  expect(recipientOk(OWN, OWN, 'Base')).toBe(false)
})
