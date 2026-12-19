/**
 * useNanTheme — returns a reactive color palette that flips between
 * dark and light mode by reading the CSS custom properties set on
 * <html data-theme="dark|light">.
 *
 * Every component that previously hard-coded hex strings should import
 * this hook and destructure what it needs. When the user toggles the
 * theme in Settings the store calls setTheme(), which updates
 * data-theme on <html>, which triggers a re-render here, which
 * propagates the new values down.
 *
 * NAN Brand Direction
 * -------------------
 * Premium, professional, clean. Electric blue (#1677FF) as the sole
 * accent. White in light mode, black in dark mode. Restrained use of color — only for
 * meaningful signals (actions, status, highlights).
 */
import { useSyncExternalStore } from 'react'

export interface NanTheme {
  bg:      string   // page background
  surf:    string   // card / panel surface
  surf2:   string   // elevated surface (inputs, secondary cards)
  surf3:   string   // highest elevation (tooltips, menus)
  bdr:     string   // default border
  bdr2:    string   // stronger border
  text:    string   // primary text
  t2:      string   // secondary text
  t3:      string   // muted / placeholder text
  blue:    string   // brand accent — electric blue
  blueDim: string   // low-opacity blue tint for backgrounds
  blueBd:  string   // blue border / outline
  green:   string   // success
  red:     string   // error / destructive
  gold:    string   // warning / pending
  isDark:  boolean
}

// ── DARK palette ─────────────────────────────────────────────────────────────
// True black with neutral greys. Blue is only an accent.
const DARK: NanTheme = {
  bg:      '#000000',
  surf:    '#0F0F11',
  surf2:   '#18181B',
  surf3:   '#222226',
  bdr:     '#232326',
  bdr2:    '#323237',
  text:    '#F5F5F7',
  t2:      '#A1A1A8',
  t3:      '#6C6C74',
  blue:    '#1677FF',
  blueDim: 'rgba(22,119,255,0.12)',
  blueBd:  'rgba(22,119,255,0.32)',
  green:   '#22C55E',
  red:     '#EF4444',
  gold:    '#F59E0B',
  isDark:  true,
}

// ── LIGHT palette ─────────────────────────────────────────────────────────────
// Blue-tinted off-white (#EEF2F7) for the page and cards, no pure white. Blue is only an accent.
const LIGHT: NanTheme = {
  bg:      '#EEF2F7',
  surf:    '#EEF2F7',
  surf2:   '#E3E9F1',
  surf3:   '#D9E0EA',
  bdr:     '#D9E0EA',
  bdr2:    '#C8D1DE',
  text:    '#0A0A0B',
  t2:      '#55555C',
  t3:      '#8E8E96',
  blue:    '#1677FF',
  blueDim: 'rgba(22,119,255,0.08)',
  blueBd:  'rgba(22,119,255,0.24)',
  green:   '#16A34A',
  red:     '#DC2626',
  gold:    '#D97706',
  isDark:  false,
}

// subscribe to data-theme mutations on <html>
let listeners: Array<() => void> = []
if (typeof document !== 'undefined') {
  const obs = new MutationObserver(() => listeners.forEach(l => l()))
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
}

function subscribe(cb: () => void) {
  listeners.push(cb)
  return () => { listeners = listeners.filter(l => l !== cb) }
}

function getSnapshot() {
  return typeof document !== 'undefined'
    ? document.documentElement.getAttribute('data-theme') ?? 'dark'
    : 'dark'
}

export function useNanTheme(): NanTheme {
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => 'dark')
  return raw === 'light' ? LIGHT : DARK
}
