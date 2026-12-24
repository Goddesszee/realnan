# Nαn frontend review (December 2026)

Scope: `src/` (React 18, Vite, wagmi, Circle SDKs), `index.html`, `public/manifest.json`, `public/sw.js`, `vite.config.ts`, `vercel.json`.
Method: read-only static review. No source files were edited. `.env` was not read. Nothing was run (no typecheck, lint, tests or runtime checks), so every finding is from reading code. Findings that depend on server or Circle behaviour I could not see are marked **[UNVERIFIED]**.

Coverage notes. I read in full: `App.tsx`, `store/appStore.ts` (persist, logout), `lib/app-lock.ts`, `lib/session-restore.ts`, `components/CirclePasskeyLogin.tsx`, `hooks/useCircleTransaction.ts`, the Send flow in `WalletPage.tsx`, the Gateway Deposit and Transfer tabs, the Bridge handler and UI, `SwapPage.tsx`, `SendToBank.tsx`, `SendAbroadPage.tsx`, the KYC gates, `useEscrow.ts`, and the polling hooks. I only grepped or skimmed `AgentPage`, `AgentWalletExperience`, `InvoicePage`, `RecurringPage`, `BatchPayrollPage`, `TradePage`, `NanNamePage` and `OnrampPage`. Those are not covered.

Line numbers marked `~` or given as ranges are approximate (taken from a read-through, not re-checked one by one). Severity counts and the ranked top 10 are at the end.

---

## 1. Money-path correctness

### F-01 [High] Gateway transfer for email/Google and passkey users mints to the Arc address on the destination chain **[UNVERIFIED: depends on how Circle derives addresses across chains]**
- File: `src/components/pages/GatewayPage.tsx:1216-1218` (`CircleTransferTab`: `destinationRecipient`, `sourceDepositor` and `sourceSigner` are all `toBytes32(address)`).
- What is wrong: for a Circle SCA user the destination recipient is the Arc wallet address, on any destination chain (default Base, `:1195`). `BridgePage.tsx` (~`:935-975`) takes the opposite approach. It states that Circle creates one wallet per blockchain, so it finds or creates a wallet on the destination chain (PIN) and uses that address as `recipient`. `api/wallet.ts` creates SCA on Arc and EOA on other chains. Gateway does none of this.
- Impact: if the SCA address is not controlled on the destination chain, the minted USDC lands on an address the user cannot spend from. That is potential permanent loss. Browser wallet users are not affected, since their EOA is identical on every chain. This is also a user-type inconsistency between Bridge and Gateway.
- Fix: reuse Bridge's per-chain wallet resolution (list wallets by `blockchain`, create on demand) for the Circle tab. As a short-term guard, hide or disable non-Arc destinations for email/Google users. Show the destination address on the review screen. Confirm with Circle whether SCA addresses are chain-stable before choosing the fix.

### F-02 [High] "Send to bank" can pay twice after a timeout or uncertain failure
- File: `src/components/ramp/SendToBank.tsx:263-305`, with `isNetworkBusy` at `:50-53`.
- What is wrong: `pay()` creates a new ramp order and then sends USDC. If the send throws after the transfer was actually broadcast, the catch block only protects against errors matching `rate limit|too many requests|HTTP request failed|rpc\.`. Anything else clears `nan_ramp_active`, returns to the review screen, and shows the message. Examples: `useCircleTransaction._poll` ends with "Transaction timed out. Check explorer for status", or the passkey bundler receipt wait fails. The next tap on Pay calls `createRampOrder` again, which makes a new order and a second USDC transfer.
- Impact: duplicate payout and loss of the user's funds to the payout wallet. The naira path has an `attemptId`. The USDC path has no idempotency at all.
- Fix: once a tx hash or Circle transaction id exists (or when the error is a timeout or poll failure), treat the outcome as unknown. Keep `created`, move to tracking, and show "do not pay again". Never create a second order for the same `attemptRef` until the first is final. Pass `attemptRef` to `createRampOrder` as an idempotency key.

### F-03 [High] Escrow (Safe sale / protected payments) is a dead end for passkey users, including sellers claiming funds
- Files: `src/hooks/useEscrow.ts:22` (`useCircle = !wagmiAddress && !!auth?.circleWalletAddress`) and `:27-31`. Passkey auth is built at `src/components/PasskeyAccountLogin.tsx:32` and `src/lib/session-restore.ts:39`, which set `circleWalletAddress = address` and `circleWalletId = address`.
- What is wrong: passkey accounts also have `circleWalletAddress`, so `useCircle` is true. Every escrow action (`pay`, `act`, `claim`) then goes through `useCircleTransaction.executeContract`. That sends the user's address as a Circle `walletId` and needs a W3S `userToken`. Passkey users have neither. `useEscrow` has no passkey branch, unlike `WalletPage`, `SwapPage`, `BridgePage`, `GatewayPage` and `RecurringPage`.
- Impact: a passkey buyer cannot pay, confirm, dispute, cancel or release. A passkey seller cannot `claim` the money held for them. The user sees a "Circle session expired" style error. The same page works for browser wallet and email users.
- Fix: add a passkey branch to `send()` that uses the passkey smart account (the pattern in `sendFromPasskeyWallet` / `getPasskeyAdapter`), batching approve and `createOrder` as one user operation. Meanwhile, gate the escrow UI for passkey users with a clear message instead of a dead end.

