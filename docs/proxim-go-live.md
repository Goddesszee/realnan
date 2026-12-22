# Proxim go-live checklist

What NAN uses from Proxim, and what must be set before real money moves.

## What is wired
- Add money with naira: one-time bank account, USDC arrives in the wallet (`/api/proxim-onramp`).
- Send to bank: Proxim bank payout, paid with a USDC transfer on Arc (`/api/naira-ramp`).
- Cards and accounts: card wallet, virtual USD cards, naira account, USD/GBP/EUR/CAD/AED accounts (`/api/proxim-customer`).
- Send abroad: bank and mobile-money payouts in every currency Proxim supports (`global/corridors`, quote, PIN-confirmed payout, status), paid from the person's Proxim wallet (`payout-*` actions in `/api/proxim-customer`).
- Other networks: deposit addresses for Base, Arbitrum, Ethereum, Optimism, Polygon, Avalanche and Solana, and withdrawals to those networks (`net-*` actions in `/api/proxim-customer`). Money lands in, and leaves from, the person's Proxim wallet.
- Webhook receiver with signature check (`/api/proxim/webhook`) and the admin Proxim tab (`/api/admin/proxim`).
- All of it runs inside the existing 12 Vercel functions (`api/misc.ts`, `api/community.ts`). Adding a new file under `api/` that does not start with `_` would break the Hobby plan limit.

## Check the connection any time
`bun run proxim:check` is read-only. It reports whether the key is set and whether it is a test or live key, that Redis is configured, and that Proxim answers for rates, banks, currencies and webhooks. Add `--ping` to send a test webhook. Run it once with the sandbox key now, and again with the live key before you announce. Going live is only a key swap: test or live mode is read from the `prx_test_` or `prx_live_` prefix, so no code or flag changes.

## Before going live
1. Proxim portal, live key (`prx_live_`): scopes `onramp`, `offramp`, `wallets`, `virtual_cards`, `global_payouts` (add `checkout`, `invoices` only if you use them).
2. Webhook URL on that key: `https://nanarc.xyz/api/proxim/webhook`.
3. Vercel (Production) environment variables:
   - `PROXIM_API_KEY` = the live key. Never in the repo or in chat. Keep `prx_test_` for Preview.
   - Redis (`KV_REST_API_URL` and `KV_REST_API_TOKEN`, or the Upstash names). Orders, card access and webhook events need it.
   - `ADMIN_*` secrets you already use for the admin dashboard.
   - Optional limits: `RAMP_MIN_NGN`, `RAMP_MAX_USDC`, `RAMP_DAILY_USDC`, `RAMP_QUOTE_MINUTES`, `PROXIM_ONRAMP_MIN_NGN`, `PROXIM_ONRAMP_MAX_NGN`, `PROXIM_MIN_USDC`.
   - Leave `VITE_NAIRA_RAMP` unset (on) or set `off` to hide the naira screens.
4. Check the key's markup in the portal (charged on every payout and add-money order).
5. Redeploy, then run the live tests below with small amounts.

## Live tests (Proxim's sandbox accepts anything, so only these prove it)
- Add money: ₦1,000 to a real bank transfer. Check the status reaches Paid and USDC lands on Arc.
- Send to bank: about 5 USDC to your own account, once per login type (browser wallet, passkey, email/Google, Agent Wallet). Check the funding address is on Arc, the order reaches Paid and the bank credit matches the quote after fees.
- Cards: set a PIN, create a $1 to $5 card, show details, freeze, top up, close.
- Accounts: naira BVN/NIN check and account number; global identity check and which currencies Proxim actually issues.
- Send abroad: send the smallest amount Proxim allows to your own account in one currency (for example GBP), after the identity check is approved and the payout wallet is topped up. Check the quote total matches what is debited, and that the status reaches Delivered.
- Other networks: deposit about 1 USDC to the EVM address from another chain and press "I sent it, check now"; withdraw 1 USDC to your own address on one CCTP chain. The first Arc-to-Arc withdrawal also confirms Proxim's transfer request shape.
- Webhook: send the test ping from the admin Proxim tab. It must show 200.

## Known limits
- Status words are mapped cautiously (`phaseOf` in `api/_proxim-offramp.ts`); confirm the real ones on the first live order.
- Wallet addresses sent to the server are not signed (same as before). Fix before large volumes.
- Cards and accounts open on any device: a new device proves the wallet is yours (signed message, sign-in session or passkey) and gets its own code. Devices can be removed from the Cards page.
- Proxim's docs do not state the card network. The card shows a Mastercard mark: confirm it.
- Removing the app's identity check means payouts are not checked by NAN. Make sure Proxim's requirements cover your compliance setup.
