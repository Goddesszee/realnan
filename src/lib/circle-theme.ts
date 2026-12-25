/**
 * Nαn look for Circle's hosted screens (the email code page and the PIN pages).
 * Circle draws those screens itself, so the app can only set their colours, font, icon and wording.
 * W3SSdk is one shared instance, and every screen opens through `performLogin`, `verifyOtp` or `execute`,
 * so the look is applied right before each of them: no screen is missed, and no other code has to change.
 */
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'

const BLUE = '#1259F5'
const BLUE_HOVER = '#0E47CC'
const TEXT = '#1A1A2E'
const TEXT2 = '#5B6475'
const LINE = '#E6EAF1'

/** A blue disc with a white envelope, for the email code page. */
const EMAIL_ICON = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="48" fill="${BLUE}"/><rect x="26" y="32" width="44" height="32" rx="6" fill="#fff"/><path d="M29 38l19 14 19-14" fill="none" stroke="${BLUE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
)

export function applyNanTheme(sdk: W3SSdk): void {
  try {
    sdk.setThemeColor({
      bg: '#FFFFFF', divider: LINE, success: '#10B981', error: '#EF4444',
      textMain: TEXT, textAuxiliary: TEXT2, textSummary: TEXT, textSummaryHighlight: BLUE, textPlaceholder: '#8A92A3',
      textDetailToggle: BLUE, textInteractive: BLUE, interactiveBg: 'rgba(18,89,245,0.08)',
      pinDotBase: '#FFFFFF', pinDotBaseBorder: '#9AA3B5', pinDotActivated: BLUE, enteredPinText: TEXT,
      inputText: TEXT, inputBorderFocused: BLUE, inputBorderFocusedError: '#EF4444', inputBg: '#FFFFFF', inputBgDisabled: '#F3F5FA',
      dropdownBg: '#FFFFFF', dropdownBorderIsOpen: BLUE, dropdownBorderError: '#EF4444',
      mainBtnText: '#FFFFFF', mainBtnTextOnHover: '#FFFFFF', mainBtnTextDisabled: '#FFFFFF',
      mainBtnBg: BLUE, mainBtnBgOnHover: BLUE_HOVER, mainBtnBgDisabled: '#9DB8F2',
      secondBtnText: BLUE, secondBtnTextOnHover: BLUE, secondBtnTextDisabled: '#9DB8F2',
      secondBtnBorder: BLUE, secondBtnBorderOnHover: BLUE, secondBtnBgOnHover: 'rgba(18,89,245,0.06)', secondBtnBorderDisabled: '#C9D3E3',
      plainBtnText: BLUE, plainBtnTextOnHover: BLUE_HOVER, plainBtnTextDisabled: '#9DB8F2', plainBtnBg: 'transparent', plainBtnBgOnHover: 'rgba(18,89,245,0.06)',
      titleGradients: [BLUE, BLUE],
    })
    sdk.setLocalizations({
      emailOtp: {
        title: 'Enter your code',
        subtitle: 'We sent a 6-digit code to your email.',
        resendHint: "Didn't get it?",
        resend: 'Send again',
      },
    })
    sdk.setResources({
      emailIcon: EMAIL_ICON,
      fontFamily: { name: 'DM Sans', url: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap' },
    })
  } catch { /* an older SDK without these settings keeps Circle's own look */ }
}

type Method = (this: W3SSdk, ...args: unknown[]) => unknown
const proto = W3SSdk.prototype as unknown as Record<string, Method>
for (const name of ['performLogin', 'verifyOtp', 'execute'] as const) {
  const original = proto[name]
  if (typeof original !== 'function') continue
  proto[name] = function (this: W3SSdk, ...args: unknown[]) {
    applyNanTheme(this)
    return original.apply(this, args)
  }
}
