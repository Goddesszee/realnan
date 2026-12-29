/** Why the last attempt to get a live wallet session failed, as a short code. Shown after the sign-in-again message so a screenshot says what went wrong. */
let lastWhy = ''
export const noteSessionFailure = (why: string): void => { lastWhy = why }
export const sessionWhy = (): string => lastWhy
