import { useAppStore } from '../store/appStore'
import type { ReceiptData } from './receipt'
import { workspaceNow } from './workspace-now'

/** A receipt for money the business sent carries the business logo, when it has one (Profile > Your logo, in the business workspace). Personal receipts carry none. */
export function withMyLogo<T extends ReceiptData>(data: T): T {
  if (data.logoUrl || data.sign !== '-' || workspaceNow() !== 'business') return data
  const logo = useAppStore.getState().profile.logoUrl
  return logo ? { ...data, logoUrl: logo } : data
}
