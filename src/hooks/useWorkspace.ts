/**
 * useWorkspace - which workspace is open on this device (personal or business) and whether the business account has been opened.
 * The open workspace is shared with every screen through proxim-customer (getKind / setKind), so a switch here changes the whole app at once.
 */
import { useCallback, useEffect, useState } from 'react'
import { callCustomer, fetchCustomerStatus, getToken, type AccountKind } from '../lib/proxim-customer'
import { useAccountKind } from './useAccountKind'

export interface WorkspaceInfo {
  /** The business account exists (opened with its own PIN). Null until the server has answered. */
  hasBusiness: boolean | null
  /** The company's registered name, when the server has it. */
  businessName: string
}

const cache = new Map<string, WorkspaceInfo>()

// The company's name is kept on this device too, so the profile shows it at once and never falls back to "Business account"
// while the server is being asked (or when it cannot be reached).
const nameKey = (address: string) => `nan_biz_name:${address.toLowerCase()}`
const savedName = (address: string): string => { try { return address ? (localStorage.getItem(nameKey(address)) ?? '') : '' } catch { return '' } }
const saveName = (address: string, name: string) => { try { if (address && name) localStorage.setItem(nameKey(address), name) } catch { /* storage blocked */ } }
const initialInfo = (address: string): WorkspaceInfo => cache.get(address.toLowerCase()) ?? { hasBusiness: null, businessName: savedName(address) }

export function useWorkspace(address: string) {
  const [kind, setKind] = useAccountKind(address)
  const [info, setInfo] = useState<WorkspaceInfo>(() => initialInfo(address))

  const refresh = useCallback(async () => {
    if (!address) return
    const s = await fetchCustomerStatus()
    if (!s.configured || !getToken(address)) { setInfo({ hasBusiness: false, businessName: '' }); return }
    // Always asked as the personal account, so it answers even while the business account is not opened yet.
    const r = await callCustomer<{ business?: boolean; businessName?: string }>(address, 'kinds', { accountKind: 'personal' }).catch(() => null)
    if (!r) return
    // A name the server did not send this time does not wipe the one already known.
    const next = { hasBusiness: r.business === true, businessName: (r.businessName ?? '').trim() || savedName(address) }
    saveName(address, next.businessName)
    cache.set(address.toLowerCase(), next)
    setInfo(next)
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void refresh() }, 0); return () => clearTimeout(t) }, [refresh])

  /** Switch the whole app to this workspace. Business is only switched to once it has been opened. */
  const switchTo = useCallback((k: AccountKind) => { if (k === 'personal' || info.hasBusiness) setKind(k) }, [info.hasBusiness, setKind])

  // A saved business workspace whose account no longer exists must not leave the app on an empty screen.
  useEffect(() => { if (kind === 'business' && info.hasBusiness === false) { const t = setTimeout(() => setKind('personal'), 0); return () => clearTimeout(t) } }, [kind, info.hasBusiness, setKind])

  const label = kind === 'business' ? (info.businessName || 'Business account') : 'Personal'
  return { kind, switchTo, info, label, refresh }
}