### F-04 [Medium] Bridge: Max, balance read and "insufficient funds" handling
- Files: `src/hooks/useMultiChainBalances.ts:55-61`, `src/components/pages/BridgePage.tsx:739` (`fromChainBalance`), `:1459-1462` (Max chip), `:824-834` and `:1226` (`canBridge`).
- What is wrong:
  1. Balances are formatted with `toFixed(2)`. The Max chip writes that string into the amount field, so a 12.346 balance becomes "12.35", which is more than the user holds.
  2. A platform fee is added on top (`totalFromWallet = gross + platformFee`), yet Max is the whole balance. With fee collection on, Max can never succeed.
  3. A failed RPC read counts as `0n` (`result?.status === 'success' ? … : 0n`) and shows "0.00 USDC". Max then does nothing.
  4. `canBridge` has no check that `amount + fee <= balance`. For email users the first sign of a shortfall appears after the PIN prompts, in the NDJSON stream.
- Impact: the main shortcut on the money path fails. The user is told "Something went wrong" after approving.
- Fix: read the raw `bigint` and format with `formatUnits` (6 decimals) truncating, never rounding. Compute Max as `balance - platformFee - gas reserve` (on Arc, gas is USDC). Treat a failed read as unknown (disabled, retry), not zero. Add `amount + platformFee <= balance` to `canBridge`.

### F-05 [Medium] Swap: locale-dependent balance string drives Max and the percent chips
- File: `src/components/pages/SwapPage.tsx:196-227` (`useTokenBalance` returns `toLocaleString(undefined, { maximumFractionDigits: 4 })`), `:316-325` (`applyPct` runs `raw.replace(/,/g, '')` then `parseFloat`).
- What is wrong: the browser locale decides the format. In a decimal-comma locale ("12,3456") the comma is stripped, so Max becomes `123456`, which is 10,000 times the balance. With a thin-space or dot grouping, `parseFloat` truncates the value. Rounding to 4 decimals can also exceed the real balance. The app has a language picker and many non-English users, so this is a real path.
- Impact: wrong Max or percent amounts. Swaps fail on estimate or at the chain. The user cannot tell why.
- Fix: keep the raw `bigint` or a `formatUnits` string for logic, and use the localized string only for display. Truncate to the token's decimals. On Arc, leave a USDC gas reserve when `tokenIn` is USDC or native.
- Related, `SwapPage.tsx:422`: in `executeSwapCircle`, if the PIN challenge returns no tx id (`if (txId)`), the code skips confirmation and still sets `phase = 'done'` ("Swap complete") and records a confirmed activity. Treat a missing tx id as unknown or failed.

### F-06 [Medium] Gateway transfer: the Circle and passkey path hardcodes `maxFee = 7.06 USDC`; the browser path asks the estimate endpoint
- File: `src/components/pages/GatewayPage.tsx:1206` (hardcoded `7_060000n`) versus `:976-988` (browser wallet: fetches the estimate, with `'7060000'` only as a fallback).
- What is wrong: email and passkey users sign a burn intent with a fixed 7.06 USDC cap, and the UI does not show a fee. As I understand Circle Gateway, the unified balance must cover `value + maxFee`. That is not verified here.
- Impact: **[UNVERIFIED]** users with a small unified balance (for example 10 USDC) may be unable to transfer, or may see a server error with no explanation. Browser users get a realistic fee.
- Fix: use the same estimate call for all three user types and show the fee before signing. Check the balance against `value + maxFee` in the UI.

### F-07 [Medium] Gateway passkey deposit: reverted operations reported as success, and the signing account is not checked
- File: `src/components/pages/GatewayPage.tsx:631-682` (`PasskeyDepositTab`).
- What is wrong:
  1. `await bundlerClient.waitForUserOperationReceipt({ hash })` (`:680`) is never checked for `receipt.success`. A reverted user operation still shows "Deposited N USDC to Gateway".
  2. `toWebAuthnCredential({ mode: Login })` (`:641`) prompts the browser for any passkey. The code does not compare the resulting smart account address with the signed-in `address` (compare `CirclePasskeyLogin.tsx:53-62`, which does this for Send). On a device with several passkey accounts, the deposit can come from a different wallet than the one whose balance is shown.
  3. It prompts WebAuthn on every deposit, although a stored credential helper exists.
- Impact: false success messages, and deposits from the wrong wallet.
- Fix: check `receipt.success`. Reuse the credential helper from `CirclePasskeyLogin` (the one with the wallet check). Fail if `account.address !== address`.

### F-08 [Medium] Send: Max and percent chips leave no gas reserve, and amounts are built with float math
- File: `src/components/pages/WalletPage.tsx:1313` (Max sets `rawNum.toFixed(6)`), `:947` and `:1326` (percent chips), `:720` and `:785` (`BigInt(Math.round(parseFloat(amount) * 10 ** decimals))`), `:681-700` and `validateAmount` (`n > rawNum` compares Numbers).
- What is wrong: on Arc, USDC is the gas token. For a browser wallet or an unsponsored passkey fallback, Max leaves 0 for gas. The wallet or bundler rejects it with an error that does not say "keep some USDC for fees". The review screen says "Fee ~0.00 (gas-free)", which is not true for every path. The float conversion accepts more than 6 decimals and rounds silently. Typing `1e3` also parses. For 6-decimal strings the result is exact, so there is no loss today. It is fragile.
- Impact: Max fails for some wallets. A confusing failure after the user has approved.
- Fix: use `parseUnits(amount, decimals)` with a regex check on the input. Reserve a small amount of USDC (SendToBank already adds `+0.01`) when the token is USDC and the wallet pays its own gas. Show the real fee line for non-sponsored paths.

