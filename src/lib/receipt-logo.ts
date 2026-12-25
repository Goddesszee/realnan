import { useAppStore } from '../store/appStore'
import type { ReceiptData } from './receipt'

/** A receipt for money the person sent carries their own logo, when they have added one (Profile > Your logo). */
export function withMyLogo<T extends ReceiptData>(data: T): T {
  if (data.logoUrl || data.sign !== '-') return data
  const logo = useAppStore.getState().profile.logoUrl
  return logo ? { ...data, logoUrl: logo } : data
}
