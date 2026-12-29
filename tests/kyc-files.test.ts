import { expect, test } from 'bun:test'
import { docTooLarge, docType } from '../src/lib/kyc-files'

const file = (name: string, type: string, bytes: number) => ({ name, type, size: bytes }) as unknown as File

test('a phone photo of any ordinary size is accepted (it is shrunk before sending), but a big PDF or Word file is not', () => {
  expect(docTooLarge(file('id.jpg', 'image/jpeg', 9 * 1024 * 1024))).toBe(false)
  expect(docTooLarge(file('IMG_1.PNG', '', 12 * 1024 * 1024))).toBe(false)
  expect(docTooLarge(file('bill.pdf', 'application/pdf', 2 * 1024 * 1024))).toBe(false)
  expect(docTooLarge(file('bill.pdf', 'application/pdf', 4 * 1024 * 1024))).toBe(true)
  expect(docTooLarge(file('statement.docx', '', 4 * 1024 * 1024))).toBe(true)
  expect(docTooLarge(file('huge.jpg', 'image/jpeg', 50 * 1024 * 1024))).toBe(true)
})

test('the type comes from the extension when the phone leaves it empty', () => {
  expect(docType(file('photo.JPG', '', 1))).toBe('image/jpeg')
  expect(docType(file('scan.pdf', 'application/octet-stream', 1))).toBe('application/pdf')
})
