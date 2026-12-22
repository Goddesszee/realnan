/** Error text shown to people: never names the payment partner. */
export const cleanMessage = (m: string): string => m.replace(/proxim(['’]s)?/gi, 'our payment service')
