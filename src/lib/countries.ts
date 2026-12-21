/** Countries people verify from, with the calling code that goes in front of their phone number. */
export const COUNTRY_DIAL: ReadonlyArray<readonly [string, string]> = [
  ['NG', '234'], ['US', '1'], ['GB', '44'], ['CA', '1'], ['AE', '971'], ['GH', '233'], ['KE', '254'], ['ZA', '27'], ['EG', '20'], ['TZ', '255'],
  ['UG', '256'], ['RW', '250'], ['SN', '221'], ['CI', '225'], ['CM', '237'], ['ET', '251'], ['MA', '212'], ['ZM', '260'], ['ZW', '263'], ['BW', '267'],
  ['FR', '33'], ['DE', '49'], ['ES', '34'], ['IT', '39'], ['NL', '31'], ['IE', '353'], ['PT', '351'], ['BE', '32'], ['CH', '41'], ['AT', '43'],
  ['SE', '46'], ['NO', '47'], ['DK', '45'], ['FI', '358'], ['PL', '48'], ['CZ', '420'], ['GR', '30'], ['TR', '90'], ['UA', '380'], ['RO', '40'],
  ['IN', '91'], ['PK', '92'], ['BD', '880'], ['LK', '94'], ['NP', '977'], ['CN', '86'], ['HK', '852'], ['SG', '65'], ['MY', '60'], ['ID', '62'],
  ['PH', '63'], ['TH', '66'], ['VN', '84'], ['JP', '81'], ['KR', '82'], ['AU', '61'], ['NZ', '64'], ['SA', '966'], ['QA', '974'], ['KW', '965'],
  ['BH', '973'], ['OM', '968'], ['JO', '962'], ['IL', '972'], ['MX', '52'], ['BR', '55'], ['AR', '54'], ['CO', '57'], ['CL', '56'], ['PE', '51'],
  ['JM', '1'], ['TT', '1'], ['BS', '1'], ['DO', '1'],
]

const DIAL = new Map(COUNTRY_DIAL)
export const dialCode = (code: string): string => DIAL.get(code) ?? ''

/** The flag emoji for a two-letter country code. */
export const flagOf = (code: string): string =>
  code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map(c => 0x1f1e6 + c.charCodeAt(0) - 65)) : ''

let names: Intl.DisplayNames | null | undefined
export function countryName(code: string): string {
  if (names === undefined) { try { names = new Intl.DisplayNames(['en'], { type: 'region' }) } catch { names = null } }
  return names?.of(code) ?? code
}

/** The full number to send: the calling code plus what the person typed, with a leading 0 dropped. */
export function fullPhone(code: string, typed: string): string {
  const t = typed.trim()
  if (t.startsWith('+')) return `+${t.replace(/\D/g, '')}`
  const digits = t.replace(/\D/g, '').replace(/^0+/, '')
  return digits ? `+${dialCode(code)}${digits}` : ''
}
