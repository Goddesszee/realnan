/**
 * workspace-now.ts - which workspace is open right now (personal or business), kept in one tiny place with no imports so the
 * store can read it. proxim-customer.ts writes it whenever the open account changes.
 */
export type Workspace = 'personal' | 'business'
const KEY = 'nan_workspace_now'
let now: Workspace = (() => { try { return localStorage.getItem(KEY) === 'business' ? 'business' : 'personal' } catch { return 'personal' } })()

export const workspaceNow = (): Workspace => now
export const setWorkspaceNow = (w: Workspace): void => {
  now = w
  try { if (w === 'business') localStorage.setItem(KEY, 'business'); else localStorage.removeItem(KEY) } catch { /* kept in memory only */ }
}