### F-09 [Medium] "Send to bank" marks a browser-wallet transfer as confirmed without a receipt
- Files: `src/lib/ramp-fund.ts:131` (returns the hash straight from `writeContract`) and `src/components/ramp/SendToBank.tsx:285-293` (`addActivity({ status: 'confirmed', txHash })`, then tracking).
- What is wrong: a broadcast hash is treated as success. If the transfer reverts or is dropped (for example for lack of USDC for gas), the activity list says "confirmed" and the order waits for a deposit that never arrives.
- Impact: misleading history, and the user is told to wait for a payout that cannot happen.
- Fix: wait for the receipt (`waitForTransactionReceipt`, with a timeout that leads to the "outcome unknown, do not pay again" state from F-02), and then record the activity.

### F-10 [Medium] Public pay links give signed-in email and passkey users no way to pay with their own wallet
- Files: `src/components/pages/PayByNamePage.tsx:171-206` (wagmi `useAccount` only, "Connect" button), `src/components/pages/PaymentRequestPayPage.tsx:109-175`, `src/App.tsx:247-285` (these pages are rendered before the app shell, even for signed-in users).
- What is wrong: `?nanpay=`, `?pr=` and `?pay=` links open pages that can only send with a connected EVM wallet (ConnectKit). They contain no reference to `auth`, `isPasskeyUser` or Circle sending. Email and passkey users have to copy the address and leave the page.
- Impact: the user types most likely to open these links (signed-in Nαn users paying each other) hit a "Connect any EVM wallet" wall. It works for one login type only.
- Fix: when the user is signed in, show a "Pay from Nαn" action that hands over to the in-app Send flow through the existing `nan_send_prefill` mechanism (with the validation from F-11).

### F-11 [Medium] `?send=1&to=…&amount=…` deep link prefills the Send flow without validation or a visible warning
- File: `src/App.tsx:247-305` (writes `nan_send_prefill` to localStorage, then `setActiveView('send')`), consumed at `src/components/pages/WalletPage.tsx:519-531, 553-581`.
- What is wrong: any link (chat, email, QR) can open the app straight onto the amount screen of Send with an attacker's `to`, amount and note. `to`, `note` and `currency` are not validated at write time (`currency` is cast to the union type only). `parseFloat('Infinity') > 0` also passes. The user still has to confirm on the review step, and `validateRecipient` runs again before sending. But the recipient step is skipped and nothing says "prefilled from a link".
- Impact: phishing and social-engineering risk (lookalike `@names`, address swaps). Not a direct exploit.
- Fix: validate `to` (address or `@name`), cap and format `amount`, restrict `currency` to `USDC|EURC`. Show a banner "Prefilled from a link: check the recipient", and show the full address plus resolved name on the review step. Do not skip the recipient step for link-sourced prefill.

### F-12 [Low] Escrow errors mislabelled as "You cancelled the transaction"
- File: `src/hooks/useEscrow.ts:42` (`/reject|denied|cancel/i`).
- What is wrong: viem error text includes the function name, so any failure of `cancelOrder` (and any message containing "denied") is reported as a user cancellation.
- Impact: real failures are hidden, and the user retries blindly.
- Fix: match on error codes (`UserRejectedRequestError`, code 4001, `ACTION_REJECTED`), not substrings.

### F-13 [Medium] Send abroad: the identity gate can fail open, the payout poll silently stops, and funds move before the payout call (details at `:118-130` and the `needsVerify` regex were read earlier and not re-checked in this pass)
- File: `src/components/pages/SendAbroadPage.tsx:72-76` (`global-status` failure ignored, `verified` stays `null`, so the form opens), `:81-92` (status polling stops after 60 tries, about 5 minutes, with no final message, so the spinner never ends), `:118-130` (`ensureFunded` moves USDC to the payout wallet before `payout-send`).
- What is wrong: an unverified user can fill in a whole payment, and gets sent back to Verify only when `payout-send` fails with text that matches `/kyc|verif|compliance/i`. If the payout is still processing after 5 minutes, the screen shows a spinner indefinitely. If `payout-send` fails after the top-up (wrong PIN, KYC, limits), the topped-up USDC stays in the payout wallet.
- Impact: dead ends and an infinite spinner. Stranded funds are recoverable but not explained.
- Fix: treat a failed status read as "unknown" with a retry button instead of opening the form. After the poll limit, show "Still processing, we will notify you" and a manual refresh. Tell the user where topped-up funds are if the payout fails, or make the top-up and payout one server-side step.

### F-14 [Medium] `usePortfolioBalances` semantics: stale "last good" balances, failed Gateway reads shown as zero, uncancelled fetches
- File: `src/hooks/usePortfolioBalances.ts:171-180` (`fetchGatewayBalance` returns `'0'` on error), `:360-372` and `:404` (last-good fallback marks the position `'confirmed'`), `:288-300` (`fetchDirect` has no cancellation).
- What is wrong: a rate-limited Gateway read shows "$0.00 available". A failing RPC shows the last stored balance as confirmed with no staleness marker, indefinitely. Results from a previous address could overwrite state after an account switch **[UNVERIFIED: I did not trace the effect cleanup]**.
- Impact: wrong totals on Home and Dashboard. Not used for sending, so not fund-losing.
- Fix: return `null` on error, and keep the last value with a "stale" flag and timestamp. Guard `setDirectResults` with an address-keyed cancel token.

---

## 2. Security in the browser

