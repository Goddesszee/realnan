/** Which side of the sign-in screen the person asked for on the landing page: "Sign up" or "Log in". Read once when the sign-in screen opens. */
export type LoginIntent = 'login' | 'signup'

let asked: LoginIntent | null = null

export const askForLoginIntent = (intent: LoginIntent) => { asked = intent }

/** The side asked for on the landing page, if any. It is used once, then forgotten. */
export function takeLoginIntent(): LoginIntent | null {
  const v = asked
  asked = null
  return v
}
