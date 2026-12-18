import type { ActivityItem } from '../store/appStore'

/** The token an activity amount is in. Older entries carry no token field, so fall back to the description. */
export function activityToken(i: Pick<ActivityItem, 'token' | 'type' | 'description'>): 'USDC' | 'EURC' {
  if (i.token) return i.token
  if (i.type !== 'swap' && i.type !== 'bridge' && /\bEURC\b/i.test(i.description ?? '')) return 'EURC'
  return 'USDC'
}
