import { describe, expect, test } from 'bun:test'
import { bankLogo, fromBackupList, fromMainList } from '../src/lib/bank-logos'

const main = {
  banks: [
    { name: 'GTBank Plc', aliases: ['GTB', 'Guaranty Trust Bank'], bankCode: '000013', scCode: '058', logos: { png: 'https://cdn.example/gtb.png' } },
    { name: 'Kuda', aliases: ['Kuda MFB'], bankCode: '090267', scCode: '50211', logos: { png: 'https://cdn.example/kuda.png' } },
    { name: '3Line Card Management Limited', bankCode: '040', scCode: null, logos: { png: 'https://cdn.example/logos/_default.png' } },
    { name: 'No Picture', bankCode: '1', logos: {} },
  ],
}

describe('bank logos', () => {
  const list = fromMainList(main)
  test('a bank with only the shared placeholder or no picture is left out, so it gets the coloured initial', () => {
    expect(list.map(e => e.name)).toEqual(['GTBank Plc', 'Kuda'])
  })
  test('found by either of its codes, with or without leading zeros', () => {
    expect(bankLogo(list, { code: '058' })).toBe('https://cdn.example/gtb.png')
    expect(bankLogo(list, { code: '000013' })).toBe('https://cdn.example/gtb.png')
    expect(bankLogo(list, { code: '58' })).toBe('https://cdn.example/gtb.png')
    expect(bankLogo(list, { code: '50211' })).toBe('https://cdn.example/kuda.png')
  })
  test('found by a name it goes by when the code is not known', () => {
    expect(bankLogo(list, { name: 'Guaranty Trust Bank' })).toBe('https://cdn.example/gtb.png')
    expect(bankLogo(list, { name: 'Kuda MFB' })).toBe('https://cdn.example/kuda.png')
  })
  test('an unknown bank, or an empty list, has no logo', () => {
    expect(bankLogo(list, { name: 'Some Other Bank', code: '999' })).toBeUndefined()
    expect(bankLogo([], { code: '058' })).toBeUndefined()
  })
  test('the backup list is read too, and a bad answer gives an empty list', () => {
    expect(fromBackupList([{ name: 'Access Bank', code: '044', logo: 'https://b.example/access.png' }, { name: 'No logo', code: '1' }]).length).toBe(1)
    expect(fromBackupList({ message: 'Bad gateway' })).toEqual([])
    expect(fromMainList('<html>502</html>')).toEqual([])
  })
})