### F-15 [High] Identity-check drafts (BVN, NIN, ID number, date of birth, address and ID images) persist on the device and are never cleared on sign-out or lock
- Files: `src/lib/kyc-draft.ts:11-17, 42-55` (localStorage text under `nan_kyc_draft:<address>`, ID and proof images in IndexedDB database `nan-kyc-draft`). Used at `src/components/pages/VerifyIdentityPage.tsx:70, 98-108`. `clearDraft` is called only on a successful submit (`:163`). `appStore.logout` (`store/appStore.ts:538-542`) and `lockNow` do not touch it.
- What is wrong: the draft contains `firstName, lastName, dateOfBirth, line1, city, idNumber, bvn, nin, phoneNumber` in plain text. The text expires after 7 days. The files in IndexedDB have no expiry check at all (`loadDraftFile` ignores age). The header comment says it "expires after a week".
- Impact: on a shared or lost device, anyone who opens the browser profile can read identity data, even after the user has signed out. A BVN or NIN is highly sensitive.
- Fix: clear all drafts (text, IDB, code sessions) on `logout` and `lockNow`. Enforce the 7-day expiry for IDB files too. Consider not persisting `bvn`, `nin` and `idNumber` at all, or encrypting the draft with a key held in memory only.

### F-16 [Medium] No script-src or connect-src in the Content-Security-Policy
- File: `vercel.json` headers (`Content-Security-Policy: object-src 'none'; base-uri 'self'; frame-ancestors 'self'`).
- What is wrong: this CSP blocks plugins, base-tag and framing, but allows any script and any connection. XSS (none found, see section 8) or a compromised dependency could read in-memory Circle tokens or exfiltrate. `connectkit`, the Circle W3S SDK and the Google trip also keep sensitive values in the page.
- Impact: no defence in depth for a money app.
- Fix: add `script-src 'self'` (plus a nonce or hash for any inline script), `connect-src` with the explicit API, RPC, Circle, Gateway and WalletConnect origins, and `frame-src` for the Circle, onramp and Google origins. Roll out in `Content-Security-Policy-Report-Only` first.

### F-17 [Low] `Permissions-Policy: payment=()` may disable Apple Pay / Google Pay in the onramp iframe **[UNVERIFIED]**
- File: `vercel.json` (`payment=()`).
- What is wrong: `payment=()` disables the Payment Request API for the page and, by default, for iframes. The onramp offers card, Apple Pay and Google Pay in a hosted widget (`OnrampPage`, `onramp-session.ts`).
- Impact: wallet-based card payment buttons may silently be missing.
- Fix: test the onramp in production. If affected, set `payment=(self "https://<onramp origin>")`.

### F-18 [Medium] Service worker: unbounded asset cache, SPA fallback HTML cached under asset URLs, and push helpers
- File: `public/sw.js:40-56` (cache-first for every same-origin GET, `if (res.ok) cache.put(...)`), `:1-2` (single cache name `nan-v4`).
- What is wrong:
  1. Hashed assets are never evicted. Only the cache name changes on release, and it has not been bumped per deploy. Each deploy adds the new `vendor-react` chunk (about 7 MB) and others to the same cache.
  2. A request for a stale hashed chunk gets `index.html` with HTTP 200 (the `/(.*)` rewrite) and is cached under that asset URL. It then returns HTML for a JS file until the cache is cleared. That is the "Unexpected token <" case that `lazyWithReload` has to work around.
  3. API calls are correctly not intercepted. Nothing authenticated is cached. This is a positive finding.
- Impact: storage growth on phones, and broken chunk loads that persist.
- Fix: only cache when `res.ok` and the content type is not `text/html` for `/assets/*`. Put the build hash in the cache name, or prune entries not in the current manifest on `activate`.

### F-19 [Medium] Sign-out, lock and account switch leave sensitive in-memory and stored state
- Files: `src/lib/business-wallet.ts:38` (`clearBusinessWalletCache` is defined but never called anywhere, checked by grep), `:42-52` (business Circle `userToken` and `encryptionKey` cached 8 minutes), `src/store/appStore.ts:538-542` (`logout` removes only `circle_ek` and `nan_last_view`), `src/lib/app-lock.ts:99-110` (`lockNow` clears the personal `userToken` and `encryptionKey` only).
- What is wrong: after sign-out or lock, the business session credentials stay in module memory until the tab reloads. Also not cleared on sign-out: KYC drafts (F-15), `nan_last_balances_<address>` (balances), `nan_activity_cursor2_*`, `nan_passkey_credential`, `nan_pending_ref`, `nan_safe_seen_*`, `nan_naira_code:*` and Proxim device tokens (not checked).
- Impact: residue on shared devices. The business token is usable for up to 8 minutes without the user having unlocked. A PIN is still needed for transactions.
- Fix: one `wipeLocalUserData()` called from `logout` and `lockNow` that clears the business cache, drafts and per-address keys, and calls `clearBusinessWalletCache()`.

### F-20 [Low] Google login trip keeps the Circle device encryption key in a script-readable cookie and in sessionStorage
- File: `src/lib/google-trip.ts:20-30` (`nan_g_deviceToken`, `nan_g_deviceEncryptionKey`, 15 minutes, `SameSite=Lax`, not HttpOnly).
- What is wrong: this follows Circle's guide and is short-lived. Combined with F-16 (no CSP), an XSS during the window could read it.
- Fix: keep as is, add CSP (F-16), and clear in `logout` and on error paths (`tripClear`).

### F-21 [Low] Unauthenticated identity and push calls from the client
- Files: `src/hooks/usePresence.ts:31-37` (POST `/api/identify` with email and wallet addresses, no auth header), `src/hooks/usePushNotifications.ts:57-63` (POST `/api/push/subscribe { address, subscription }`).
- What is wrong: the client sends only the address. If the server accepts this without a signed session, anyone can subscribe their own browser to another address's payment pushes (amounts, counterparties), or poison the presence table. **[UNVERIFIED: server side not reviewed.]**
- Fix: require the session cookie on both and bind the address to the session.

