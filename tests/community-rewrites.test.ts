import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

// Every route the community handler answers needs a rewrite in vercel.json that points at it. Without one the request never reaches the handler,
// the page gets an HTML error instead of data, and the admin screen only says it "did not load".
test('every route in api/community.ts that is reached by a path has a rewrite in vercel.json', () => {
  const src = readFileSync('api/community.ts', 'utf8')
  const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: Array<{ source: string; destination: string }> }
  const routed = new Set(config.rewrites.map(r => /^\/api\/community\?route=([^&]+)/.exec(r.destination)?.[1]).filter((x): x is string => !!x))
  const routes = [...new Set([...src.matchAll(/route === '([^']+)'/g)].map(m => m[1]))]
  expect(routes.filter(r => !routed.has(r))).toEqual([])
})

test('the admin fees pages are reachable at the paths the screen calls', () => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: Array<{ source: string; destination: string }> }
  for (const p of ['wallets', 'withdraw', 'convert', 'owner-id', 'backfill']) {
    expect(config.rewrites.find(r => r.source === `/api/admin/fees/${p}`)?.destination).toBe(`/api/community?route=admin/fees/${p}`)
  }
})
