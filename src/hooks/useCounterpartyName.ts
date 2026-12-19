/**
 * Looks up the NAN name behind a wallet address so lists can show "@ada" instead of "0x9b95…2c09".
 * Found names are remembered on this device; addresses with no name are only remembered until the page reloads.
 */
import { useEffect, useState } from 'react'
import { useNanName } from './useNanName'

const STORE_KEY = 'nan_counterparty_names_v1'
const ADDRESS = /^0x[0-9a-fA-F]{40}$/

const names = new Map<string, string>()
const missing = new Set<string>()
const inflight = new Map<string, Promise<string>>()
const listeners = new Set<() => void>()

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Record<string, string>
  for (const [k, v] of Object.entries(saved)) if (typeof v === 'string' && v) names.set(k, v)
} catch { /* storage blocked or corrupt: start empty */ }

function remember(address: string, handle: string) {
  names.set(address, handle)
  try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(names))) } catch { /* storage full */ }
  listeners.forEach(l => l())
}

/** "@name" for a wallet address, or '' while loading or when the address has no name. Anything that is not an address returns ''. */
export function useCounterpartyName(address?: string): string {
  const { resolveName } = useNanName()
  const key = address && ADDRESS.test(address.trim()) ? address.trim().toLowerCase() : ''
  const [, bump] = useState(0)

  useEffect(() => {
    const l = () => bump(n => n + 1)
    listeners.add(l)
    return () => { listeners.delete(l) }
  }, [])

  useEffect(() => {
    if (!key || names.has(key) || missing.has(key)) return
    let job = inflight.get(key)
    if (!job) {
      job = resolveName(key).finally(() => inflight.delete(key))
      inflight.set(key, job)
    }
    void job.then(handle => {
      if (handle) remember(key, handle.replace(/^@/, ''))
      else missing.add(key)
    }).catch(() => { missing.add(key) })
  }, [key, resolveName])

  const found = key ? names.get(key) : undefined
  return found ? `@${found}` : ''
}