### F-22 [Low] Remaining small security items
- `src/components/pages/MerchantQRPage.tsx:65` uses `innerHTML` for the print view. The content was not inspected; check that merchant name and note are escaped.
- `src/components/pages/OnrampCardPanel.tsx:62-72` listens for `message` events with **no origin check** and sets the panel to "Purchase submitted!" on `DEPOSIT_SUBMITTED` or `DEPOSIT_SETTLED` from any window (Medium impact only on display: it does not credit anything in this file). `OnrampPage.tsx:173-175` and `CircleEmailLogin.tsx:295` do check the origin. Fix: add the same `evt.origin` allow-list as `OnrampPage`. The `usePushNotifications` listener receives only from the service worker and checks `e.data.type`.
- `src/components/pages/GatewayPage.tsx:1158` calls `navigator.clipboard.writeText` with `void` and no catch. Clipboard failure becomes an unhandled rejection and still shows "Copied".
- `App.tsx` splash `useState` initialiser (about `:240`) calls `sessionStorage` without try/catch. Blocked storage (some in-app browsers) can crash the first render. Earlier code in the same file wraps storage correctly.
- Positive: no `dangerouslySetInnerHTML` anywhere in `src`. Auth is an HttpOnly session cookie; the persisted zustand state holds only `publicAuth()` (no tokens). The service worker never intercepts `/api/`. Open redirects were not found (deep links only select an internal view or a validated address).

---

## 3. Auth and session UX

### F-23 [Medium] A new service worker forces a full page reload at any time
- File: `src/main.tsx:55-67` (`controllerchange` then `window.location.reload()`, with `skipWaiting()` and `clients.claim()` in `sw.js:4-14`).
- What is wrong: a tab that stays open across a deploy reloads itself when the new worker takes control. That can happen while the user is typing an amount, approving a PIN, or between the steps of a passkey or Circle challenge. In-memory tokens are restored by session restore, but forms, the review step and a pending PIN challenge are lost.
- Impact: "flows that throw away progress". A transaction could be broadcast with the confirmation screen then lost.
- Fix: don't auto-reload. Show a toast "New version available, Refresh" and apply it when the user is idle or on the home screen. Or skip the reload when a money flow is active (a store flag such as `busyFlow`).

### F-24 [Low] App lock is partly client-side
- File: `src/lib/app-lock.ts:80-110`, `:66-72`.
- What is wrong: `lockNow` covers the UI and calls `signOutServer()` or `lockSessionServer()` fire-and-forget. If the device is offline, the session cookie survives, and the lock is just an overlay that a page reload resets (`locked = false` at module load). `nan_last_active` and `nan_lock_after` live in localStorage and can be edited.
- Impact: low. It protects against casual access. It does not protect against someone with devtools and a still-valid cookie.
- Fix: on app start, if `awayTooLong()` or a previous lock did not reach the server, call the server-side lock before rendering any account screen. Retry a failed lock on the next online event.

### F-25 [Low] Push permission prompt and subscribe calls run on every mount and every window focus
- File: `src/hooks/usePushNotifications.ts:34-42, 99-105`.
- What is wrong: `registerPush` calls `Notification.requestPermission()` without a user gesture on load (blocked or ignored by iOS Safari and by Chrome quieting), and then on every `focus`: one GET `vapid-public-key` plus one POST `subscribe`, even when nothing changed (the `addrMatch`/`vapidMatch` check only avoids re-subscribing, not the network calls).
- Impact: permission-prompt fatigue and needless API traffic.
- Fix: ask for permission from a settings toggle or after a successful first payment. Skip the server calls when the stored address and VAPID key match and the subscription exists.

---

## 4. KYC and verification gating

### F-26 [Medium] Several different identity-status classifiers; some mis-classify "unverified" as verified
- Files: `src/hooks/useIdentityStatus.ts:21` (Profile badge), `src/components/cards/CardsTab.tsx:70`, `src/components/cards/GlobalAccounts.tsx:39-42`, `src/components/pages/VerifyIdentityPage.tsx:88, 112-116`, `src/components/pages/SendAbroadPage.tsx:75, 168`, `src/hooks/useProximAccounts.ts:78`, plus a different, anchored rule in `components/cards/NairaAccount.tsx:53` and `components/ramp/NairaKycGate.tsx:22` (`/^(verified|approved|completed)$/i`, which does not accept `active`).
- What is wrong:
  1. `/approved|verified|active/` is an unanchored substring match. A status such as `unverified`, `not_verified`, `inactive` or `deactivated` is classified as verified.
  2. The "waiting" rule is not shared. `GlobalAccounts` and `VerifyIdentityPage` say anything other than none, approved or rejected means "under review". `CardsTab` and `useIdentityStatus` only say pending for `pending|review|submitted|progress`, and report anything else, including a status like `documents_required` or `awaiting_documents`, as `none`. A user is then sent from Cards to Verify, and Verify says "already submitted". That is a loop.
  3. `useIdentityStatus` maps a network error to `'none'`, so the Profile badge says "Not verified" for a verified user during an outage. `CardsTab` has a separate `'unknown'` state, but the two screens disagree.
  4. Rejected is a distinct state on Verify and Accounts, but `none` on Cards and Profile, so a rejected user is invited to "verify" again with no explanation.
