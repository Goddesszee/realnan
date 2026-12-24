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

export function useWorkspace(address: string) {
  const [kind, setKind] = useAccountKind(address)
  const [info, setInfo] = useState<WorkspaceInfo>(() => cache.get(address.toLowerCase()) ?? { hasBusiness: null, businessName: '' })

  const refresh = useCallback(async () => {
    if (!address) return
    const s = await fetchCustomerStatus()
    if (!s.configured || !getToken(address)) { setInfo({ hasBusiness: false, businessName: '' }); return }
    // Always asked as the personal account, so it answers even while the business account is not opened yet.
    const r = await callCustomer<{ business?: boolean; businessName?: string }>(address, 'kinds', { accountKind: 'personal' }).catch(() => null)
    if (!r) return
    const next = { hasBusiness: r.business === true, businessName: (r.businessName ?? '').trim() }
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
