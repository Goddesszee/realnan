import { describe, expect, test } from 'bun:test'
import { codeEmail, firstNameFor } from '../api/_emails'
import { CONTACT_EMAIL } from '../src/lib/contact'

describe('code email', () => {
  test('greets by name, shows the code and the support address', () => {
    const m = codeEmail({ email: 'x@y.com', code: '123456', name: 'zara okafor' })
    expect(m.subject).toBe('123456 is your Nαn code')
    expect(m.html).toContain('Hi zara okafor'.replace(' okafor', ''))
    expect(m.html).toContain('123456')
    expect(m.html).toContain(CONTACT_EMAIL)
    expect(m.text).toContain(CONTACT_EMAIL)
    expect(m.html).toContain('https://nanarc.xyz/email-banner.png')
  })
  test('uses the start of the email only when it is plainly a name', () => {
    expect(firstNameFor(undefined, 'zara@example.com')).toBe('Zara')
    expect(firstNameFor(undefined, 'john.doe92@example.com')).toBe('')
    expect(codeEmail({ email: 'a1b2@example.com', code: '111111' }).html).toContain('Hi there,')
  })
  test('a name from a stranger cannot inject markup', () => {
    expect(codeEmail({ email: 'a@b.co', code: '1', name: '<script>x</script>' }).html).not.toContain('<script>')
  })
})
