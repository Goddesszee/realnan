# Circle integration review (backend) — Jan 2027

Scope: read-only review of the Circle integration in `/home/user/app` (NAN on Arc mainnet). Production is Vercel `api/*.ts` (`misc.ts` / `community.ts` dispatchers); `server/index.ts` is the Railway/dev twin. No source file was edited, no secret or `.env` value was read, and no tests or typecheck were run.
Docs used (fetched live): developers.circle.com (`llms.txt`, wallets, CCTP, Gateway, App Kit, Dev-controlled transfer API) and docs.arc.io (`connect-to-arc`, contract addresses). SDK typings in `node_modules/@circle-fin/*` were also read.

**Not read in full** (so not covered): `api/community.ts` 500-1384, `server/index.ts` 766-1860 and 2800-3002 except where cited, `api/chat.ts`, `payments-data.ts`, `_proxim-*`, `_card-fee.ts`. Whether Railway serves real users, and whether env vars are set, is unknown and marked "needs confirmation".

## Summary

| Severity | Count | Headline |
|---|---|---|
| Critical | 0 | No unauthenticated fund-moving path confirmed |
| High | 2 | Agent-wallet CCTP burn uses the wrong (V1) `depositForBurn` signature; Express referral/rewards has no anti-Sybil gate and pays USDC |
| Medium | 9 | Express mock wallets/tx ungated; Express `circleTransfer` broken and non-durable claim; wrong chain-id default; agent paid-service flow broken (services served free); execute-service trusts client limits; bridge defaults; `walletId`+`blockchain` combo; advisory limits; no contract allowlist |
| Low | 10 | see below |
| Verified-OK | 14 | see below |

---

## High

### H1 — `bridge-burn` calls a CCTP V1 signature on the V2 TokenMessenger
- `api/agent-wallet.ts:954-961` (comment says "CCTP V2"). Target is `ARC_TOKEN_MESSENGER_V2 = 0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d` (line 34, address matches Circle docs for Arc, domain 26).
- It uses `abiFunctionSignature: 'depositForBurn(uint256,uint32,bytes32,address)'` with 4 params.
- Evidence: Circle's current CCTP V2 TokenMessengerV2 interface is `depositForBurn(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold)`. The 4-arg form does not exist on V2, so the challenge will fail or revert.
- Impact: every Agent Wallet bridge fails at step 2. Step 1 (`approve`, lines 906-916) has already granted allowance to TokenMessengerV2, and a spend reservation stays until it expires.
- Fix: use the 7-arg signature. Pass `destinationCaller = 0x00…00`, `maxFee` (a small number of USDC units; Arc has no Fast Transfer per the docs, so use standard finality `minFinalityThreshold = 2000`), and the same `burnToken`. Alternatively route bridging through `ucw-bridge-stream` in `wallet.ts` (App Kit).

### H2 — Express referral/rewards: no qualification check, pays real USDC (needs confirmation that Railway serves real users)
- `server/index.ts:1811-1840` (`/api/referral/use`), `1854-1861` (balance), `1867-1969` (claim).
- One `referral/use` per *wallet* increments the referrer's `uses`; `REWARD_PER_REFERRAL = 1` USDC (line 1852). There is no on-chain transfer threshold. The Vercel version (`api/misc.ts`, `REFERRAL_MIN_TX_USD` default 100, `REFERRAL_REWARD_USD`) does qualify referrals on-chain.
- Any person who can create accounts cheaply (email/Google) can refer their own new wallets and claim 1 USDC each from the rewards wallet (`REWARDS_PRIVATE_KEY`, line 1887/1942).
- Fix: port the Vercel qualification (verify a qualifying on-chain tx through `_txverify.ts`) or disable `/api/referral/use` + `/api/rewards/claim` on Express when `VERCEL` is unset; or return 410 in production.

---

## Medium

