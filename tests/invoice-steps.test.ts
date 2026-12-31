import { expect, test } from 'bun:test'
import { stepErrors, type FlowForm } from '../src/components/pages/InvoiceStepFlow'

const base: FlowForm = {
  businessName: 'Zichi Ltd', businessEmail: '', customerName: 'Ana', customerEmail: '', issueDate: '2026-12-31', dueDate: '2027-01-30', currency: 'USDC',
  notes: '', paymentInstructions: '', payToAddress: '', payToNanHandle: '',
  items: [{ id: 'a', name: 'Logo design', quantity: 1, unitPrice: 50 }],
}

test('step 1 needs the client and the business name', () => {
  expect(stepErrors(1, base, 50)).toEqual({})
  expect(stepErrors(1, { ...base, customerName: '  ' }, 50).customerName).toBeTruthy()
  expect(stepErrors(1, { ...base, businessName: '' }, 50).businessName).toBeTruthy()
})

test('step 2 needs what it is for, a price above 0, a due date and a total above 0', () => {
  expect(stepErrors(2, base, 50)).toEqual({})
  expect(stepErrors(2, { ...base, items: [{ id: 'a', name: '', quantity: 1, unitPrice: 0 }] }, 0).item).toBeTruthy()
  expect(stepErrors(2, { ...base, items: [{ id: 'a', name: 'Logo', quantity: 1, unitPrice: 0 }] }, 0).price).toBeTruthy()
  expect(stepErrors(2, { ...base, items: [{ id: 'a', name: '', quantity: 1, unitPrice: 20 }] }, 20).item).toBeTruthy()
  expect(stepErrors(2, { ...base, dueDate: '' }, 50).dueDate).toBeTruthy()
  // a full discount makes the total 0
  expect(stepErrors(2, base, 0).total).toBeTruthy()
})
