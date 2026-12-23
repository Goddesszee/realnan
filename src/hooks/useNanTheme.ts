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
 * Premium, professional, clean. Deep electric blue (#0B4FE0) as the sole
 * accent. Deep navy backgrounds. Restrained use of color — only for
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
// Deep navy + electric blue. Restrained — no purple, no neon.
const DARK: NanTheme = {
  bg:      '#090B10',
  surf:    '#171B24',
  surf2:   '#202632',
  surf3:   '#2A3140',
  bdr:     '#292D38',
  bdr2:    '#363C4A',
  text:    '#F5F7FA',
  t2:      '#A6AEBB',
  t3:      '#6B7384',
  blue:    '#0B4FE0',
  blueDim: 'rgba(11,79,224,0.12)',
  blueBd:  'rgba(11,79,224,0.32)',
  green:   '#22C55E',
  red:     '#EF4444',
  gold:    '#F59E0B',
  isDark:  true,
}

// ── LIGHT palette ─────────────────────────────────────────────────────────────
// Clean white + electric blue. High contrast, minimal shadows.
const LIGHT: NanTheme = {
  bg:      '#FFFFFF',
  surf:    '#F5F6F8',
  surf2:   '#ECEFF4',
  surf3:   '#E1E6EE',
  bdr:     '#E6E9F0',
  bdr2:    '#D5DAE4',
  text:    '#090B10',
  t2:      '#5B6472',
  t3:      '#929BAA',
  blue:    '#0B4FE0',
  blueDim: 'rgba(11,79,224,0.08)',
  blueBd:  'rgba(11,79,224,0.24)',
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
