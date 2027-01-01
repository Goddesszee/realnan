/**
 * wrapped - the numbers behind "Nαn Wrapped": one person's year in money, read from the payments saved in their own history.
 * Only the personal space is counted (the business and agent spaces are separate), only payments that completed, and only the chosen year.
 * Nothing here is made up: a person with no payments gets an empty result, never sample figures.
 */
import type { ActivityItem } from '../store/appStore'
import { activityScope } from './scope'

export const WRAPPED_YEAR = 2026

export type PersonaId = 'starter' | 'explorer' | 'giver' | 'magnet' | 'balanced'
export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night'

export interface WrappedPerson { key: string; /** The name or address as it was first saved, with its own capital letters. */ label: string; count: number; total: number }
export interface WrappedMoment { amount: number; sign: '+' | '-'; at: Date; description: string; counterparty?: string }

export interface WrappedStats {
  year: number
  /** Completed payments sent, received or paid for. */
  count: number
  sentCount: number
  receivedCount: number
  sentTotal: number
  receivedTotal: number
  /** Everything that moved, in and out. */
  volume: number
  /** Days of the year with at least one payment. */
  activeDays: number
  /** Payments and money moved for each month, January first. */
  months: { count: number; volume: number }[]
  busiestMonth: number | null
  biggest: WrappedMoment | null
  topPerson: WrappedPerson | null
  /** The most payments on consecutive days. */
  streak: number
  /** Most active day of the week (0 = Sunday), null when there is no clear favourite. */
  weekday: number | null
  dayPart: DayPart | null
  /** Bridges and swaps. */
  networkMoves: number
  firstAt: Date | null
  persona: { id: PersonaId; title: string; blurb: string }
}

const PAYMENT_TYPES = new Set(['sent', 'received', 'purchase'])
const MOVE_TYPES = new Set(['bridge', 'swap'])

/** A day as a whole number, so two dates on consecutive calendar days differ by exactly 1 whatever the clock changes. */
const dayNumber = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)

const partOf = (hour: number): DayPart => (hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 22 ? 'evening' : 'night')

export const PERSONAS: Record<PersonaId, { title: string; blurb: string }> = {
  starter: { title: 'The Newcomer', blurb: 'Your Nαn story is just beginning. 2027 is wide open.' },
  explorer: { title: 'The Explorer', blurb: 'You do not stay in one place. Your money crossed networks all year.' },
  giver: { title: 'The Giver', blurb: 'You sent far more than you received. Generous, and it shows.' },
  magnet: { title: 'The Magnet', blurb: 'More came in than went out. People kept paying you.' },
  balanced: { title: 'The Balanced One', blurb: 'What went out and what came in stayed in step. Steady all year.' },
}

export function personaFor(s: Pick<WrappedStats, 'count' | 'sentTotal' | 'receivedTotal' | 'networkMoves'>): PersonaId {
  if (s.count + s.networkMoves < 3) return 'starter'
  if (s.networkMoves >= 3 && s.networkMoves >= (s.count + s.networkMoves) * 0.3) return 'explorer'
  if (s.sentTotal > s.receivedTotal * 1.5) return 'giver'
  if (s.receivedTotal > s.sentTotal * 1.5) return 'magnet'
  return 'balanced'
}

/** Reads the year out of a person's saved activity. `activity` may hold any space and any year. */
export function computeWrapped(activity: ActivityItem[], year = WRAPPED_YEAR): WrappedStats {
  const mine = activity.filter(a => {
    const at = new Date(a.timestamp)
    return activityScope(a) === 'personal' && a.status === 'confirmed' && Number.isFinite(at.getTime()) && at.getFullYear() === year
  })
  const pay = mine.filter(a => PAYMENT_TYPES.has(a.type) && a.amount > 0)
  const months = Array.from({ length: 12 }, () => ({ count: 0, volume: 0 }))
  const people = new Map<string, WrappedPerson>()
  const days = new Set<number>()
  const weekdays = new Array<number>(7).fill(0)
  const parts: Record<DayPart, number> = { morning: 0, afternoon: 0, evening: 0, night: 0 }
  let sentCount = 0, receivedCount = 0, sentTotal = 0, receivedTotal = 0
  let biggest: WrappedMoment | null = null
  let firstAt: Date | null = null

  for (const a of pay) {
    const at = new Date(a.timestamp)
    const incoming = a.sign === '+'
    if (incoming) { receivedCount++; receivedTotal += a.amount } else { sentCount++; sentTotal += a.amount }
    months[at.getMonth()].count++
    months[at.getMonth()].volume += a.amount
    days.add(dayNumber(at))
    weekdays[at.getDay()]++
    parts[partOf(at.getHours())]++
    if (!firstAt || at < firstAt) firstAt = at
    if (!biggest || a.amount > biggest.amount) biggest = { amount: a.amount, sign: incoming ? '+' : '-', at, description: a.description, counterparty: a.counterparty }
    const key = (a.counterparty ?? '').trim().toLowerCase()
    if (key) {
      const p = people.get(key) ?? { key, label: (a.counterparty ?? '').trim(), count: 0, total: 0 }
      p.count++; p.total += a.amount
      people.set(key, p)
    }
  }

  const top = [...people.values()].sort((x, y) => y.count - x.count || y.total - x.total)[0]
  const peak = months.reduce((best, m, i) => (m.count > months[best].count ? i : best), 0)
  const favDay = weekdays.reduce((best, n, i) => (n > weekdays[best] ? i : best), 0)
  const favPart = (Object.keys(parts) as DayPart[]).reduce((best, k) => (parts[k] > parts[best] ? k : best), 'morning' as DayPart)

  let streak = 0, run = 0, prev = -Infinity
  for (const d of [...days].sort((a, b) => a - b)) { run = d === prev + 1 ? run + 1 : 1; prev = d; if (run > streak) streak = run }

  const networkMoves = mine.filter(a => MOVE_TYPES.has(a.type)).length
  const base = { count: pay.length, sentTotal, receivedTotal, networkMoves }
  const persona = PERSONAS[personaFor(base)]
  return {
    year,
    count: pay.length, sentCount, receivedCount, sentTotal, receivedTotal,
    volume: sentTotal + receivedTotal,
    activeDays: days.size,
    months,
    busiestMonth: pay.length ? peak : null,
    biggest,
    topPerson: top && top.count >= 2 ? top : null,
    streak,
    weekday: pay.length >= 3 && weekdays[favDay] >= 2 ? favDay : null,
    dayPart: pay.length >= 3 ? favPart : null,
    networkMoves,
    firstAt,
    persona: { id: personaFor(base), ...persona },
  }
}

/** Whole dollars from $1,000 up, cents below it. */
export const fmtUsd = (n: number) => `$${n.toLocaleString('en', n >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Wrapped is on offer from 1 December of its year until the end of March after it. */
export function wrappedOpen(now = Date.now(), year = WRAPPED_YEAR): boolean {
  return now >= new Date(year, 11, 1).getTime() && now < new Date(year + 1, 3, 1).getTime()
}
