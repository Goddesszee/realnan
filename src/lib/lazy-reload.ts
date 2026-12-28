import { lazy, type ComponentType } from 'react'

/** True for the errors a stale tab gets after a new deploy: the old file name no longer exists on the server. */
export const isChunkLoadError = (err: unknown): boolean => /failed to fetch|loading chunk|load module|dynamically imported|unexpected token|importing a module script failed/i.test(err instanceof Error ? err.message : String(err))

// If a lazy chunk fails (stale tab after a deploy: the old hash is gone from the server),
// reload ONCE per chunk to pick up the new bundle. Each chunk gets its own key so one reload doesn't use up another's budget.
export function lazyWithReload<T extends ComponentType<Record<string, unknown>>>(chunkName: string, factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    const KEY = `chunk-reload-${chunkName}`
    try {
      const mod = await factory()
      try { sessionStorage.removeItem(KEY) } catch { /* ignore */ }
      return mod
    } catch (err) {
      // Only reload for fetch/network errors (stale CDN hash) — not for JS runtime errors.
      const staleChunk = isChunkLoadError(err)
      let alreadyReloaded = false
      try { alreadyReloaded = sessionStorage.getItem(KEY) === '1'; sessionStorage.setItem(KEY, '1') } catch { /* ignore */ }
      if (staleChunk && !alreadyReloaded) {
        window.location.reload()
        return new Promise<{ default: T }>(() => { /* page is reloading */ })
      }
      throw err // not a chunk error, or already reloaded — let ErrorBoundary handle it
    }
  })
}