- Impact: unverified users can reach flows that fail later, and verified users can be shown dead ends.
- Fix: create one `classifyKyc(status, accounts)` in `lib/` returning `loading | none | pending | verified | rejected | unknown` with anchored, case-insensitive matches (`^(approved|verified|active|completed)$`). Use it in all seven places. Add unit tests with the status strings Proxim really returns.

### F-27 [Low] KYC gate fail-open and `verified === null` paths
- Files: `src/components/ramp/NairaKycGate.tsx:21-24` (any error opens the screen, documented), `src/components/pages/SendAbroadPage.tsx:72-76` (see F-13).
- What is wrong: both rely on the server to refuse an unverified payment. That is acceptable for safety, but the user fills in a full form and only then reaches the verify step through a regex over the error message (`needsVerify`).
- Fix: show a "Could not check your verification, retry" state instead of the form, and match on a server error code, not message text.

---

## 5. Performance and robustness

### F-28 [High] A 2-second server poll per mounted `useProximAccounts`, on top of three other pollers
- File: `src/hooks/useProximAccounts.ts:96-112` (`setInterval(watch, 2_000)` calling `fetchCustomerStatus()` and POST `proxim-customer { action: 'changes' }`). Mounted from `HomePage.tsx:134`, `useBusinessActivity.ts:15`, `useStatementAccounts.ts:15`, `FiatConvertTab.tsx:17`, `NanBalanceCard.tsx:14`, `NairaRampPage.tsx:20`.
- What is wrong: each instance sends one authenticated POST every 2 seconds while the tab is visible, about 30 per minute. Home plus a business or statement view can run 2 or 3 instances, so 60 to 90 requests per minute per user. `fetchCustomerStatus()` is cached for 30 s, so it is not an extra call. There is no backoff on errors and no shared singleton. The effect also depends on `tick`, so each change tears down and recreates the watcher and resets `lastAt = -1`, which can miss a change that arrives between runs. `AccountGate` already has a "Too many requests" state for this server, so it is known to rate-limit.
- Impact: server rate limits (429), quota use on Vercel functions and Redis, and a degraded app for every user at the same time.
- Fix: one shared poller (module singleton or a React Query with `refetchInterval`) per address, an interval of 10 to 15 s, exponential backoff on errors, paused on `document.hidden`, and a push or SSE signal if real-time is needed.

### F-29 [Medium] Other background pollers do not pause when the tab is hidden, and are duplicated per screen
- Files: `src/hooks/usePaymentWatcher.ts:106-112` (every 30 s: `getLogs` for sent and received in pages, plus one `getBlock` per unique block through an unbounded `Promise.all`, see `useOnchainActivity.ts:79-110`), `src/hooks/usePortfolioBalances.ts:270` (wagmi `refetchInterval: 15_000` across all chains), `:306` (direct `eth_call` on every chain and token every 30 s), `:327` (Gateway balance every 60 s), `src/components/ui/NotificationBell.tsx:24` (30 s), `useEscrowAlerts.ts:49` (60 s), `ClaimCard.tsx:20` (20 s), `SendToBank.tsx:202-206` (every 3 s for USDC orders, 15 s for naira, until a final phase; no hidden-tab check, and no overall time limit if the order never reaches a final phase), `VerifyIdentityPage.tsx:91` (20 s).
- What is wrong: `usePortfolioBalances` is mounted separately in `HomePage:142`, `DashboardPage:106` and `WalletPage:594`. Each instance runs both its wagmi multicall poll and its own direct fetch for every supported chain. The two overlap (the direct fetch exists as a fallback for the wagmi read) so each balance is read twice. With N supported chains (the exact count was not tallied), that is roughly 2N or more RPC calls every 15 to 30 s per mounted instance against public RPC endpoints. Only 18 files check `visibilityState`.
- Impact: RPC throttling (the code already has "network busy" workarounds), battery drain and data use on phones.
- Fix: lift the portfolio read into one provider or a shared query key. Drop the duplicate direct fetch unless wagmi fails. Pause all pollers on `document.hidden` through one shared helper. Cap `getBlock` fan-out. Stop the Send-to-bank poll after a limit.

### F-30 [Medium] Real-time activity stream: broken de-duplication, feedback into the server ledger, and no route on Vercel
- File: `src/hooks/useActivityStream.ts:35-45` (de-dupe uses `a.id === record.id`), `src/store/appStore.ts:549-581` (`addActivity` creates its own `act-<time>-<rand>` id and POSTs `/api/tx-track`), `src/App.tsx:208`. `api/misc.ts:540` says Vercel functions do not support SSE. `server/index.ts:1731` has the route (Railway), and `vercel.json` has no rewrite for it.
- What is wrong:
  1. The server record id never equals the generated local id, so every event is added again: duplicate activity rows and, for received payments, a duplicate toast and notification. De-duplicate on `txHash` (as `usePaymentWatcher` does).
  2. Each streamed record goes through `addActivity`, which reports it to `/api/tx-track` as the user's own transaction, creating a loop with the server's ledger.
  3. The hook uses `useAccount()` only, so it runs for browser-wallet users and never for email or passkey users (another user-type inconsistency).
  4. On Vercel the URL falls through to `index.html` (HTTP 200, HTML), and `EventSource` fails permanently.
- Impact: duplicate entries, inflated server ledger and wasted connection attempts.
- Fix: de-dupe by `txHash`, skip `tx-track` for server-originated records (pass a `source: 'server'` flag), use the same address resolution as `usePaymentWatcher`, and remove or gate the hook on the platform that supports it.

