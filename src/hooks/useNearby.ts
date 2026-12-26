/** Nearby: show up to other Nαn users close by for ten minutes, and see who else is. The server keeps a square of about 200 m, never the exact position. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNanName } from './useNanName'

/** `name` is the registered Nαn name, or empty when the person has none: they are then shown as "Nαn user" with the end of their address. */
export interface NearbyPerson { address: string; name: string }
export type NearbyState = 'off' | 'locating' | 'on'

const POLL_MS = 8000

function position(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new Error('This phone cannot share its location.')); return }
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      e => reject(new Error(e.code === 1 ? 'Allow location for Nαn to use Nearby.' : 'Could not find your location. Try again.')),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 30_000 },
    )
  })
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch('/api/nearby', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})) as T & { success?: boolean; error?: string }
  if (!r.ok || j.success === false) throw new Error(j.error || 'Nearby is not available right now.')
  return j
}

export function useNearby(wallet: string) {
  const { resolveName } = useNanName()
  const [state, setState] = useState<NearbyState>('off')
  const [people, setPeople] = useState<NearbyPerson[]>([])
  const [until, setUntil] = useState(0)
  const [error, setError] = useState('')
  const names = useRef(new Map<string, string>())
  const on = useRef(false)

  const stop = useCallback(() => {
    if (!on.current) return
    on.current = false
    setState('off'); setPeople([]); setUntil(0)
    void fetch('/api/nearby', { method: 'POST', credentials: 'include', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'off' }) }).catch(() => undefined)
  }, [])

  const start = useCallback(async () => {
    setError(''); setState('locating')
    try {
      const at = await position()
      const r = await call<{ until: number }>({ action: 'on', ...at, wallet })
      on.current = true
      setUntil(r.until); setState('on')
    } catch (e) { setState('off'); setError(e instanceof Error ? e.message : 'Could not start Nearby.') }
  }, [wallet])

  // While showing up: look around every few seconds. Names come from the Nαn registry on Arc (never typed by the person), so nobody can pose as someone else.
  useEffect(() => {
    if (state !== 'on') return
    let dead = false
    const tick = async () => {
      try {
        const at = await position()
        const r = await call<{ active: boolean; people: string[] }>({ action: 'look', ...at })
        if (dead) return
        if (!r.active) { on.current = false; setState('off'); setPeople([]); return }
        const out: NearbyPerson[] = []
        for (const a of r.people) {
          let n = names.current.get(a)
          if (n === undefined) { n = await resolveName(a).catch(() => ''); names.current.set(a, n) }
          out.push({ address: a, name: n ? (n.startsWith('@') ? n : `@${n}`) : '' })
        }
        out.sort((x, y) => Number(!x.name) - Number(!y.name))
        if (!dead) setPeople(out)
      } catch (e) { if (!dead) setError(e instanceof Error ? e.message : 'Could not look around.') }
    }
    void tick()
    const t = setInterval(() => { void tick() }, POLL_MS)
    return () => { dead = true; clearInterval(t) }
  }, [state, resolveName])

  // Showing up ends when the time is up and when the screen closes.
  useEffect(() => {
    if (state !== 'on' || !until) return
    const t = setTimeout(stop, Math.max(0, until - Date.now()))
    return () => clearTimeout(t)
  }, [state, until, stop])
  useEffect(() => stop, [stop])

  return { state, people, until, error, start, stop }
}