### M1 — Express mock wallets / fake balances / fake tx ids are not gated by environment
- `server/index.ts:690-698` `/api/circle-wallets getWallet` returns `USDC 100.00` when `CIRCLE_ENTITY_SECRET` is missing or when the Circle call throws (line 686 logs "using mock").
- `735-746` `transfer` returns `mock-tx-…` and logs a *confirmed* activity record.
- `449-452` `/api/otp verify` assigns `deterministicAddress(email)` and a fake `wallet-…` id.
- `477-480` device-token returns `mock-dt-…` when no key.
- The startup guard (lines 233-249) only runs when `NODE_ENV==='production'`, and checks only "some Circle key" — not `CIRCLE_ENTITY_SECRET`. The line-439 check likewise only tests for a key.
- Caveat: `src/lib/nan.ts` (the only client of `/api/circle-wallets`) is not imported by any component I found, so the UI likely never reaches it. Needs confirmation. The routes are still live to anyone who completes the Express OTP.
- Fix: in those handlers return 503 when `NODE_ENV==='production'` or when `!entitySecret`; better, delete the mock branches and the legacy `/api/otp` + `/api/circle-wallets` routes.

### M2 — Express `circleTransfer` (developer-controlled) is broken and the claim ledger is not durable
- `server/index.ts:1056-1083`:
  - `idempotencyKey: genToken(16)` (line 1079) is 32 hex chars with no dashes. Circle's API requires a UUID v4 (Create transfer schema: "Universally unique identifier (UUID v4) idempotency key"). Expect a 400, so the Circle-wallet rewards path and `/api/circle-wallets transfer` fail.
  - Fake id fallback `response.data?.id ?? genToken(8)` (line 1082).
  - Hard-coded `tokenId 'f26e2fc3-…'` for both branches (1073-1075), labelled "Arc USDC". Not verified against Circle's token list — needs confirmation. The safer form is `tokenAddress` + `blockchain: 'ARC'`.
- `1958`: the Circle transaction **id** is returned to the client as `txHash`. It is not an on-chain hash, so explorer links will be wrong.
- `1961-1963`: the claim is marked paid right after `createTransaction` returns (not after the tx reaches COMPLETE).
- `1946-1950`: on the personal-key path, if `waitForTransactionReceipt` throws after the tx was broadcast, the catch (1965) returns 500 but the claim is not recorded. The user can claim again and be paid twice.
- The lock `claimingNow` (1865) is per process, and the ledger is a debounced file write (1963). A crash or a second instance double-pays.
- Fix: use `randomUUID()`; record a `pending` claim (with the amount) before sending; mark it settled after the receipt / after polling the Circle tx; return the real hash; drop the `genToken` fallback.

### M3 — Wrong chain-id default and inconsistent RPC-proxy key on the Express rewards claim
- `server/index.ts:1935` `ARC_MAINNET_CHAIN_ID ?? 1478`. Arc mainnet is **5042** (docs.arc.io connect-to-arc; `src/onchain-facts.ts`; `api/_txverify.ts:10`; `server/index.ts:2321`). If the env var is unset, viem signs with the wrong chain id and the node rejects the tx.
- `1920-1921` builds the proxy URL with the chain key `Arc_Mainnet`; `_txverify.ts` and `server/index.ts:2877-2878` use `5042`. Only one can match the provisioned proxy — needs confirmation.
- Fix: default to `5042`; share one `arcRpcUrl()` helper (`api/_txverify.ts`). `misc.ts` referral code also builds its own RPC URL and bypasses the proxy (`ARC_RPC_URL` → `rpc.mainnet.arc.io`).

