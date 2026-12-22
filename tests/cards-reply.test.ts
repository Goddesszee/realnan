import { expect, test } from 'bun:test'
import { cardsFromHistory, findCardId, readCardSecrets, readCards, readHolderName } from '../api/_proxim-balance'

test('a card is found under any of the usual list names and id spellings', () => {
  expect(readCards({ cards: [{ cardId: 'c1', last4: '4242', status: 'ACTIVE', availableUsd: 3 }] })).toEqual([{ cardId: 'c1', last4: '4242', status: 'active', availableUsd: 3 }])
  expect(readCards({ success: true, data: { virtualCards: [{ id: 'c2', last_four: '1111', balanceUsd: '4.66', type: 'Virtual' }] } })[0]).toMatchObject({ cardId: 'c2', last4: '1111', availableUsd: 4.66, cardType: 'virtual' })
  expect(readCards([{ card_id: 'c3', card_name: 'Ads', cardholder_name: 'Zara Fatolu' }])[0]).toMatchObject({ cardId: 'c3', cardName: 'Ads', cardholderName: 'Zara Fatolu' })
})

test('rows with no id and unreadable replies give no cards', () => {
  expect(readCards({ cards: [{ last4: '1' }, 'x', null] })).toEqual([])
  expect(readCards(null)).toEqual([])
  expect(readCards({ cards: 'none' })).toEqual([])
})

test('card number, CVV and expiry are read from a card object or the reply itself', () => {
  expect(readCardSecrets({ card: { number: '4242 4242 4242 4242', cvv: '123', expirationMonth: '3', expirationYear: '2030' } })).toMatchObject({ number: '4242424242424242', cvv: '123', expirationMonth: '03', expirationYear: '2030' })
  expect(readCardSecrets({ pan: '5555444433332222', cvc: '987', expiry: '11/29', billingAddress: { street: '1 Main St', zip: '10001', country: 'US' } })).toMatchObject({ number: '5555444433332222', cvv: '987', expirationMonth: '11', expirationYear: '29', billing: { line1: '1 Main St', postalCode: '10001', country: 'US' } })
})

test('cardsFromHistory finds each card once from history rows that carry a card id', () => {
  const rows = { transactions: [{ id: 't1', type: 'card_topup', cardId: 'c_9', last4: '4242' }, { id: 't2', type: 'card_issue', card: { cardId: 'c_9' } }, { id: 't3', type: 'deposit' }, { id: 't4', metadata: { cardId: 'c_7' } }] }
  expect(cardsFromHistory(rows)).toEqual([{ cardId: 'c_9', status: 'active', last4: '4242' }, { cardId: 'c_7', status: 'active' }])
})

test('cardsFromHistory returns nothing for a reply it does not know', () => {
  expect(cardsFromHistory(null)).toEqual([])
  expect(cardsFromHistory({ ok: true })).toEqual([])
})

test('readHolderName takes the registered name from an identity-check reply', () => {
  expect(readHolderName({ kyc: { firstName: 'Zara', lastName: "O'Neil-Fatolu" } })).toBe("ZARA O'NEIL-FATOLU")
  expect(readHolderName({ legalName: 'Nan Imperial Limited' })).toBe('NAN IMPERIAL LIMITED')
  expect(readHolderName(null)).toBe('')
})

test('findCardId finds the new card id wherever the issue reply puts it', () => {
  expect(findCardId({ success: true, cardId: 'card_1' })).toBe('card_1')
  expect(findCardId({ card: { cardId: 'card_2', last4: '1111' } })).toBe('card_2')
  expect(findCardId({ data: { card: { id: 'card_3' } } })).toBe('card_3')
  expect(findCardId({ id: 'card_4' })).toBe('card_4')
  expect(findCardId({ success: true })).toBe('')
})
