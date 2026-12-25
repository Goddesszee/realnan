/**
 * api/_file-link.ts - a short-lived private link for a file the person just made (a statement, a receipt).
 *
 * Some phone browsers (in-app browsers inside messengers, installed web apps) ignore a download started from a blob, so the file cannot be saved or opened there.
 * A real https link always works: it opens in the phone's own browser and downloads like any other file.
 *   POST /api/file  { filename, type, data (base64) }   signed-in person only. Keeps the file for 15 minutes and answers { id }.
 *   GET  /api/file?id=<32 hex>[&dl=1]                    serves the file. The id is a 128-bit random value, and the link stops working after 15 minutes
 *                                                        or 12 reads (a messenger may fetch a link more than once before the person taps it).
 * Only PDF and CSV files up to about 600 KB are kept. The file is checked to really be what it says, and it is served with
 * nosniff and no-store so it is never run as a page or cached.
 */
import crypto from 'crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { getCaller, limit, clientIpOf, sameSiteOnly } from './_caller.js'

const TTL_SECONDS = 15 * 60
const MAX_READS = 12
/** About 600 KB of file once decoded. */
const MAX_BASE64 = 800_000
const TYPES: Record<string, (bytes: Buffer) => boolean> = {
  'application/pdf': b => b.subarray(0, 5).toString('latin1') === '%PDF-',
  'text/csv': b => !b.subarray(0, 2048).includes(0),
}
const ID_RE = /^[a-f0-9]{32}$/

const cleanName = (n: unknown) => String(n ?? 'nan-file').replace(/[^\w. -]/g, '_').replace(/\.{2,}/g, '.').slice(0, 80) || 'nan-file'

interface Stored { uid: string; filename: string; type: string; data: string }

export async function handleFileLink(req: VercelRequest, res: VercelResponse) {
  const kv = getRedis()
  if (!kv) return res.status(503).json({ success: false, error: 'Links are temporarily unavailable. Please try again later.' })

  if (req.method === 'GET') {
    const id = String(req.query?.id ?? '')
    if (!ID_RE.test(id)) return res.status(404).send('Not found')
    if (!(await limit(kv, 'filelink-read', clientIpOf(req), 120, 600))) return res.status(429).send('Too many requests')
    const reads = await kv.incr(`nanfile:r:${id}`)
    if (reads === 1) await kv.expire(`nanfile:r:${id}`, TTL_SECONDS)
    const raw = reads > MAX_READS ? null : await kv.get<Stored | string>(`nanfile:${id}`)
    const f = typeof raw === 'string' ? (JSON.parse(raw) as Stored) : raw
    if (!f || !TYPES[f.type]) return res.status(404).send('This link has expired. Make the file again in Nαn.')
    const download = req.query?.dl === '1'
    res.setHeader('Content-Type', f.type)
    res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${cleanName(f.filename)}"`)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow')
    return res.status(200).send(Buffer.from(f.data, 'base64'))
  }

  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' })
  if (!sameSiteOnly(req, res)) return
  const who = await getCaller(kv, req)
  if (!who) return res.status(401).json({ success: false, error: 'Please sign in again.', code: 'no_session' })
  if (!(await limit(kv, 'filelink-make', who.uid, 30, 3600))) return res.status(429).json({ success: false, error: 'Too many files just now. Please try again later.' })

  const b = (req.body ?? {}) as Record<string, unknown>
  const type = String(b.type ?? '')
  const data = typeof b.data === 'string' ? b.data : ''
  if (!TYPES[type] || !data || data.length > MAX_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return res.status(400).json({ success: false, error: 'That file cannot be shared as a link.' })
  const bytes = Buffer.from(data, 'base64')
  if (!TYPES[type](bytes)) return res.status(400).json({ success: false, error: 'That file cannot be shared as a link.' })

  const id = crypto.randomBytes(16).toString('hex')
  await kv.set(`nanfile:${id}`, { uid: who.uid, filename: cleanName(b.filename), type, data } satisfies Stored, { ex: TTL_SECONDS })
  res.setHeader('Cache-Control', 'no-store')
  return res.status(200).json({ success: true, id, expiresInSeconds: TTL_SECONDS })
}
