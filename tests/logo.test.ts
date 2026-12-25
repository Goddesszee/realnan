import { describe, expect, test } from 'bun:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { cleanLogo, LOGO_MAX_CHARS, ownerLogo } from '../api/_logo'
import { PayAmount, PayChip, PayDocument, PayFooter, PayIssuer, PayTopBar, TearLine } from '../src/components/pay/PayParts'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

describe('business logo', () => {
  test('only a small PNG, JPEG or WebP picture saved as data is accepted', () => {
    expect(cleanLogo(PNG)).toBe(PNG)
    expect(cleanLogo('data:image/webp;base64,AAAA')).toBe('data:image/webp;base64,AAAA')
    expect(cleanLogo('https://evil.example/pixel.png')).toBe('')
    expect(cleanLogo('javascript:alert(1)')).toBe('')
    expect(cleanLogo('data:image/svg+xml;base64,PHN2Zz4=')).toBe('')
    expect(cleanLogo('data:image/png;base64,AAAA"onerror="x')).toBe('')
    expect(cleanLogo(42)).toBe('')
  })
  test('a logo over the size limit is refused', () => {
    expect(cleanLogo(`data:image/png;base64,${'A'.repeat(LOGO_MAX_CHARS)}`)).toBe('')
  })
  test('the logo on a pay link is the owner saved one, found by email first then by wallet', async () => {
    const store: Record<string, unknown> = {
      'profile:a@x.com': JSON.stringify({ displayName: 'A' }),
      'profile:0xabc': JSON.stringify({ logoUrl: PNG }),
    }
    const kv = { get: async <T,>(k: string) => (store[k] ?? null) as T | null }
    expect(await ownerLogo(kv, 'A@X.com', '0xABC')).toBe(PNG)
    expect(await ownerLogo(kv, 'a@x.com', '')).toBe('')
    store['profile:a@x.com'] = JSON.stringify({ logoUrl: 'https://evil.example/x.png' })
    expect(await ownerLogo(kv, 'a@x.com', '')).toBe('')
  })
})

describe('pay page look', () => {
  test('the document shows the issuer logo, the amount, the tear line and the tagline, with no blue header block', () => {
    const html = renderToStaticMarkup(createElement('div', null,
      createElement(PayTopBar),
      createElement(PayDocument, null,
        createElement(PayIssuer, { label: 'Invoice from', name: 'Arike Nigeria Limited', logoUrl: PNG }),
        createElement(PayAmount, { amount: '2,474.50', currency: 'USDC', chip: createElement(PayChip, null, 'Due Feb 23, 2027') }),
        createElement(TearLine)),
      createElement(PayFooter)))
    expect(html).toContain('Arike Nigeria Limited')
    expect(html).toContain(PNG)
    expect(html).toContain('2,474.50')
    expect(html).toContain('Borderless payment')
    expect(html).toContain('dashed')
    expect(html).not.toContain('background:#1259F5')
  })
  test('a logo that is not a saved small picture is never put on the page', () => {
    const html = renderToStaticMarkup(createElement(PayIssuer, { label: 'x', name: 'Zed', logoUrl: 'https://evil.example/t.png' }))
    expect(html).not.toContain('evil.example')
    expect(html).toContain('>Z<')
  })
})