### F-31 [Medium] The referral qualification check re-runs on every store change and has no in-flight guard
- File: `src/App.tsx:129-156` (`useAppStore.subscribe(check)`).
- What is wrong: `check` loops through the whole activity list on every store update (any slice), reads and parses localStorage inside the loop, and sends a `POST /api/referral/qualify` for every qualifying transaction that is not yet recorded. A transaction is only recorded after a definitive answer, so while a request is in flight (or after a 5xx/429) the next store change sends it again.
- Impact: bursts of duplicate requests, and a retry storm against a server that is already returning 429 or 5xx.
- Fix: keep an in-memory `inFlight` set and a retry backoff per hash. Subscribe with a selector for `activity` only.

### F-32 [Medium] A single 7 MB vendor chunk
- File: `vite.config.ts` (all `node_modules` into `vendor-react`, with `vendor-w3s` separate). Build output: `vendor-react-*.js` is about 7.0 MB and `index-*.js` about 868 KB.
- What is wrong: wagmi, viem, connectkit, Circle modular-wallets, app-kit and charts are all in the first load, so the splash waits on the full download. It also makes the service worker cache (F-18) large.
- Fix: lazy-load heavy SDKs only on the screens that need them (Circle modular wallets and app-kit on Swap, Bridge, Gateway and passkey flows). Split by package group in `manualChunks`. Measure with `rollup-plugin-visualizer`.

### F-33 [Low] Other robustness items
- Cleanup: effects are mostly well cleaned. Exceptions: the `SendToBank.tsx:202-206` poll has no time limit; `AppShell.tsx:543-551` has an effect without a dependency array that disconnects and recreates a `ResizeObserver` on every render.
- Error boundaries: `ErrorBoundary` is keyed by `activeView` plus `TradePage`. There is none around the providers or `AppLock`, so a crash there is a white screen.
- `lazyWithReload` (`App.tsx:40-60`; the regex is at `:50`) includes "unexpected token" in its chunk-error regex. A genuine syntax error would trigger one reload, then stop. This is limited by the session flag.
- Files over 1,500 lines (only three): `lib/agent-actions.ts` (1752), `components/pages/BridgePage.tsx` (1646), `components/pages/WalletPage.tsx` (1533). Close behind: `GatewayPage` (1442), `AgentWalletExperience` (1391), `AgentPage` (1363). `BridgePage.handleBridge` mixes the three user types in one large handler (length not measured). Split by user type.

---

## 6. Accessibility and mobile UX

### F-34 [Medium] Bottom sheets and dialogs have no focus management
- File: `src/components/cards/Sheet.tsx:6-23` (and 34 other `role="dialog"` / `aria-modal` sites).
- What is wrong: no focus trap, no initial focus, no return of focus to the trigger, and no `inert` or `aria-hidden` on the page behind. The close button is 34 px (below the 44 px target). A backdrop tap closes the sheet, which discards in-progress input (for example the document pickers in `GlobalAccounts` inside the KYC sheet). The `onKey` effect re-subscribes each render because `onClose` is inline.
- Impact: keyboard and screen-reader users can tab to the page behind a modal. Easy accidental loss of progress on mobile.
- Fix: one shared `Dialog` primitive with a focus trap, `aria-labelledby`, scroll lock and restore-focus. Add a "Discard changes?" guard for dirty forms. Raise tap targets to at least 44 px.

### F-35 [Medium] Brand blue text on dark backgrounds fails contrast
- Files: `src/hooks/useNanTheme.ts:51, 72` (the same `#1259F5` is used in light and dark). `Max` chips, "Change" links and many link buttons use `color: c.blue` or `BLUE` at 11 to 14 px (for example `BridgePage.tsx:1448`, `SendToBank.tsx` `Change`).
- What is wrong: `#1259F5` on a near-black surface is about 3:1 (calculated from the relative luminance of the two colours), under the 4.5:1 required for small text. White text on the brand blue is fine (about 6.6:1). Only blue-on-dark is the issue.
- Fix: define a lighter accent (for example `#5B8CFF`, at least 4.5:1) for text on dark surfaces.

### F-36 [Low] Smaller accessibility items
- Icon buttons: 288 `aria-label` for 810 `<button>`; many icon-only buttons (copy, close, back) in `GatewayPage` have none (`:1158`).
- Reduced motion: one rule only (`index.css:2056`, for sheets). Spinners and transitions elsewhere ignore `prefers-reduced-motion`.
- Safe areas: 45 uses of `env(safe-area-inset-*)`. The Sheet footer uses it, which is good.
- Many inputs use `type="number"` (`BridgePage:1424`), which has poor mobile and screen-reader behaviour and allows `e`. Prefer `inputMode="decimal"` with a regex, as `SendToBank` does.

### F-37 [Medium] Language support is a DOM translator, with the English text still hardcoded in the components
- File: `src/lib/i18n.ts` (runtime translation of text nodes and the `placeholder`, `aria-label`, `title` and `alt` attributes, through a server cache), `src/main.tsx:100`.
- What is wrong: only 2 files use any translation helper. Everything else is English text translated after the fact by a machine. Money-critical strings ("They receive ₦…", "Paid. The money is held…", fee lines) pass through a machine translation with no review. Text of 2 to 400 characters, including recipient names and bank names (not excluded unless they contain `@`, a URL or a long number), is sent to the server. The mutation of React-owned text nodes can conflict with later React updates **[UNVERIFIED]**.
- Fix: exclude financial amounts and confirmation screens from the translator, or use a real message catalogue for those flows. Document what is sent to the translation server in the privacy text.

---

## 7. Code health

