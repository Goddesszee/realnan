# Proxim integration review (read-only), January 2027

Scope: the Proxim Developer API integration in the backend of `/home/user/app` (Vercel `api/*.ts` with dispatchers `api/misc.ts` and `api/community.ts`, plus the Express twin `server/index.ts` and `server/proxim.ts`).
Method: read-only. No source file was edited, `.env` was not read, and no install, test or tsc was run. The only file created is this one.

Docs used (fetched live with `curl -sL` during this review; all reachable):
`https://proximfi.xyz/llms.txt`, `/developer/docs/full.md`, `/developer/docs/wallets.md`, `/developer/docs/naira.md`, `/developer/docs/global.md`, `/developer/docs/webhooks.md`, `/api/v1/docs`.
Copies were kept in `/tmp/pdocs`. Quotes below come from those copies.

Files read: `api/_proxim.ts`, `_proxim-customer.ts` (all chunks), `_proxim-offramp.ts`, `_proxim-onramp.ts`, `_proxim-admin.ts`, `_proxim-webhook.ts`, `_proxim-sweep-cron.ts`, `_proxim-refunds.ts`, `_proxim-card-events.ts`, `_proxim-device.ts`, `_proxim-risk.ts`, `_proxim-watch.ts`, `_proxim-fees.ts` (header and fetch only), `_fees-wallet.ts`, `_receive-fee.ts`, `_onramp-fee.ts`, `_card-fee.ts`, `_acct-fee-collect.ts`, `_acct-fees-cron.ts`, `_fee-ledger.ts`, `_nan-fee-first.ts`, `_nan-fees.ts`, `_fee-config.ts`, `_pay-card.ts`, `_caller.ts`, `_kyc.ts` (header), `misc.ts` routing, `community.ts` admin gate, `server/proxim.ts`, and the mount lines in `server/index.ts`.
`_proxim-balance.ts` and `_proxim-global.ts` make no Proxim calls of their own (they only shape replies), so they were skimmed for calls and found clean.

## Summary

| Severity | Count | Headline |
|---|---|---|
| Critical | 0 | No confirmed way for caller A to spend or read caller B's Proxim money, and no secret exposure found. |
| High | 2 | H1 webhook verification is legacy-only, with replay and dedupe controlled by unsigned headers. H2 the Express receiver runs none of the money side effects. |
| Medium | 8 | M1 to M8 |
| Low | 14 | L1 to L14 |
| Verified-OK | 17 | V1 to V17 |

| ID | Sev | Where | One line |
|---|---|---|---|
| H1 | High | `api/_proxim.ts:291`, `api/_proxim-webhook.ts:189-211`, `server/proxim.ts:119-145` | Only the legacy `X-Proxim-Signature` is checked. V2 (`t=..,v1=..`) and its 5-minute window are never verified, and freshness and dedupe depend on unsigned headers. |
| H2 | High | `server/proxim.ts:132-160` versus `api/_proxim-webhook.ts:227-246` | The Express receiver does no auto-sweep, receive fee, refund, card-event, naira-account, account-opening or push work. |
| M1 | Medium | `api/_proxim-webhook.ts:211-246` | Dedupe is keyed on a delivery id that changes on every retry, so retried deliveries redo every side effect. |
| M2 | Medium | `api/_proxim-webhook.ts:231-246`, `vercel.json` | After the 8.5s race the handler answers 200 for non-sweep events even if work is unfinished. `api/misc.ts` has no `maxDuration`. |
| M3 | Medium | `api/_proxim-offramp.ts:704,899`, `api/_proxim-offramp.ts:748-762` | NAN's fee is taken first and is only given back when Proxim refuses the payout synchronously. A later `payout.failed` keeps the fee. |
| M4 | Medium | `api/_proxim-customer.ts:1340` | On an owner-linked wallet the PIN is forwarded to Proxim with no NAN-side attempt counter or lockout. |
| M5 | Medium | `api/_proxim-customer.ts:1348` | A legacy wallet with no `pinHash` accepts any typed PIN and stores it as the PIN. |
| M6 | Medium (needs confirmation) | `api/_proxim-customer.ts:2454-2466`, `:2490` | `card-link` trusts a probe of `/global/cards/:id/transactions?userId=`. If Proxim falls back to the developer account for ids it cannot read, another customer's card id could be linked. |
| M7 | Medium | `api/_proxim-sweep-cron.ts:14-19`, `api/_nan-bot-scan.ts:16` | The crons fail open when `CRON_SECRET` is unset. Anyone could trigger `drainSweepQueue` and burn the shared 120 req/min Proxim rate limit. |
| M8 | Medium | `server/proxim.ts:59-86`, `server/index.ts:297` | The admin passthrough permits money-moving POSTs with arbitrary bodies behind one static secret, with no audit trail. |
