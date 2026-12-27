/**
 * scope - the three separate spaces of the app: the person's own (personal), the business account (business) and the
 * agent wallet with its AI agents (agent). Each record belongs to exactly one, and every screen reads only its own space
 * through these helpers, so nothing from one space shows up in another.
 */
import type { ActivityItem, Invoice, RecurringTask } from '../store/appStore'

export type Scope = 'personal' | 'business' | 'agent'

/** Which space an activity entry belongs to. Entries saved before scopes existed are judged from what they say about themselves. */
export const activityScope = (a: Pick<ActivityItem, 'scope' | 'agentInitiated' | 'type'>): Scope =>
  a.scope ?? (a.agentInitiated || a.type === 'agent_purchase' ? 'agent' : 'personal')

/** Recurring payments set up by an agent carry an "agent:" name, business ones are flagged, everything else is personal. */
export const taskScope = (t: Pick<RecurringTask, 'name' | 'workspace'>): Scope =>
  t.workspace === 'business' ? 'business' : t.name.startsWith('agent:') ? 'agent' : 'personal'

export const invoiceScope = (i: Pick<Invoice, 'workspace'>): Scope => (i.workspace === 'business' ? 'business' : 'personal')

export const onlyActivity = (list: ActivityItem[], scope: Scope): ActivityItem[] => list.filter(a => activityScope(a) === scope)
export const onlyTasks = (list: RecurringTask[], scope: Scope): RecurringTask[] => list.filter(t => taskScope(t) === scope)
export const onlyInvoices = (list: Invoice[], scope: Scope): Invoice[] => list.filter(i => invoiceScope(i) === scope)

/**
 * What the AI assistant may read and change: the person's own records and the agent's, never the business's.
 * The business account is its own space, so its payments, schedules and invoices are not given to the assistant.
 */
export const notBusiness = {
  activity: (l: ActivityItem[]) => l.filter(a => activityScope(a) !== 'business'),
  tasks: (l: RecurringTask[]) => l.filter(t => taskScope(t) !== 'business'),
  invoices: (l: Invoice[]) => l.filter(i => invoiceScope(i) !== 'business'),
}