### M4 — Agent paid services are delivered without payment; Path A is dead code
- `api/agent-execute.ts:443-444, 467-468`: `executeNanopayment` result is never used to gate the answer; line 516 returns `result` regardless of `nanopayment.paid`. Callers can use Perplexity/OpenAI (NAN's keys) for free, limited to 30 calls per 10 min per user (line 259).
- Path B (`123-131`) posts `action:'spend'` to `/api/agent-wallet` with no cookie and no `x-user-token`, so `agent-wallet.ts:979` returns 401 every time. Even with a token, `spend` only returns a PIN challenge, so it could not complete server-side.
- Path A (`65-110`): `require()` inside an ES module (`package.json "type":"module"`, line 67) throws `ReferenceError`, swallowed at 112. Separately, `BatchEvmScheme` in `@circle-fin/x402-batching` has no `pay()` method (it exposes `createPaymentPayload`), so line 109 cannot work. It also signs with one server-wide wallet (`AGENT_WALLET_ID`, lines 52-53) rather than the user's wallet, so if it worked it would spend shared funds.
- Fix: decide the model. Either charge from the user's Agent Wallet through a PIN challenge before answering, or use x402 properly through the Gateway client and only run the service on verified payment; otherwise make these services free on purpose and remove the payment code.

### M5 — `execute-service` trusts client-supplied limits and confirmation; internal call cannot authenticate
- `api/agent-wallet.ts:667-670, 705`: `dailyLimit`, `perServiceLimit`, `requireApproval`, `requireApprovalAbove`, `confirmed` come from the request body. The stored policy is used only inside `reserveSpend` (lines 689-696 still pass client `dLimit`/`perSvc`; it does not read `getStoredLimits`). The per-service check (674) and the approval gate (706) are client-controlled, and `cost_usdc` is 0 if the card lookup fails (672/679 skip).
- `734-739`: the internal `fetch` to `/api/agent-execute` carries no cookie, so `agent-execute.ts:255-258` answers 401 ("Service returned HTTP 401"). The action is effectively broken in production.
- `726-728`: `baseUrl` is built from the request `Host` header with no validation (`agent-execute.ts:268-269` does validate it).
- Fix: load limits with `getStoredLimits(agentWalletId)`; compute `confirmed` from a server-issued reservation; call the service as a function (import the handler) instead of an HTTP self-call.

### M6 — Agent bridge step 1 defaults and recipient handling
- `api/agent-wallet.ts:879-881`: an unknown `toChain` silently becomes domain 6 (Base); `parseInt(destinationDomain)` can be `NaN`.
- `894-896`: `recipientAddress` is not validated as `0x`+40 hex before padding to bytes32; the default recipient is the Agent Wallet's own (SCA) address on the *destination* chain. Whether that address is controlled on another chain is needs-confirmation; if not, minted USDC is stranded.
- `936-961` (`bridge-burn`): `destDomain` and `recipientBytes32` are client-supplied again and not bound to the reservation made at step 1 (only the amount is checked).
- Fix: allowlist `toChain` and reject unknown; validate the address; store `{destDomain, recipient, amount}` with the reservation and read them back in step 2.

### M7 — `walletId` and `blockchain` passed together to contract-execution challenges (needs confirmation)
- `api/agent-wallet.ts:909-911` and `957-959` pass `walletId` **and** `blockchain`. The SDK types (`CreateContractExecutionTransactionInput`) and docs say `walletId` is mutually exclusive with `walletAddress + blockchain`; `api/wallet.ts:352-365` documents and follows the rule. If Circle rejects the combination, steps 1 and 2 of the agent bridge fail with a 400 even after H1 is fixed.
- Fix: drop `blockchain` when `walletId` is given.

### M8 — Spending limits are advisory, and fail open
- Limits are enforced only inside `agent-wallet.ts` (`guardAgentSpend`, 347-361). `api/wallet.ts` `create-transfer` (322-343), `create-contract-exec` (346-382) and `ucw-bridge-stream` accept the agent walletId with no guard, so the limits can be bypassed (the user's own PIN is still required).
- `spending-guard.ts:278-280` allows every spend when Redis is missing; `agent-wallet.ts:337, 356` use `ZERO_POLICY` (0 = no limit) when no limits are stored, so a new Agent Wallet is unlimited until limits are saved.
- Fix: default policy with conservative caps; fail closed (503) when Redis is unavailable for `agent`-tagged wallets; refuse `refId:'agent'` wallets in `wallet.ts` transfer actions, or run the same guard there.

### M9 — `create-contract-exec` accepts any contract, signature and parameters
- `api/wallet.ts:346-382` (and Express `server/index.ts:598-618`). The user's PIN is always required, but Circle's PIN dialog does not show the call details, so a compromised front end (XSS, dependency) could prompt a blind `approve(attacker, max)`. `JSON.parse(abiParameters)` (line 370) errors surface as a 500.
- Fix: allowlist `(contractAddress, abiFunctionSignature)` pairs actually used by the app (USDC `approve`/`transfer` to known spenders, escrow, name registry, CCTP messenger) and return 400 otherwise; validate the parsed params.

---

## Low

- **L1** `api/wallet.ts:138-143` writes `session:<userToken>` for 7 days (the Circle token lasts about 60 minutes); `api/community.ts:108-111` then accepts `Bearer <userToken>` as a *verified* identity (email = wallet address). Not an impersonation path (the holder can only get their own identity), but it extends a leaked token's usefulness. Use a 1 h TTL or remove the fallback once cookie sessions cover all callers.
- **L2** `api/wallet.ts:196` rate limits `request-otp` by raw `x-forwarded-for`; use `clientIpOf` from `_caller.ts` like other routes. Counter is not atomic (read-then-write).
- **L3** `api/circle-services.ts:214` trusts the body `appUserId` (`appUserId ?? destinationAddress`), while `api/onramp-session.ts:54` uses `who.uid`. Use the caller's uid in both; the two onramp code paths are duplicated — keep one.
- **L4** Cron fail-open: `api/_proxim-sweep-cron.ts:14-20` runs the sweep for anyone when `CRON_SECRET` is unset. The other crons (`_circle-keepalive.ts:96`, `_acct-fees-cron.ts:55`, `misc.ts` push-scan, `cron-recurring.ts:52`) correctly return 503 when unset and compare timing-safely. Stale comments: `misc.ts:575-577` mentions `?secret=`, `cron-recurring.ts:16` says "allow if unset" (the code refuses).
- **L5** Gateway proxy: Vercel `misc.ts:224-257` is authenticated, rate-limited and validates `transferId`; Express `server/index.ts:2671-2735` has no rate limit and does not validate `transferId` (line 2701, path injection on the Circle host), and neither has fetch timeouts. Express offers `gateway-estimate`, Vercel does not (feature skew).
- **L6** Key selection differs: Vercel uses `_circle-key.ts` (LIVE preferred, TEST throws on mainnet). Express routes read env vars directly in three different orders (`server/index.ts:477, 499, 520, 546` user→dev; `569-571` user→API→dev; `675`/`1888`/`2114` dev→API) with no LIVE/TEST check. Onramp key: `CIRCLE_STABLECOIN_KIT_API_KEY ?? ONRAMP_API_KEY ?? CIRCLE_API_KEY`, read at module load (`circle-services.ts:53-55`, `server/index.ts:2544`), so a key change needs a cold start. Use `requireCircleKey()` everywhere.
- **L7** Express App Kit swap/bridge (`server/index.ts:2123-2216`, off unless `ENABLE_APPKIT_ROUTES=1`): uses the *developer-controlled* adapter, so it can only sign for server-held wallets, not the user's UCW wallet. It answers before the swap/bridge runs (fire-and-forget, 2162-2165, 2196-2210), which a serverless runtime would freeze. `amount: parsed.toFixed(2)` truncates sub-cent amounts. `swap` omits the `apiKey` config (`wallet.ts:43-45` sets it). Keep disabled.
- **L8** `src/lib/swap-key.ts:7` reads `VITE_KIT_KEY` into the browser bundle. Needs confirmation that it is a domain-restricted kit key and not the Standard API key / `KIT_KEY` used server-side.
- **L9** `src/lib/agent-exec.ts:173` still calls the legacy `ucw-bridge-start` (`wallet.ts:644`), which is documented as broken; agent bridge calls from chat use it.
- **L10** `api/wallet.ts` `create-transfer` / `create-contract-exec` do not pass an `idempotencyKey`, so the SDK generates a new UUID per call and a client retry creates a second challenge (each still needs a PIN, so no silent double spend). Accept a client-supplied request id and pass it through. Also: comments claim a 60 s maxDuration for swap/bridge but `vercel.json` sets 300 for `api/wallet.ts`. `_faucet.ts` is an unreferenced testnet leftover (CORS `*`). `agent-registry.ts` keeps per-instance in-memory state and overwrites the whole Redis snapshot (`saveToRedis`), has fake seed stats, and lists `'arc'` twice.

---

## Verified-OK

1. **Arc constants.** Chain id 5042 (testnet 5042002), RPC `https://rpc.mainnet.arc.io`, explorer `https://explorer.arc.io` match docs.arc.io in `_txverify.ts`, `src/onchain-facts.ts`, `server/index.ts:2321`. USDC `0x3600…0000` is used as the 6-decimal ERC-20 in `_txverify.ts` and `agent-wallet.ts` (`amountMicro = amount*1e6`), while the native gas unit is declared with 18 decimals (`_proxim-device.ts:57`, `server/index.ts:1938, 2336`). Circle API amounts are human-readable strings, so no unit confusion in `createTransaction`. Empty `tokenAddress` = native USDC on Arc (`BridgePage.tsx`, `useCircleTransaction.ts`).
2. **Key guard.** `_circle-key.ts` prefers a LIVE key and throws on a TEST key; `GET /api/wallet?action=health` reports only kind/env name, never the key (`wallet.ts:108-109`).
3. **Wallet types.** Arc supports EOA and SCA for both user- and developer-controlled wallets (Circle supported-blockchains); `initialize` (SCA on `ARC`), `ucw-create-wallet`/business wallet (EOA) are valid.
4. **UCW calls.** Device token, email OTP, `createTransaction` with `feeLevel: 'MEDIUM'`, `createUserTransactionContractExecutionChallenge`, `refresh-session` and 155104 handling match the SDK/docs. Circle enforces the userToken, and every fund move needs a PIN challenge executed on the user's device, so a stolen `walletId` alone cannot move funds.
5. **App Kit fees.** `customFee` shapes match the SDK: swap `{ percentageBps, recipientAddress }`; bridge absolute `{ value, recipientAddress }` (`wallet.ts`, `_fee-config.ts`, `server/index.ts:2143, 2207`). Note (informational): Circle keeps 10% of any custom fee, so NAN nets 90% of the configured 0.3% / 0.5%.
6. **Onramp.** `createSession` params (`appUserId`, `destinationAddress`, `destinationChain`, `amount`, `assets`), mainnet defaults (`api.circle.com`, `onramp.arc.io`, `referrerDomain`) are consistent; the caller must own `destinationAddress`, 20/h rate limit, 1 % fee gate, `Cache-Control: no-store`, sanitized error message in `pay-card`.
7. **CCTP.** TokenMessengerV2 `0x28b5…cf5d` and domain 26 match Circle's docs; domain table in `agent-wallet.ts` matches. (Only the function signature is wrong — H1.)
8. **Gateway.** Base URL `https://gateway-api.circle.com/v1` and the Arc Gateway addresses in `src/onchain-facts.ts` match the Gateway contract-address docs; Vercel proxy is signed-in only, 120 req/600 s, with `transferId` regex.
9. **Cron/webhook auth.** keepalive, acct-fees, push-scan, recurring are fail-closed and use `timingSafeEqual`; `vercel.json` crons hit `/api/misc?route=…` GET with Vercel's bearer secret.
10. **Admin.** Login rate limit 5/15 min + sha256 `timingSafeEqual`; `admin/fees/withdraw` pays only `feeWalletAddress()`, needs the PIN, 6/h limit, capped to tracked fees, 10-minute idempotency bucket; `admin/fees/convert` 10/h.
11. **Session resolution.** `community.ts resolveSession` prefers the verified cookie and refuses unsigned/decoded tokens.
12. **Agent limits ownership.** `limits-get/set`, `status`, `guardAgentSpend`, and `bridge-burn` verify the wallet belongs to the Circle user via `listWallets({userToken})`; burn requires a matching, single-use reservation (`burnuse:` NX key).
13. **Express wallet guard.** Express routes that act on a wallet (payment requests, invoices, push, rewards, onramp, pay-details, App Kit) go through `walletGuard` (cookie session + wallet ownership); `/api/rewards/claim` is behind `walletGuard(anyWallet)`.
14. **No mock fallback on Vercel.** None of the `api/*.ts` Circle handlers I read returns fake balances, wallets or tx ids; they return 503 or the Circle error. The mock behaviour is confined to `server/index.ts` (M1) and `agent-registry.ts` seed stats.

## Suggested fix order
1. H1 (7-arg `depositForBurn`) together with M7 (drop `blockchain` beside `walletId`) and M6.
2. H2 / M2 / M3 — either retire the Express rewards + referral + circle-wallets routes or port the Vercel logic; set `ARC_MAINNET_CHAIN_ID` default 5042.
3. M4 / M5 — decide the paid-service model; stop self-HTTP calls.
4. M1, M8, M9, then the Low items.
