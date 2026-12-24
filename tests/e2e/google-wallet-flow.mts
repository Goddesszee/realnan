// Manual browser check of the Google-to-Circle-wallet return trip (phone-sized Chromium, Google and Circle's frames answered locally).
// Needs playwright-core and a Chromium build (not part of the app's dependencies). Run: CHROME=/path/to/chrome node --experimental-strip-types tests/e2e/google-wallet-flow.mts <success|slow-session|refresh|cancel|bad-state|expired>
import { chromium, devices } from 'playwright-core'

const BASE = 'http://localhost:5173'
const ADDR = '0x' + 'ab'.repeat(20)
const mode = process.argv[2] ?? 'success'   // success | slow-session | refresh | cancel | bad-state | expired
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--single-process','--no-zygote'] })
const ctx = await browser.newContext({ ...devices['Pixel 7'], baseURL: BASE })
const page = await ctx.newPage()
const log: string[] = []
const circlePaths: string[] = []
let bound = false, loginCalls = 0, sessionCalls = 0
page.on('console', m => { if (m.type() === 'error') log.push('console.error: ' + m.text().slice(0, 160)) })
page.on('pageerror', e => log.push('pageerror: ' + e.message.slice(0, 160)))

const user = () => ({ uid: 'u1', email: 'zara@example.com', legacy: false, methods: bound ? ['google', 'circle'] : ['google'], wallets: bound ? [ADDR] : [] })
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })

await page.route('**/api/**', async route => {
  const req = route.request(); const url = new URL(req.url())
  const body = req.postData() ? JSON.parse(req.postData()!) : {}
  const action = body.action ?? url.searchParams.get('action')
  if (url.pathname === '/api/auth' && req.method() === 'GET' && action === 'session') {
    sessionCalls++
    if (mode === 'expired' && sessionCalls > 1) return route.fulfill(json({ authenticated: false }))
    // the server answers from what it knew when the request arrived, even if the answer is slow to reach the page
    const snap = json({ authenticated: true, user: user(), method: 'google', ...(bound ? { circle: { address: ADDR, walletId: 'w1' } } : {}) })
    if (mode === 'slow-session' && sessionCalls >= 2) await new Promise(r => setTimeout(r, 6000))
    return route.fulfill(snap)
  }
  if (url.pathname === '/api/auth' && action === 'circle-login' && mode === 'expired') { loginCalls++; return route.fulfill(json({ error: 'Sign in again.' }, 401)) }
  if (url.pathname === '/api/auth' && action === 'circle-login') { loginCalls++; bound = true; return route.fulfill(json({ user: user(), wallet: { address: ADDR, id: 'w1' } })) }
  if (url.pathname === '/api/wallet' && action === 'device-token') return route.fulfill(json({ deviceToken: 'dt-' + 'x'.repeat(30), deviceEncryptionKey: 'dek-' + 'y'.repeat(20) }))
  if (url.pathname === '/api/wallet' && action === 'initialize') return route.fulfill(json({ code: 155106, error: 'user already initialized' }, 409))
  if (url.pathname === '/api/wallet' && req.method() === 'GET') return route.fulfill(json({ wallets: [{ id: 'w1', address: ADDR }] }))
  return route.fulfill(json({}))
})

// Google: send the browser straight back with a well-formed answer for the state and nonce the SDK just made.
await page.route('https://accounts.google.com/**', route => {
  const q = new URL(route.request().url()).searchParams
  const jwt = [b64u({ alg: 'RS256' }), b64u({ iss: 'https://accounts.google.com', aud: q.get('client_id'), nonce: q.get('nonce'), email: 'zara@example.com' }), 'sig'].join('.')
  let hash = `#state=${q.get('state')}&access_token=at&token_type=Bearer&expires_in=3599&scope=openid&id_token=${jwt}&authuser=0&prompt=consent`
  if (mode === 'cancel') hash = `#error=access_denied&state=${q.get('state')}`
  if (mode === 'bad-state') hash = hash.replace(`state=${q.get('state')}`, 'state=someone-elses-state')
  return route.fulfill({ status: 302, headers: { location: `${BASE}/${hash}` } })
})

// Circle's hosted frames, answered the way Circle's do (what each route is for is read from the SDK).
await page.route('https://pw-auth.circle.com/**', route => {
  const path = new URL(route.request().url()).pathname
  circlePaths.push(path)
  const html = path.includes('device-id')
    ? `<script>parent.postMessage({ onFrameReady: true }, '*'); setTimeout(() => parent.postMessage({ deviceId: 'dev-abc123' }, '*'), 150)</script>`
    : path.includes('social/verify-token')
      ? `<script>addEventListener('message', e => { if (e.data && e.data.w3s && !e.data.w3s.socialVerification.token) parent.postMessage({ onSocialLoginVerified: { error: { code: 155140, message: 'Failed to validate the idToken/ accessToken' } } }, '*'); else if (e.data && e.data.w3s) parent.postMessage({ onSocialLoginVerified: { result: { userToken: 'ut-' + 'u'.repeat(40), encryptionKey: 'ek-key', refreshToken: 'rt-token' } } }, '*') }); parent.postMessage({ onFrameReady: true }, '*')</script>`
      : `<script>parent.postMessage({ onFrameReady: true }, '*')</script>`
  return route.fulfill({ status: 200, contentType: 'text/html', body: html })
})

await page.goto('/')
const t0 = Date.now()
let deviceTokenCalls = 0
page.on('request', r => { if (r.method() === 'POST' && (r.postData() ?? '').includes('"device-token"')) deviceTokenCalls++ })
let landed = ''
for (let i = 0; i < (mode === 'slow-session' ? 40 : ['cancel','bad-state','expired'].includes(mode) ? 22 : 60); i++) {
  await page.waitForTimeout(500)
  const txt = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ')
  if (/Transfer|Top up|Exchange|Financial overview|Hello/i.test(txt) && !/Create your wallet/i.test(txt)) { landed = 'HOME'; break }
  if (/Email address/i.test(txt) && /Continue with email/i.test(txt) && Date.now() - t0 > 3000) { landed = 'EMAIL-SIGN-IN-PAGE'; }
}
if (mode === 'slow-session') { await page.waitForTimeout(8000) }
let afterReload = ''
if (mode === 'refresh') {
  await page.reload(); await page.waitForTimeout(5000)
  afterReload = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 90)
}
const final = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 220)
console.log(JSON.stringify({ mode, landed: landed || 'NEVER-LEFT-WALLET-STEP', ms: Date.now() - t0, url: page.url().replace(BASE, ''), circleFrames: circlePaths, sessionCalls, circleLoginCalls: loginCalls, deviceTokenCalls, afterReload, screen: final, errors: log.slice(0, 5) }, null, 1))
await browser.close()
