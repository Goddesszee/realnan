# Backend, Circle and Proxim review (1 Jan 2027)

Checked: Proxim integration against Proxim's current docs (llms.txt, full.md, webhooks.md, OpenAPI), Circle integration against Circle and Arc docs, and the backend (`server/`, `api/`). Baseline before changes: 736 unit tests, 145 contract tests, lint and typecheck all passed.

## Fixed in this pass

| # | Area | Problem | Fix |
|---|---|---|---|
| 1 | Proxim webhook | Only the legacy body-only signature was checked. A captured delivery could be replayed by sending `X-Proxim-Attempt: 2`. | `verifyProximWebhookV2` checks `X-Proxim-Signature-V2` (`t=...,v1=HMAC(t.body)`), rejects timestamps more than 5 minutes off on every attempt. Legacy stays as a fallback only when V2 is absent; set `PROXIM_WEBHOOK_REQUIRE_V2=1` to refuse it. (`api/_proxim.ts`, `api/_proxim-webhook.ts`) |
| 2 | Express server | The Express webhook only recorded events. The 3% receive fee, sweeps, refunds, card and push handling never ran there. | Express now mounts the same `handleProximWebhook` as Vercel. (`server/index.ts`) |
| 3 | Naira-account payout | A `202 bridge_settling` after the fee was taken did not credit the fee back or release the attempt, so a retry charged twice. | Fee credited back and attempt released on `bridge_settling`, same as the custodial payout. (`api/_proxim-offramp.ts`) |
| 4 | Sweep cron | Ran for anyone when `CRON_SECRET` was unset. | Fails closed (503) without the secret. (`api/_proxim-sweep-cron.ts`) |
| 5 | Agent wallet bridge | `bridge-burn` called the 4-argument CCTP V1 `depositForBurn` on TokenMessengerV2 (reverts). It also sent `walletId` together with `blockchain` (Circle rejects that), accepted any destination domain and defaulted an unknown chain to Base. | 7-argument V2 call (same as `PaywellEscrow`), `blockchain` removed next to `walletId`, destination domain allow-list, no silent default, address and amount format checks. (`api/agent-wallet.ts`) |
| 6 | Activity feed | `tx-track` let anyone who could point at a real transaction write their own text into another wallet's history. | Only the wallet's signed-in owner writes to its feed. Other reporters still count toward the ledger. (`api/community.ts`) |
| 7 | Express rewards | Default chain id was 1478; Arc mainnet is 5042. | Default 5042. (`server/index.ts`) |
| 8 | Express | No `trust proxy`, so every visitor behind Railway shared one rate-limit bucket. | `app.set('trust proxy', 1)`. (`server/index.ts`) |
| 9 | Wallet config | viem's Arc chain has no RPC or explorer, so a wallet asked to add Arc had nothing to connect to. | RPC `https://rpc.mainnet.arc.io` and the Arc explorer added. (`src/config.ts`) |
| 10 | Proxim errors | `423 pin_locked` reached customers as a raw code, and `daily_spend_cap_exceeded` was shown as "busy, try again in a moment". | Mapped to the PIN-locked message and a "paused for today" message (owner is alerted). (`api/_proxim-customer.ts`) |

New tests: `tests/proxim-webhook-v2.test.ts`, plus a V2 case in `tests/proxim-upgrade.test.ts`.

## Verified correct (no change)

- Proxim: Bearer auth and base URL, key server-side only, `Idempotency-Key` on money-moving POSTs (8 to 128 characters, bound to the body), 202/401/403/409/422/429/503 handling, fee-first flow with credit-back, PINs hashed with scrypt and never logged, customer routes need session + device token + wallet ownership, USDC amounts validated to 6 decimals.
- Circle: Circle API key and entity secret read only from `process.env`; LIVE key required on mainnet; Arc chain 5042, USDC `0x3600...0000` (6 decimals) and native 18-decimal conversion; swap 0.3% and bridge 0.5% fees set by the server; on-chain payment verification checks status, token, recipient and amount and blocks replayed hashes; onramp session parameters; escrow contract and `api/_escrow.ts` agree on status order and the V2 `depositForBurn` call.

## Still open (needs your decision or a live test)

1. Proxim `markupBps` is not listed in the OpenAPI for `/onramp/bank-transfer`, `/payouts/naira` and `/naira/virtual-account/withdraw`. Run one small live order on each and compare the settled amount; if Proxim ignores it, use the fee-first transfer as on other payouts. Until then the recorded fee may be higher than what was earned.
2. Retry dedupe relies on `X-Proxim-Delivery`, but Proxim gives retries a fresh id. Receive-fee and refund effects are also keyed by `reference`, so money is safe; pushes could repeat. The seen-check is get-then-set (not atomic).
3. Idempotency keys for the held-money settle transfer (`settle_nan_<uid>_<cents>_<5 min>`) and the fee-wallet withdrawals reuse a key for a second deposit of the same amount within the window. The transfer is replayed instead of sent, so that money waits for the next sweep. Include a nonce and check `Idempotency-Replayed`.
4. Push alerts and arrival checks read only the USDC contract log. A plain native-USDC send on Arc emits a system log instead, so those sends are missed (`api/_pushscan.ts`, `api/_txverify.ts`). `push-scan` also has no scheduled run and skips blocks after a long gap.
5. The auth seal key and admin tokens fall back to the Circle API key when `AUTH_SECRET` is unset. Set `AUTH_SECRET` in production.
6. Agent spending limits are advisory: the guard allows everything when Redis is down, Circle-wallet transfer actions bypass it, and `create-contract-exec` accepts any contract.
7. Onramp fee (1%) is honour-system: it is only recorded when the browser reports the deposit.
8. Recurring payments (`api/cron-recurring.ts`) are not scheduled and never store a user token, so they cannot run. Remove or finish.
9. Referral rewards can be farmed with one $100 moved between wallets (payouts are admin-approved). Counters are read-modify-write.
10. `circle-services.ts` answers `USDC 0.00` when Circle fails instead of an error. `_escrow.ts` ABI lacks `disputedAt`. The escrow uses single-step `Ownable` (use `Ownable2Step` on the next deploy).
11. Not testable here: the sandbox has no Proxim or Circle live keys, so no call was made to either service. Run the go-live checklist in `docs/proxim-go-live.md` with small amounts.
