# On-ramp and off-ramp: does each one reach the right account? (31 Dec 2026)

Read from the code and from Proxim's docs (wallets.md, naira.md, webhooks.md, openapi.json) and Circle's onramp docs. Nothing here was run against live Proxim or Circle: this workspace has no live keys.

## Result

No route sends money to anyone but the signed-in person's own account or wallet. No code change was needed for that. One test was added to lock it in.

## Naira to USDC (Add naira, Proxim one-time bank transfer)

| Question | Answer | Where |
|---|---|---|
| Who is the order made for? | The person's own Proxim customer id (`userId: gid`), taken from the signed-in account, never from the request. | `api/_proxim-customer.ts` case `onramp-create` |
| Where does the USDC go? | `recipientAddress` is the person's own Nαn wallet on Arc (`address`). Nothing is held at Proxim. | same |
| Who can start or read an order? | Needs all three: the signed-in session, that session owning the wallet (`owns`), and the device token. Orders are stored with their wallet and refused to anyone else. | `handleProximCustomer` (around line 1250), `readAccountOnramp` |
| Business workspace? | Blocked (`onramp-create` is personal only), so a company can never credit a personal wallet by mistake. | `PERSONAL_ONLY` |
| Naira that stays in the dedicated naira account | Moved to the person's own wallet by `settle`. The destination is fixed on the server (the wallet, or the business wallet for a company), never taken from the request. | case `settle` |

Proxim says this transfer only works from a bank account in the holder's own name (`requiredSenderName`, `thirdPartyAllowed: false`). The screen now says so and shows the name.

## USDC to naira (Send to bank)

| Route | Who is debited | Who is paid |
|---|---|---|
| From the NAN balance (`naira-payout`) | The person's own Proxim account (`userId: gid`) after PIN and session checks. Fees are taken first and credited back if Proxim refuses. | The bank account the person typed. The bank's own name for it is used, not the typed one. |
| From the dedicated naira account (`naira-withdraw`) | The same account, naira rail. | Same. |
| From the wallet (`/api/naira-ramp?action=create`) | The person's own wallet sends the USDC to a Proxim funding address. The address is checked: Arc only, not a burn address, amount within a small allowance of the quote. The order is stored against the wallet and only its owner can read it. | Same. |

## Circle card on-ramp

- **Add money to my wallet** (`/api/onramp-session`): the server refuses a destination that is not one of the signed-in person's own wallets.
- **Pay with card on a request, invoice or name** (`/api/pay-card`): the destination must belong to a real Nαn account, the amount is limited, and each payer address and each destination is rate limited. The USDC goes to that account's wallet.

## Things to know, not changed

1. **Wallet-funded Send to bank has no account at Proxim to refund into.** The order is created without a `userId`, so if Proxim refunds a failed one, the refund address is Proxim's choice. The app tells the person "Refunded to your wallet", but Proxim's docs do not say where a refund goes for these orders. Ask Proxim to confirm it goes back to the wallet that sent the USDC. The from-balance routes do not have this question, because the account is named.
2. **Add naira can show "success" from the wallet balance alone.** While an order is open the screen also watches the wallet. A different deposit of at least half the expected amount in that window would flip it to "Deposit successful" before Proxim confirms. The money itself still goes to the right wallet. If you want, the screen can wait for Proxim to confirm too.
3. **`markupBps` on the naira on-ramp** (the Nαn fee) is not in Proxim's published request schema for that call. It is sent today and has a test, so it works against what Proxim accepts now. Worth confirming with Proxim that it stays supported.

## Test added

`tests/proxim-upgrade.test.ts`: a person who holds a copied device token but is signed in as someone else cannot start a naira transfer or read its bank details for another person's wallet, and no call reaches Proxim.
