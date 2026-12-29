import { describe, expect, test } from 'bun:test'
import { circleDeviceChanged } from '../src/lib/circle-execute'

describe('circleDeviceChanged', () => {
  test('the same device is fine, a different one is a change', () => {
    expect(circleDeviceChanged('018d-aaaa', '018d-aaaa')).toBe(false)
    expect(circleDeviceChanged('018d-aaaa', ' 018d-aaaa ')).toBe(false)
    expect(circleDeviceChanged('018d-aaaa', '018d-bbbb')).toBe(true)
  })
  test('an unknown device on either side is never a change, so the real call decides', () => {
    expect(circleDeviceChanged(undefined, '018d-bbbb')).toBe(false)
    expect(circleDeviceChanged('018d-aaaa', undefined)).toBe(false)
    expect(circleDeviceChanged('', '')).toBe(false)
  })
})