### F-38 [Medium] Little automated coverage for the critical frontend code
- `tests/` holds 42 top-level test files, mostly for `api/` and `lib/proxim-*`, fees, escrow, receipt and statement code, and one `e2e/google-wallet-flow.mts`. There are no component or hook tests (no testing-library, no Playwright config in `package.json`).
- Not covered by any test: `lib/ramp-fund.ts` (`sendUsdcOnArc`, `formatUsdc`), `lib/app-lock.ts`, `lib/device-unlock.ts`, `lib/circle-execute.ts`, `lib/poll-confirm.ts`, `lib/kyc-draft.ts`, `lib/display-currency.ts`, `lib/circle-session.ts`, `lib/auth-client.ts`, and every hook (balances, polling, KYC status). The amount parsing and Max logic in F-04, F-05 and F-08 lives inside components, so it cannot be unit tested today.
- Fix: extract `parseAmount`, `maxSpendable`, `classifyKyc` and `formatBalance` into `lib/` with unit tests. Add a handful of Playwright flows (send as each of the three user types against a mock).

### F-39 [Low] Dead code
- Unreferenced: `src/hooks/useOfflineQueue.ts`, `src/hooks/useOfflineSendQueue.ts` (queueing and replaying sends while offline is risky if ever wired in without idempotency), `src/lib/nan.ts`, `src/lib/add-money-sheet.tsx`. There is also dead JSX such as `{false && !fromChain.gasIsUsdc && … }` in `BridgePage.tsx:~1558` and an empty theme block in `main.tsx:34-41`.
- Fix: delete.

### F-40 [Low] Type and lint escapes
- 118 `eslint-disable` lines in `src` (55 `react-hooks/exhaustive-deps`, 29 `react/set-state-in-effect`, plus `no-unsafe-*` in GatewayPage). 6 explicit `any`. 0 `@ts-ignore` or `@ts-expect-error`. `GatewayPage` uses `(toCircleSmartAccount as any)` and untyped Gateway API JSON.
- `package.json` `lint` runs `oxlint --fix`, which rewrites files during a lint run. Use a non-mutating `lint` for CI.
- Duplicated logic: the Circle wallet-per-chain resolution is handled inside the large `BridgePage` handler (about `:880-960`), and again as an implicit assumption in Gateway (F-01). The KYC regex is copied seven times (F-26). `maxFee` and domain constants are repeated in three Gateway tabs.

---

## 8. Verified positives and checks that found nothing

- No `dangerouslySetInnerHTML`; the only `innerHTML` is the print helper in `MerchantQRPage` (F-22).
- `message` handlers: `tracing.ts` checks `e.source === window.parent`; `CircleEmailLogin` and `OnrampPage` check the origin; `OnrampCardPanel` does not (F-22).
- Session: HttpOnly cookie; the persisted store holds no tokens (`publicAuth()`); Circle `userToken`, `encryptionKey` and `refreshToken` stay in memory.
- `sw.js` does not intercept `/api/` and never caches authenticated responses.
- Send flow for all three user types re-validates the recipient (`isAddress`, registry lookup) on the amount step, and the passkey send checks that the device passkey belongs to the signed-in wallet.
- `sendUsdcOnArc` rejects burn addresses and non-positive amounts. SendToBank has `payingRef` double-submit protection and `attemptId` idempotency on the naira path. SendAbroad uses an `attemptId` that is only rotated on a wrong PIN.
- Referral and deep-link parsers use regexes (`^[a-zA-Z0-9-]{2,32}$`, `^0x[0-9a-fA-F]{64}$`).


---

## 9. Severity counts

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 5 (F-01, F-02, F-03, F-15, F-28) |
| Medium | 23 |
| Low | 12 |
| Info | 0 (positives listed in section 8) |

No Critical issue was confirmed. F-01 would be Critical if Circle SCA addresses turn out not to be controllable on other chains.

## 10. Ranked top 10

1. **F-03 Escrow is unusable for passkey users, and passkey sellers cannot claim funds** (`useEscrow.ts:22-31`). Confirmed in code. User-type dead end with money held in a contract.
2. **F-01 Gateway transfer to another chain mints to the Arc address for email/Google and passkey users** (`GatewayPage.tsx:1216`). Potential fund loss. Needs a check of Circle address semantics.
3. **F-02 Send to bank can create a second order and pay twice after a timeout** (`SendToBank.tsx:263-305`).
4. **F-15 BVN, NIN, ID number, DOB and ID images persist locally and survive sign-out** (`kyc-draft.ts`, `appStore.ts:538`).
5. **F-28 `useProximAccounts` polls the server every 2 seconds per instance** (`useProximAccounts.ts:111`). Rate-limit risk for the whole user base.
6. **F-04 Bridge Max and balance handling** (rounding up, fee on top, failed read shown as 0, no balance check).
7. **F-23 Service worker update forces a page reload in the middle of a flow** (`main.tsx:59-63`).
8. **F-26 Divergent KYC classifiers, with substring matching that treats `unverified` as verified**, plus Cards, Profile and Verify disagreeing.
9. **F-16 No `script-src` or `connect-src` in the CSP** (`vercel.json`).
10. **F-30 Activity stream duplicates events and feeds them back into `/api/tx-track`**, and is dead for email and passkey users and on Vercel.

Close runners-up: F-05 (Swap Max in comma-decimal locales, empty tx id treated as success), F-07 (Gateway passkey deposit success unchecked), F-29 (background polling does not pause), F-10 (pay links dead-end for Circle users), F-22 (onramp card panel accepts `message` from any origin).
