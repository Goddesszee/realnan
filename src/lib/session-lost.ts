/** A payment found that the person's wallet session has ended. Screens tell the page, which shows one friendly reminder with a Sign in again button. */
export const SESSION_LOST_EVENT = 'nan:session-lost'

/** True for the messages that ask the person to sign in again. */
export const isSignInAgainMessage = (m: string | null | undefined): boolean => !!m && m.startsWith('Please sign in again to continue')

export function announceSessionLost(): void {
  try { window.dispatchEvent(new Event(SESSION_LOST_EVENT)) } catch { /* nothing is listening */ }
}
