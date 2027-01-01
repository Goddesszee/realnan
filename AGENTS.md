# NAN — Project Memory

## Identity
- App name: NAN (The Intelligent Payment Network)
- Tagline: Your AI-powered money app on Arc
- Stack: React + TypeScript + Vite + Tailwind + wagmi + ConnectKit + Bun/Express backend
- Design: Black / white / electric-blue (#1259F5), Inter font, mobile-first

## Live URLs
- Production: https://nanarc.xyz
- GitHub: https://github.com/Goddesszee/realnan
- Branch: main

## Deployed Contracts (Arc Mainnet — chain ID 5042)
- NANNameRegistry: `0x7b839c3bE9394b2a6baC286776f37042609f83b2`
  - Explorer: https://explorer.arc.io/address/0x7b839c3bE9394b2a6baC286776f37042609f83b2
  - Tx: 0x3405a2786dc5e82ab139a24fd9b0413741843974de373f036ead8f3e8d9559ef
  - Constructor: USDC=0x3600000000000000000000000000000000000000

## Key Addresses (Arc Mainnet)
- USDC ERC-20: `0x3600000000000000000000000000000000000000`
- Permit2: `0x000000000022D473030F116dDEE9F6B43aC78BA3`
- VITE_NAME_REGISTRY: `0x7b839c3bE9394b2a6baC286776f37042609f83b2`
- PaywellEscrow (mainnet, deployed by the owner from their own wallet, Dec 2026): `0xcbfd97D01d1a3896bf1C899304106D60F1876d80`
  - Tx: 0x7945edc8a2e2bf993b45a53ab8c35b5e40f9a03528cfd69ad882cc6cfb35f1a3
  - Checked on chain: FEE_BPS=100, usdc=0x3600..0000, tokenMessenger=0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d. Owner and feeRecipient are the deployer wallet.
- VITE_ESCROW_ADDRESS: set to a mainnet PaywellEscrow address to switch on "Sell safely" (src/lib/escrow.ts). Unset = the page shows as not live and sends nothing. Contract fee is 1% from the seller's payout (FEE_BPS=100). The app's marketplace fee is fixed at 1% to match (src/lib/fees.ts); VITE_FEE_MARKETPLACE_BPS is no longer read.

## Deployed Contracts (Arc Testnet — chain ID 5042002)
- PaywellEscrow: `0x1d33876fa77b0d0026f8cee30448941c0cf075cb`
  - Explorer: https://explorer.testnet.arc.io/address/0x1d33876fa77b0d0026f8cee30448941c0cf075cb

## Circle Integration Status
| Feature | Status | Env Var Needed |
|---|---|---|
| USDC onchain transfers | Live (Arc mainnet) | CIRCLE_API_KEY (LIVE key) |
| NAN Name Registry | Live (Arc mainnet) | VITE_NAME_REGISTRY |
| CCTP Bridge (AppKit) | Live | CIRCLE_API_KEY |
| Token Swap (AppKit) | Live | CIRCLE_API_KEY |
| AI Agent Chat | Live | GROQ_API_KEY or OPENAI_API_KEY |
| Onramp (Buy USDC) | Live | CIRCLE_STABLECOIN_KIT_API_KEY |
| x402 micropayments | Ready | VITE_X402_SELLER_ADDRESS |
| Circle OTP email login | Live | CIRCLE_API_KEY + VITE_CIRCLE_APP_ID |
| Agent Wallet (UCW) | Live | CIRCLE_API_KEY + VITE_CIRCLE_APP_ID |
| Push notifications | Ready | VITE_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY |
| Redis / KV storage | Required | KV_REST_API_URL + KV_REST_API_TOKEN |
| Recurring payments cron | Live | CRON_SECRET (Vercel cron, hourly) |

## Required Vercel Env Vars
```
CIRCLE_API_KEY=LIVE_API_KEY:...
VITE_CIRCLE_APP_ID=<from circle console>
GROQ_API_KEY=gsk_...
OPENAI_API_KEY=sk-...
CIRCLE_STABLECOIN_KIT_API_KEY=...
VITE_X402_SELLER_ADDRESS=0x...
VITE_FEE_WALLET=0x...
VITE_NAME_REGISTRY=0x7b839c3bE9394b2a6baC286776f37042609f83b2
KV_REST_API_URL=https://...upstash.io
KV_REST_API_TOKEN=...
CRON_SECRET=<random string>
VITE_VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VITE_ADMIN_ADDRESS=0x<your-wallet-address>
ADMIN_PASSWORD=<strong-password>
AGENT_WALLET_ID=<circle-agent-wallet-id>
AGENT_WALLET_ADDRESS=0x<agent-wallet-address>
```

## Architecture Notes
- Vite frontend on port 5173; Bun/Express backend on port 3001
- Frontend proxied through Vite /api → localhost:3001 in dev
- Agent Wallet: UCW with refId='agent' — separate address from main NAN wallet
- Both wallets (main + agent) under same Circle user identity but different addresses
- Recurring payments: stored in Redis `rt:<wallet>`, executed hourly by Vercel Cron
- OTP rate limit: 5 per email per 10 minutes (Redis-backed)
- ErrorBoundary wraps all app pages (keyed by activeView — resets on navigation)


## Sell safely (escrow)
- Seller and buyer lists are read from the chain (newest 100 orders), so they match on every device. Older orders: use "Find an order".
- Sellers get an in-app alert when a buyer pays them (polls nextOrderId once a minute).
- The escrow owner wallet sees a Disputes tab to pay the seller or refund the buyer (irreversible).
- Safe-payment links: `?safe=` (pay) and `?order=` (come back to an order) open as a public checkout page (SafeCheckoutPage), no sign-in wall. Sellers can price in naira; the buyer is charged in USDC at the rate when the link is made.
- Problem reports: buyers and sellers send a statement (text, contact, optional photo) via /api/escrow-issue; admin reads them in the admin dashboard, Disputes tab (/api/admin/escrow/*), all in api/community.ts. Rulings are still signed by the escrow owner wallet in Sell safely. Optional env: ALERT_EMAIL_TO (admin email for alerts) with SMTP_* or RESEND_API_KEY + RESEND_FROM. The Express dev server (server/index.ts) does not implement these routes.
- Payment alerts: api/_pushscan.ts scans new Arc blocks and web-pushes wallets that subscribed (push:<wallet> in Redis) when they receive USDC (>= 0.01) or a new protected order. Runs after every recorded transaction (tx-track) and on GET /api/push-scan (send CRON_SECRET as Bearer if set; point any scheduler at it, for example every 5 minutes). Needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (optional VAPID_CONTACT, RPC_URL_Arc). The frontend must subscribe on this same host (leave VITE_RAILWAY_URL / VITE_API_URL unset on Vercel).
- NAN name pay links: "I have sent the payment" now checks the hash on Arc through GET/POST /api/pay-proof (api/community.ts, verifyPaymentTo in api/_txverify.ts) and shows a verified screen. Shareable proof link: /@name?proof=<txHash>, re-checked every time it is opened.
- NAN name pay links, Card / Arc / Any chain tabs have "I have already paid": GET/POST /api/pay-arrival looks for a USDC arrival at the recipient (up to 4 x 5000 blocks, within 2.5h) and shows the verified screen; a pasted Arc hash is also accepted. Cross-chain hashes fall back to the explorer link when Arc does not know them.
- Shops: `?shop=` links open a public storefront (ShopPage). The catalog is inside the link (src/lib/shop.ts), edited in Sell safely > Shop and saved per wallet on the device. Buy opens the safe checkout (?safe=). SellerBadge shows completed sales from the newest 100 escrow orders. Pay links and shop links show a QR code.

## Send to bank (naira payouts via Proxim)
- Screen: `cashout` view (`SendToBank.tsx`). Spend USDC on Arc, the receiver gets naira in any Nigerian bank account.
- Proxim pays the bank. Orders use Proxim's self-funded mode (`POST /offramp/bank-transfer` with no `userId`): Proxim returns an Arc funding address and the exact USDC amount, and the wallet sends that amount on Arc (`sendUsdcOnArc` in `src/lib/ramp-fund.ts`: App Kit for browser wallet and passkey, Circle PIN for email/Google and the Agent Wallet). No bridge, no refund wallet.
- Server: `api/_proxim-offramp.ts`, reached through `/api/naira-ramp` -> `api/misc.ts` (same actions as before: status, banks, verify, quote, create, order, orders, kyc, kyc-submit). Orders are kept in Redis (`proxim:payout:<id>`). Status is re-read from Proxim `/offramp/status/:id`, never taken from the browser.
- Safety on create: the server refuses a live order whose funding chain is not ARC, whose address is a burn address, whose amount is above what was agreed, or whose mode is not `awaiting_funding`. The browser refuses burn addresses again before sending. Sandbox (`prx_test_`) orders are flagged `sandbox` and only play the steps: no real USDC is ever sent for them.
- Env: `PROXIM_API_KEY` (required, switches the server side on), `VITE_NAIRA_RAMP=on` (shows the screens). Optional: `RAMP_MIN_NGN` (1000), `RAMP_MAX_USDC` (50000), `RAMP_DAILY_USDC` (250000), `RAMP_QUOTE_MINUTES` (15).
- Fees: Proxim's wholesale payout fee and the key's markup (set in the Proxim portal) apply. NAN adds no fee of its own on payouts any more (the old `RAMP_FEE_PERCENT` / `FEE_WALLET` is gone).
- Needs Redis (orders, daily limits). Old orders made before the switch are not shown in history.
- Not yet tested against live Proxim: sandbox answers every status with "completed" and accepts any account, so run one small live order first (see docs/send-to-bank.md).
- Identity check: removed from Send to bank (no gate, no screen). `api/_kyc.ts` and the admin Identity checks tab still exist but nothing feeds them.

## Proxim Developer API (naira rails, checkout, invoices)
- Docs index: https://proximfi.xyz/llms.txt. Base URL `https://proximfi.xyz/api/v1`, `Authorization: Bearer $PROXIM_API_KEY`. Same paths for `prx_test_` (sandbox) and `prx_live_` keys.
- Client: `api/_proxim.ts` (`proximRequest`, `verifyProximWebhook`, `ProximError`). Adds `Idempotency-Key` (`idem_<uuid>`, or the caller's own for safe retries) on every money-moving POST. 401 / 403 / 429 become a `ProximError` carrying Proxim's `code` and `error` (429 keeps `Retry-After`).
- Express routes: `server/proxim.ts`, mounted in `server/index.ts` at `/api/proxim`. Allow-listed passthrough (naira banks / KYC / virtual accounts, on/off-ramp, checkout sessions, invoices, receipts, webhook tools). Bank list, name resolve, rates and public checkout status are open (30 req/min per IP); everything else needs `requireAdmin` (`x-admin-secret`). A Proxim 401 is returned as 502 with `upstreamStatus: 401` so the admin UI does not log out.
- Webhook: `POST /api/proxim/webhook` (raw body, HMAC-SHA256 keyed by SHA-256(PROXIM_API_KEY.trim()), constant-time). Duplicate `X-Proxim-Delivery` ids are acknowledged once. Register handlers with `onProximEvent('checkout.session.completed', fn)`. Recent events: admin `GET /api/proxim/events`. Set the webhook URL on the key at https://proximfi.xyz/developer#keys.
- Env: `PROXIM_API_KEY` (server only, never `VITE_`), optional `PROXIM_BASE_URL`. Use a `prx_test_` key until Naira KYC / KYB is approved.
- Vercel: only the webhook is wired. `POST /api/proxim/webhook` is rewritten to `/api/misc?route=proxim-webhook` (api/_proxim-webhook.ts, called first thing in api/misc.ts; stays within the 12-function limit). Verified events go to Redis list `proxim:events` (newest 100), repeats are skipped via `proxim:seen:<deliveryId>`. The `/api/proxim/*` tool routes (banks, checkout, payouts) exist only on the Express server. Set `PROXIM_API_KEY` in Vercel and redeploy. Webhook events on Express are held in memory.
- Tests: `tests/proxim.test.ts`.
- Admin tab "Proxim" (`src/components/pages/AdminProxim.tsx`): key test, naira bank lookup and name check, test checkout session, webhook test ping, received events. Backed by `POST /api/admin/proxim { action }` -> `api/community.ts` (admin token) -> `api/_proxim-admin.ts`. Read-only plus checkout creation, never sends a payout. Vercel only (the Express dev server has no `/api/admin/proxim`).

## Add money with naira (Proxim on-ramp)
- Screen: `naira-in` (`NairaRampPage` mode "in") now shows `src/components/ramp/ProximAddMoney.tsx` when Proxim is connected; otherwise it stays the "Launching soon" preview. "Send to bank" (`SendToBank`) also runs on Proxim.
- Server: `api/_proxim-onramp.ts` via `/api/proxim-onramp` -> `/api/misc?route=proxim-onramp` (`status`, `create`, `order`). Creates a one-time bank account with Proxim `POST /onramp/bank-transfer { amountNgn, recipientAddress }`; Proxim sends the USDC to `recipientAddress`. NAN never holds the funds. Order state is re-read from Proxim `/onramp/status/:id`, never from the browser or a webhook body. Orders are in Redis `proxim:onramp:<id>` (needs Redis).
- Limits: `PROXIM_ONRAMP_MIN_NGN` (1000), `PROXIM_ONRAMP_MAX_NGN` (500000). 5 orders per address and 20 per IP per hour.
- Client: `src/lib/proxim-onramp.ts`. Tests: `tests/proxim-onramp.test.ts`.
- Known gaps: the wallet address sent with an order is not signed (same as Send to bank), so someone could fund another wallet with their own naira. Sandbox answers every status with "completed" and never validates amounts or addresses, so only a small live order proves the real states and which chain the USDC lands on.

## Cards and accounts (Proxim customer features)
- Screen: `cards` / `accounts` views (`src/components/cards/CardsPage.tsx`), in the bottom nav as "Cards" (Rewards moved to More > Payments). Cards page (dark, like a card app): card carousel, number pill, action grid (details, top up, freeze, transactions, close, new card) and a card wallet banner; forms open as bottom sheets. Accounts is a separate page (`AccountsPage`, view `accounts`, More > Payments, and the "Accounts" link on Cards): balance header with a currency strip, Fund and All accounts, tap the balance for every account; naira account through BVN/NIN + WhatsApp code, USD/GBP/EUR/CAD/AED through a global identity check with an ID photo. Balances only show where Proxim returns one (naira `balanceNgn`).
- Server: `api/_proxim-customer.ts` via `POST /api/proxim-customer` -> `/api/misc?route=proxim-customer`. One Proxim customer wallet per NAN wallet address (`POST /wallets` with `externalId`, needs the `wallets` scope on the key). Redis `proxim:cust:<address>` keeps `userId`, the wallet's Arc address and a SHA-256 of a device token. The token is returned once on activation and kept in `localStorage` on that device; every call sends address + token and the server maps it to the Proxim `userId` (the browser never supplies it).
- The person's PIN is typed by them at setup and when issuing a card, topping up or showing details. NAN never stores or logs it. Card numbers pass through to the browser and are never stored; the screen hides them after a minute.
- Live card actions check the card is in the person's own card list first (skipped for sandbox keys, whose list is fixed).
- Funding cards: the person sends USDC on Arc from their NAN wallet to their Proxim wallet's Arc address (`sendUsdcOnArc`). Switched off for `prx_test_` keys because sandbox wallet addresses are not real.
- Key scopes needed in the Proxim portal: `wallets`, `onramp`, `offramp`, `global_payouts`, `virtual_cards` (plus `transfers` if you want to move USDC out of a customer wallet later). Live needs Business KYB approved; Naira VA also needs the developer's Naira KYC.
- Tests: `tests/proxim-customer.test.ts`.
- Known gaps: a person who clears browser data or uses another device is locked out of the screen (their cards still exist at Proxim); there is no recovery flow yet. The accepted `idDocument.type` values are not documented by Proxim (the screen sends passport / national_id / drivers_license). Sandbox accepts anything, so the global identity check and card flows need one small live test each.
- Home now carries the accounts (like a balance screen): a currency strip in the blue hero (wallet total, then NGN, USD, EUR, GBP, CAD, AED), the balance with a chevron that opens the Accounts page of the app (`AccountsSheet`) where `BankAccountsList` shows every currency with balance and bank details, and Fund on a selected currency. Data: `src/hooks/useProximAccounts.ts` (quiet until the person has set up cards/accounts). Not-yet-created currencies show "Set up" and send the person to the `accounts` page (PIN, BVN/NIN, global identity check). The Cards page follows the app's light and dark theme and has no accounts.
- Send to bank screen (`SendToBank`) is now two steps like a bank app: Recipient (account number, Select Bank list with search, name check, Next, Recents with search) then Amount (summary, amount, pay from, note, Review). Header has "History" (`HistoryPage`: all past transfers grouped by day, tap to track). Recents are saved on this device only (`src/lib/bank-recents.ts`), never on the server.
- Go-live checklist for Proxim: `docs/proxim-go-live.md`. Typography: page titles are 24px/800 with -0.03em tracking (PageShell, Accounts sheet and every `<h1>`), panels are 22px radius with a thin border and no shadow.

## Held balances and paying from the naira account (22 Dec 2026)
- Proxim holds money in three places: global accounts and the dedicated naira account hold fiat, on-ramp and crypto deposits are on-chain USDC. Details and what was checked: `docs/proxim-held-balances.md`.
- Send to bank has a "Pay from" choice (NAN balance or Naira account). The naira-account route (`naira-withdraw` -> `createAccountWithdrawal` in `api/_proxim-offramp.ts` -> `POST /naira/virtual-account/withdraw`) is ON by default (`PROXIM_VA_WITHDRAW=off` switches it off). Proxim's 24 Dec 2026 docs say a `pin` sent on any outbound route is always verified (wrong PIN = 401). Run the wrong-PIN test in the doc once with a small amount. Optional caps: `RAMP_MAX_NGN`, `RAMP_DAILY_NGN`. Tests: `tests/proxim-account-withdraw.test.ts`.
- The balance read now falls back to Proxim's `nairaVaBalanceNgn` for the naira figure. `fiatBalances`, `/wallets/:id/convert` and `/wallets/:id/transactions` are not used (unit or shape not documented).
- Personal and Business accounts (built): one NAN wallet holds two Proxim customers. Personal uses the old key; business uses `proxim:cust:<env>:<address>:business` (externalId `nanb_<hash>`, own PIN, same device token). Every `/api/proxim-customer` call takes `accountKind` ("business"; anything else is personal). There is no account switch: every screen is personal, and the business account is created and run only in the Business section (More tab > Business account, `src/components/pages/BusinessAccountPage.tsx`: open with PIN, company check, bank accounts, balance, move money). That page sets the open account to business while it is mounted (in memory only, `setKind` in `src/lib/proxim-customer.ts`) and back to personal on close. Business check actions `business-kyb-*`, `kinds` and `move` are in `api/_proxim-customer.ts`. Home is pinned to personal. Details: `docs/personal-business-accounts.md`. Tests: `tests/proxim-business.test.ts`.

## Add money and removed features (22 Dec 2026)
- Add money keeps both routes: Proxim bank transfer (naira account number, exact-amount transfer) and the Circle card on-ramp ("Buy USDC"). Do not remove the Circle on-ramp.
- The app is live and has no demo mode: no test labels, preview bank lists or "launching soon" screens. Proxim features run whenever `PROXIM_API_KEY` is set (any key). Orders left over from the old test key are never shown.
- How Proxim's own web app does balances, deposits and Personal/Business is written up in `docs/proxim-own-app-findings.md`. NAN reads `fiatBalances` as Proxim's app does (list of `{ currency, available }`).
- The balance read accepts Proxim's newer reply (`onchainUsdc`) as well as `arcUsdc`; a reply with no dollar figure answers "could not be read" instead of showing $0.
- Savings vaults and Capital (fixed-return products) were removed from the Cards page and the server on request. Cards now shows cards only.

<!-- redeploy marker: 2026-12-22 retry -->

- Proxim audit 22 Dec 2026: see `docs/proxim-api-audit-dec2026.md` (balance portfolio, payout routing by pocket, 202/422/409 handling, webhook upgrade, `changes` polling, read-only linked accounts). Balance helpers live in `api/_proxim-balance.ts`. Held-naira payouts are on unless `PROXIM_VA_WITHDRAW=off`.


## Sign-in and sessions (23 Dec 2026)
- Accounts are created only by Google (Android, Windows) or a passkey (Apple devices lead with it). Each account is one NAN user id. Google sets its verified email at once; a passkey account is made with no email (nothing is asked) and can add Google later in Settings, which attaches the verified email to the same user id. An email can belong to only one user id (`auth:user:<uid>`, `auth:email:<email>`, `auth:wallet:<address>` in Redis). Code: `api/_auth-core.ts`, `api/_auth.ts`, route `POST /api/auth` (rewritten to `/api/misc?route=auth`, also mounted in `server/index.ts`). Client: `src/lib/auth-client.ts`, `src/lib/session-restore.ts`, `LoginPage`, `GoogleAccountLogin`, `PasskeyAccountLogin`, `AccountSecurityCard` (Settings > Account security).
- Circle email code sign-in creates an account too (24 Dec 2026): Circle emails the code, the server confirms the wallet session with Circle, and the account is tied to that wallet with no email attached (like a passkey account). Wallet sign-in and Circle Google wallet link to the account as before. `AUTH_ALLOW_LEGACY_SIGNIN=off` closes email-code sign-up and unlinked-wallet sign-in so only Google or a passkey can start an account. `AUTH_LEGACY_CUTOFF` is no longer used.
- The session is a random id in an HttpOnly, Secure, SameSite=Strict cookie (`__Host-nan_sid`); Redis keeps only its SHA-256. Circle `userToken`, session key and refresh token are never written to localStorage or sessionStorage: the refresh token is sealed (AES-256-GCM) in Redis and the page gets a fresh session from `circle-session` after a reload, in memory only. The agent wallet token is no longer persisted either (re-login needed after a reload).
- Every POST to `/api/auth` and `/api/wallet` must come from this site (Origin check). Challenges are single use, last 5 minutes and name the site. Rate limits on codes, tokens and signatures.
- Env: `VITE_GOOGLE_CLIENT_ID` (also read on the server as `GOOGLE_CLIENT_ID`), `AUTH_SECRET` (random 32+ chars; falls back to the Circle API key if unset), optional `AUTH_ALLOWED_ORIGINS`, `AUTH_ALLOW_LEGACY_SIGNIN`. Email codes need SMTP_* or RESEND_API_KEY + RESEND_FROM. Redis is required: with no Redis, sign-in answers 503.
- Access rules (Dec 2026): every route that keeps a person's data identifies the caller with `api/_caller.ts` (signed-in cookie, and the wallet named must be on that account). `x-wallet-address`, `x-owner-email` and forged bearer tokens are no longer identities. Cards setup, bank payouts, invoices, payment requests, profile, tickets, referrals and activity all follow it. Still open: see docs/security-review.md (Not fixed). Env: `CRON_SECRET` (recurring job and push scan refuse without it), `ADMIN_SESSION_SECRET` (admin token signing; falls back to AUTH_SECRET), `ENABLE_APPKIT_ROUTES=1` (Railway swap and bridge, off by default).

## Brand (23 Dec 2026)
- The name is written "Nαn" (Greek alpha) everywhere people read it: screens, emails, push notices, receipts, cards, FAQ, legal, the AI assistant and PDFs (the alpha is drawn with the built-in Symbol font in `src/lib/pdf-lite.ts`). Use `BRAND` / `BRAND_FONT` from `src/lib/brand.ts` or `<Wordmark />`; the wordmark font is Manrope (it has Greek letters, DM Sans does not).
- Left as plain "NAN" on purpose: reference codes (`NAN-000012`, `NAN-PR-…`) so they can be typed and matched, text sent to Proxim or banks (narrations, descriptions), and the message a wallet signs.

## Login paths checked against Circle's docs (23 Dec 2026)
- Passkey (Circle modular wallets): `toPasskeyTransport` + `toWebAuthnCredential` (Register/Login) + `toModularTransport(<client url>/arc)` + `toCircleSmartAccount`. Checked live: the site's client key is accepted for `nanarc.xyz` only (not `www`; Vercel redirects www to the apex). The passkey username must be 5 to 50 characters from letters, digits and `_@.:+-` (it was failing before). Recovery: Settings > Account security > "Back up your passkey wallet" registers a recovery key (Circle `registerRecoveryAddress`); the phrase is shown once and never stored. Google on a passkey account recovers the Nαn account record only, never the wallet's money.
- Google (Circle user-controlled wallets): the same Circle steps as their guide (device token, `performLogin`, config restored after the redirect, initialize user, PIN challenge). Nαn adds a Google ID-token check first so the account has a verified email.
- Email code (Circle): unchanged Circle OTP flow; the server then checks the Circle session and sets the cookie.

## Fees (24 Dec 2026)
- One fee wallet: `src/lib/nan-wallet.ts` (`NAN_FEE_WALLET`, the owner and fee wallet of the escrow contract on Arc mainnet). `VITE_FEE_WALLET` / `FEE_WALLET` override it when they are valid addresses.
- Card fee 2% (creation and top-up) is enforced on the server (`api/_card-fee.ts`, used by `api/_proxim-customer.ts`): quote, pay on Arc, claim (the chain is read, one claim per transaction), spend (taken before the partner is called, once per attempt, given back if the partner refuses). `FEE_CARD_BPS` can change the rate but never switches it off. Tests: `tests/card-fee.test.ts`.
- Swap 0.3% and bridge 0.5% ride on App Kit `customFee`. On Circle wallets the server sets them (`api/wallet.ts`); on a browser wallet the browser builds the transaction, so that fee can be dropped by modified code (no server can stop that).
- Naira 0.6% (max N1,000) is Proxim `markupBps` set by the server (`api/_nan-fees.ts`). Receiving money in other currencies and converting it to USDC is free (no markup is sent on a conversion). Crypto transfers are free; only fiat is charged. The 3% on a payout in another currency, and the 0.6% on a naira payout paid from USDC or held naira at Proxim, are taken first by a transfer to NAN's account (`api/_nan-fee-first.ts`), then the payout is sent with no markup; a refused payout gives the fee back as credit. If Proxim refuses the markup the payment stops (never sent again without it): logged as FEE NOT APPLIED and counted in Redis (`nan:fees:markup_refused:<day>`). There is no off switch (`NAN_FEES` is ignored). Swap and bridge rates cannot be set to zero. A purchase is held back when the onramp fee cannot be checked.
- Escrow 1% is the contract's `FEE_BPS` constant, taken inside the contract. Agent payments go to the fee wallet. The 1% buy-USDC (onramp) fee is shown but cannot be taken from a Circle onramp delivery.


## Standing rule: the business account is not the personal account (24 Dec 2026)
Business and personal are two separate accounts on one NAN wallet (two Proxim customers, two PINs, two balances, two sets of cards and bank accounts). Every change from now on must keep them apart:
- Anything that shows or moves money reads the open workspace (`useAccountKind` / `getKind`) and shows only that account's data. Never add the personal wallet's balance, activity, cards, invoices, schedules or limits to a business screen, or the other way round.
- New records made in business are tagged (`workspace: 'business'`) and listed only in business. New server records carry `kind` and any counter (daily limit, rate limit, history) is keyed by it.
- A business payment leaves the business account with the business PIN (`net-withdraw`), one attempt id per payment. It never signs from the personal wallet, and nothing the server runs on a timer may spend from the business account (the PIN is never stored).
- Anything a screen cannot yet separate must be hidden in business rather than shown mixed, and listed in docs/personal-business-accounts.md.
- Add a test for every new thing that crosses the two accounts.

## Statements (25 Dec 2026)
- PDF statements are built by `src/lib/statement-pdf.ts` (layout) from `src/lib/statement-data.ts` (figures). Two layouts: "Personal statement" and "Business statement" (business name, activity strip, counterparty under each line, signature line). The Nαn logo is drawn as vector shapes (`src/lib/brand-logo.ts`, `Pdf.logo` in `src/lib/pdf-lite.ts`) as a faint watermark on every page.
- Figures: per currency, closing = balance at the END of the period (balance now minus what happened after), opening = closing minus the period's movement. Failed and pending records are left out. An account whose balance is unknown is named under the summary, never invented. The statement ignores the Source filter and the Agent Wallet spend log (a different balance), so its balances add up.
- "All accounts" now works: the wallet in USDC plus each bank account in its own currency.

## Quick sign-in on a trusted phone (25 Dec 2026)
- Returning email, Google and wallet users open Nαn again with this phone's own lock or a 4-digit PIN, not the whole sign-in, until they log out. Passkey accounts are unchanged (they open with their passkey).
- PIN: `api/_quick-signin.ts`. A random token in an HttpOnly cookie (`nan_trust`) plus the PIN (scrypt hash) on the server. Both must match. Five wrong PINs delete the trust. 90 days without use also ends it. Weak PINs (0000, 1234, 4321) are refused. Trust is limited to 5 phones per account.
- Phone lock: `api/_device-key.ts` (`signinOptions`, `checkSignin`) signs in with no session, for a key the server knows, used within 90 days.
- Log out (the store's `logout`) removes the PIN trust and the phone lock key on the server and on the phone. Locking (idle) keeps them. "Log out everywhere" removes every trusted phone.
- Sessions still last 7 days; a quick sign-in starts a new one. When the session has ended and this phone is set up, the app shows "Welcome back" (PIN or phone lock) instead of the login screen (`src/lib/session-restore.ts`, `src/components/AppLock.tsx`).
- After a normal sign-in, `src/components/QuickSigninOffer.tsx` offers phone lock or a PIN once ("Not now" is respected for 14 days). Settings > Security has a PIN switch.
- This opens the app only. Payments still need the Nαn payment PIN or the Circle PIN, and a Circle wallet session may still ask for its own sign-in when Circle's session has expired.
- Switch off: server `AUTH_QUICK_SIGNIN=off`, browser `VITE_QUICK_SIGNIN=off`.

## Users, emails and verification (admin)
- `api/_contacts.ts` keeps a contact record per wallet (`contact:<address>`): email, phone, name, country and identity-check status. Never an ID, BVN, NIN or date of birth. Filled when a person sends the global identity form (`global-kyc-submit`), when they open their identity status (`global-status` refreshes the status), and when they add their email (`attach-email`).
- Admin > Users (`/api/admin/users`) lists each person once (wallet and email twins are merged), with email, phone, name and verification (verified, waiting, rejected, not verified), plus counts. It also reads the naira checks in `api/_kyc.ts`. CSV export includes phone, name and verification.
- Accounts with no email (passkey, wallet) are asked once on Home to add one (6-digit code, optional phone), hidden for 3 days after "Not now". Settings > Security has an "Add email" link too. A passkey user's backup phrase prompts were not added: Google, email and passkey sign-in are the recovery path.
- Phone numbers are only known for people who sent an identity form or typed one when adding their email. They are not confirmed by SMS.

## Receipts
- One design for every receipt picture (`src/lib/receipt-image.ts`): no blue header, a tilted Nαn watermark, "Borderless payment" under the logo, a dashed tear line with notches, and a strip of bars drawn from the receipt's own reference. Wallet payments and naira payouts share it.
- `src/components/ui/ReceiptPanel.tsx` shows that picture on the page after a send (wallet send, send to bank) with Download, Share and Open (full screen), plus Copy hash and explorer link when there is a hash.

## Pay pages and logos
- Every public pay page (invoice, payment request, split, Nαn link, and the safe shop and checkout headers) uses `src/components/pay/PayParts.tsx`: a white top bar with the Nαn logo and "Borderless payment", a document card with a tilted Nαn watermark, the issuer's logo (or an initial), the amount, a dashed tear line, and a footer. No blue header block. The top bar leaves the top right free for the floating language button.
- A logo is added in Profile > Your logo. It is shrunk on the phone (`src/lib/logo.ts`), saved with the profile (`logoUrl`, checked by `api/_logo.ts`: small PNG, JPEG or WebP data only) and read from the owner's profile when a pay link opens, so it is not copied into every invoice. The same logo is drawn on receipts for money the person sent.

## Rule from the owner: business and personal money never mix
- Business funds only ever go to the business wallet (or stay in the business account at Proxim). They are never sent, suggested or offered to the personal wallet, and personal funds are never used for business.
- Anything that moves money (withdrawals, held-money moves, sweeps, top-ups) must pick its destination from the workspace that is open, never fall back to the other one.

- Account fees (the $1 opening fee and the monthly fee): ON. They were switched off for a while and the switch is kept in `api/_acct-fee-waiver.ts`: `ACCT_FEES_OFF_UNTIL` (an ISO time in the future) pauses them again until that time. `ACCT_OPEN_FEE_WAIVER_EMAILS` waives only the opening fee for listed verified emails. Card, swap, bridge and onramp fees are separate. Tests: `tests/acct-fee-waiver.test.ts`.

- Global naira account (NGN2 in the Accounts list, full verification) is paused: `'NGN'` is in `UNAVAILABLE_ACCOUNT_CURRENCIES` (`src/lib/account-currencies.ts`). The list shows "Temporarily unavailable", the setup card says so before any unlock step, the server refuses opening it before any fee, and the automatic African-account run skips it. The dedicated naira account (BVN/NIN) is separate and unaffected. To reopen, remove `'NGN'` from that list and redeploy. Tests: `tests/account-pause.test.ts`.

- Proxim busy rules (`api/_proxim.ts`): a 503 on `POST /global/accounts` waits at least `Retry-After` between tries (at most 2 retries, never more than 8s inside one request). `code: partner_rail_temporarily_unavailable` is never retried: the code and `Retry-After` are passed to the screen, which shows a countdown before Retry. Statements (`/statements?currency=X`) are asked for only for currencies `GET /global/accounts` lists as active (`statementCurrencies` in `api/_proxim-balance.ts`). Tests: `tests/proxim.test.ts`.

- Banking partner update (30 Dec 2026, Flutterwave / foreign accounts): the smallest card load (create or top-up) is now $5 (`CARD_MIN_USD` in `src/lib/card-limits.ts`), and held money is converted to USDC only from $5 up (`CONVERT_MIN_USD`). The sweep (`sweepHeld`) leaves a smaller balance held in its own currency (it still counts in the Unified balance), answers `below_minimum`, and is not retried until more money arrives. The unrelated rule that a withdrawal to a wallet is at least $1 (`WITHDRAW_MIN_USD`) is unchanged. Tests: `tests/proxim-customer.test.ts`, `tests/card-fee.test.ts`.

- Received-money fee (3%, 30 Dec 2026): a bank deposit in another currency is written down as owed (`recordOwedReceiveFee`, `nanfee:owed:<gid>:<ref>`) and nothing is charged at the deposit. `sweepHeld` converts held money (from $5 up), then takes owed fees from the USDC first (`collectOwedReceiveFees`, same `recv_<ref>` attempt id, so never twice), then monthly account fees, then sends the rest to the wallet. The fee is worked out at collection on the real rate. Not yet covered: money paid out straight from held fiat (the 3% payout fee still applies as before) and fee-first charges that convert only the fee amount (the partner now converts only $5 and over; watch for refusals). Shown to people in Terms (sections 6 and 6A) and next to account details with a toast on copy (`src/components/home/ReceiveFeeNote.tsx`). Tests: `tests/receive-fee.test.ts`, `tests/proxim-customer.test.ts`.
- Amount entry: `src/components/ui/AmountKeypad.tsx` (big amount, on-screen keypad, + − × ÷, Max) is used by the Send amount step in `WalletPage.tsx`. Continue waits while a calculation is pending.

- Add money (30 Dec 2026): Home's Add money opens `src/components/home/AddMoneyChooser.tsx`: the ways to top up drawn as Nαn cards (`MethodCard.tsx`: blue, white and black looks), swipe or tap the strip underneath, then Continue. Bank transfer, Receive crypto and the Nαn link go where they went before; Buy with card first opens a keypad amount page (`AmountKeypad`) and hands the amount to the card purchase page through `onrampPrefill`. Business shows Bank transfer, Move from personal and Receive crypto. The Agent Wallet still uses `AddMoneyOptions`.

- Proxim re-check (30 Dec 2026): see `docs/proxim-upgrade-dec30-2026.md`. New: `pendingConversions[]` and `pendingFiatToOnchainUsd` are read from the balance reply (`readPendingConversions`), convert replies carry `inReview` / `actionNeeded`, and Home lists held currencies with `src/components/home/GlobalBalances.tsx`. Tests: `tests/proxim.test.ts`.

- Add money uses the card chooser (`CardChooser`, slim cards with the Nαn pouch); Send money is a different screen on purpose (name field, recent people, list of other ways). Held currencies and the Unified balance breakdown live in the Accounts page (`UnifiedBreakdown`, `GlobalBalances` in `src/components/home/GlobalBalances.tsx`), not on Home.
- Withdraw to crypto (USDC to another network) now has its own view `withdraw-crypto`, opened from Send money: Nαn-blue page with a white sheet, round keys and a slide-to-withdraw button (`WithdrawCrypto.tsx`, `SwipeToConfirm.tsx`); the PIN is asked in a sheet after the slide.
- Receiving-bank fees and why money is not credited: `src/lib/inbound-fees.ts`, `src/lib/credit-reasons.ts`, `CreditStatus.tsx` on Accounts; an absorbed deposit (`status: fee_absorbed`) is recorded and pushed as 'was not credited'.

- Backend review (1 Jan 2027): see `docs/backend-integration-review-jan2027.md`. Proxim webhooks are now verified with `X-Proxim-Signature-V2` (timestamp + body, 5 minute window, every attempt) on both Vercel and Express (same `handleProximWebhook`); set `PROXIM_WEBHOOK_REQUIRE_V2=1` to refuse the legacy signature. The sweep cron needs `CRON_SECRET`. Agent Wallet bridging uses the CCTP V2 seven-argument `depositForBurn`. Open items are listed in that doc.

## Business account front page (1 Jan 2027)
- The business account page (`BusinessAccountPage`) now opens on an overview (`src/components/business/`): company name and check status, business balance, a "Get your business ready" checklist (`src/lib/business-checklist.ts`, tests in `tests/business-checklist.test.ts`), a grid of business tools (invoices, payment links, payroll, recurring, customers, reports, cards, pay a bank, send abroad, exchange, statements, Sell safely), the business wallet address to receive into, and recent business activity. Bank accounts (`GlobalAccounts`) follow underneath.
- Tools opened from this page keep the business workspace open (they do not fall back to personal). Tools that need the partner's bank rails are disabled until the company check is approved.
