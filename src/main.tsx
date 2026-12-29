/*
 *  ███████╗████████╗██╗   ██╗██████╗ ██╗ ██████╗
 *  ██╔════╝╚══██╔══╝██║   ██║██╔══██╗██║██╔═══██╗
 *  ███████╗   ██║   ██║   ██║██║  ██║██║██║   ██║
 *  ╚════██║   ██║   ██║   ██║██║  ██║██║██║   ██║
 *  ███████║   ██║   ╚██████╔╝██████╔╝██║╚██████╔╝
 *  ╚══════╝   ╚═╝    ╚═════╝ ╚═════╝ ╚═╝ ╚═════╝
 *
 *  Built with Arc Studio
 *  https://studio.arc.io
 */

import './tracing'
import './console-capture'
import './lib/circle-theme'

// A tab left open across a deploy asks for files that no longer exist. Reload once to pick up the new version (never in a loop).
window.addEventListener('vite:preloadError', () => {
  try { if (sessionStorage.getItem('preload-reloaded') === '1') return; sessionStorage.setItem('preload-reloaded', '1') } catch { /* reload anyway */ }
  window.location.reload()
})

// Apply persisted theme before first render — no flash
;(function () {
  try {
    const s = localStorage.getItem('paywell-state-v2')
    const parsed = s ? (JSON.parse(s) as { state?: { theme?: string } }) : null
    const t = parsed?.state?.theme ?? null
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light')
  } catch { document.documentElement.setAttribute('data-theme', 'light') }
})()

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConnectKitProvider } from 'connectkit'
import { Toaster } from 'sonner'
import { config } from './config'
import App from './App'
import { AppLock } from './components/AppLock'
import { QuickSigninOffer } from './components/QuickSigninOffer'
import { SessionReminder } from './components/SessionReminder'
import { AddEmailPrompt } from './components/AddEmailPrompt'
import { initTranslator } from './lib/i18n'
import './index.css'

// Apply persisted theme before first render to avoid flash
try {
  const raw = localStorage.getItem('paywell-state-v2')
  if (raw) {
    const parsed = JSON.parse(raw) as { state?: { theme?: string } }
    const t = parsed?.state?.theme
    if (t === 'light' || t === 'dark') {
      
    }
  }
} catch { /* ignore */ }

const queryClient = new QueryClient()



// Register service worker for PWA offline support
if ('serviceWorker' in navigator) {
  // When a newer version of the app takes over from an older one, reload once so nobody keeps looking at the old screens.
  const hadController = !!navigator.serviceWorker.controller
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return
    reloaded = true
    window.location.reload()
  })
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then(reg => { void reg.update() })
      .catch(() => {/* ignore in dev */})
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <ConnectKitProvider>
          <App />
          <AppLock />
          <SessionReminder />
          <QuickSigninOffer />
          <AddEmailPrompt />
          <Toaster position="top-center" />
        </ConnectKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
)

// Language support: does nothing while English is selected
try { initTranslator() } catch { /* never block the app */ }
