/**
 * The landing page is for people who are signed out. Someone who still has an account saved on this phone (they did not log out) never sees its
 * "Open Nαn" button: the app locks and opens where they were, behind the Welcome back screen (PIN, phone lock or passkey, or sign in when none is set).
 * Logging out clears the account, so the landing page then shows Sign up and Log in again.
 */
const NO_RESTORE = new Set(['landing', 'login', 'onboarding', 'name', 'admin'])

/** True when an account is still saved on this phone, so the landing page is skipped. */
export const hasSavedAccount = (auth: { uid?: string } | null | undefined): boolean => !!auth?.uid

/** Where to open after the landing page was skipped: the page the person was on, or Home. */
export function viewAfterLanding(last: string | null | undefined): string {
  const v = (last ?? '').trim()
  return v && !NO_RESTORE.has(v) ? v : 'home'
}
