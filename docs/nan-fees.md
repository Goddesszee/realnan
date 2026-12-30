# What NAN earns on deposits and payouts (22 Dec 2026)

## Banking partner minimums (30 Dec 2026)

- The smallest card load is $5 and held money is converted to USDC only from $5 up (partner update, Flutterwave and foreign accounts). Smaller balances stay held in their own currency and count in the Unified balance. A 3% receive fee on a deposit under $5 is therefore best taken when the money is finally converted or sent out.

## Current prices (28 Dec 2026)

| Money | NAN fee |
|---|---|
| Naira deposit and naira payout | 0.6%, at most ₦15,000 |
| Money received in another currency | 3% of its dollar value, written down as owed when a bank deposit completes (`takeReceiveFee`, once per deposit reference) and taken from the USDC after Proxim converts the held money (from $5 up) and before it goes to the person's wallet (`collectOwedReceiveFees` in `api/_receive-fee.ts`, called by `sweepHeld`). A fee that cannot be taken stays owed and is taken on the next move. Dollars and euros are charged only when the deposit names a bank sender, so money the person moves themselves (funding a card, money off a card, refunds) is never charged |
| Payout in another currency | 3% |
| Card creation and top-up | 3% of every load, at least $0.10 and at most $50 |
| Opening an account outside Africa | $1, paid before the account is made: from the wallet (USDC, or EURC swapped to USDC), read from the chain (`acct-fee-quote`, `acct-fee-claim`), or from held money with the PIN (`fundFrom: 'held'`); then `global-account-open` with `agree: true` |
| Keeping an account outside Africa | Proxim's monthly charge for the currency plus $0.50 (USD $2.50, EUR about $2.50, GBP about $3.05, CAD about $1.95, AED about $3.22; read live from Proxim's fee schedule by `api/_acct-prices.ts`), fixed when the person agrees, charged at 12:00am (Nigerian time) on the 1st. A payment the person made from the wallet ("Pay from wallet" on the account) is used first; otherwise it is taken from their account at the partner (held money is converted to cover it) |

- **African accounts are free** (naira, Kenyan shilling, Ghana cedi, Tanzanian shilling: `FREE_ACCOUNT_CURRENCIES` in `src/lib/account-currencies.ts`): no agreement, no opening fee, no monthly fee, and a monthly fee set up on one earlier is never charged. Proxim's own monthly bill for them (GHS 5 and so on) is Nαn's cost. USD, GBP, EUR, CAD, AED and MXN carry the fees below.
- Account currencies (all that Proxim provisions through `POST /global/accounts`): USD, GBP, EUR, CAD, AED, KES, GHS, TZS, MXN, plus NGN (the naira account, opened through its own flow or from the business workspace). All except NGN carry the $1 opening fee and the monthly fee above. Proxim's public schedule lists USD, EUR, GBP, CAD and AED; for KES, GHS, TZS and MXN Nαn uses the last known rate (GHS 5, MXN 35) or the $2 standard rate until Proxim lists them, so the person still pays Proxim's charge plus $0.50. `UNAVAILABLE_ACCOUNT_CURRENCIES` (`src/lib/account-currencies.ts`) can switch one off; it is empty now, so USD is open again.
- Proxim bills the partner (developer) account monthly for each active non-naira account, never the end user (`/api/v1/fees`, `monthlyGlobalVaBilling`: USD $2, EUR €2, GBP £2, CAD CA$2, AED 10, GHS 5, MXN 35; 14 days grace). Admin, Fees, "Monthly account billing from Proxim" shows, per currency, what Proxim bills and what Nαn collects, and the matching debits in the partner account's history when Proxim words them as an account fee. Proxim lists no opening fee, so the $1 opening fee is Nαn's own.
- The person sees the opening fee, the monthly fee and the notice period before the account is made, and ticks that they agree to the monthly fee. An account that was open before these fees pays the monthly fee only once the person approves it on the account.
- Two days before each monthly charge the person gets a phone alert and an email. They can close the account to stop it. An account can be closed only when it holds no money.
- If a monthly charge cannot be taken and the account holds no money, the account is closed by the monthly run. An account that holds money stays past due and is tried again each day (the person is told on the first miss and then weekly).
- The naira account, a business's NGN account and the owner's own accounts (owner-linked wallets) pay none of the account fees. The owner's own accounts also pay no receive fee.
- Where USDC fees end up: card and opening fees paid from the wallet go straight to the fee wallet on Arc. Fees taken from a person's account at the partner (held-money fees, monthly fees, the 3% on received money, international payouts) land in the partner account, and naira fees settle there in naira. Admin, Fees, "Where it is, and withdraw" shows both. "Convert held money to USDC" turns the partner's naira and other holdings into USDC (partner PIN), and "Withdraw" sends USDC to the fee wallet. With `FEES_SWEEP_PIN` (the partner account PIN) set on the server, the nightly run (`sweepFeesToWallet` in `api/_fees-wallet.ts`) does both for everything from $10 (`FEES_SWEEP_MIN_USD`). The destination is always the fee wallet. If Proxim does not name the partner account, its user id is typed once on the same page (or set as `PROXIM_OWNER_USER_ID`).
- Closing an account hides it in Nαn and stops its fee. Proxim's public API has no call to delete a bank account (only cards can be closed), so the account itself stays at the partner.
- The daily run is `/api/misc?route=acct-fees` (Vercel Cron, 23:00 UTC = 00:00 Nigerian time). It needs `CRON_SECRET` and refuses to run without it. Code: `api/_acct-fees.ts` (rules and the run), `api/_acct-fees-cron.ts` (charging and telling people), `src/components/cards/AcctFeePanel.tsx` (what the person sees).


| Money | NAN fee | How it is taken |
|---|---|---|
| Naira deposit (add money with a bank transfer) | 0.6%, at most ₦15,000 | `markupBps` on the Proxim order |
| Naira payout to a bank paid from USDC held at Proxim | 0.6%, at most ₦15,000 | Taken first: a USDC transfer to NAN's account, then the payout is sent with no markup |
| Naira payout to a bank paid from held naira | 0.6%, at most ₦15,000 | Taken first: a transfer to NAN's account (Proxim converts held fiat to cover it), then the payout is sent with no markup. If the transfer cannot be covered (the naira sits where a transfer cannot reach it), the fee rides on the payout as `markupBps` instead, and the payout stops if Proxim refuses it |
| Naira payout to a bank paid straight from the wallet | 0.6%, at most ₦15,000 | `markupBps` on the Proxim order (nothing is held at Proxim to take it from first) |
| Receiving money in another currency | 3% (see current prices) | Taken from the person's account when the deposit completes |
| Payout in another currency | 3% of the payout's USD value | Taken first: a USDC transfer from the person's account to NAN's account, then the payout is sent to Proxim with no markup |

- Proxim lets a developer add 0 to 5% to a request (`markupBps`) and settles it into the developer Proxim account. Proxim's own fees are separate: 0% on naira deposits, 0.50% (at most ₦500) on naira payouts.
- Because Proxim takes a percentage, the ₦1,000 cap is met by lowering the percentage on large amounts (`nairaMarkupBps`).
- The fee is part of the request NAN sends to Proxim, so it is worked out first and Proxim never receives the request without it. If Proxim refuses the markup field (for example the key may not add a markup), the payment stops with a clear message and nothing is sent. It is never sent again without the fee. The refusal is logged as `FEE NOT APPLIED` and counted in Redis (`nan:fees:markup_refused:<day>`), so the key's markup setting can be fixed in the Proxim portal.
- Money that other people send straight into a foreign-currency account is credited by Proxim itself. NAN's 3% is taken from the person's account when the deposit completes, and again when they send money out in another currency (see below).
- Card creation and top-ups: Nαn charges 3% of the amount loaded, at least $0.10 and at most $50 (`FEE_CARD_BPS`), paid in USDC to the fee wallet before the card is loaded. A new card also pays Nαn a creation charge: $0.25 for a reusable card and $1 for a single-use card. Proxim's own card fees are separate.
- There is no switch to turn the markups off. `NAN_FEES=off` is ignored.
- Swap and bridge fees on the server (`FEE_SWAP_BPS`, `FEE_BRIDGE_BPS`) cannot be set to zero: an empty, zero or invalid value uses the default (0.3% and 0.5%).
- Buying USDC with a card or bank: if the server cannot check whether an earlier fee is unpaid, the new purchase is held back instead of waved through.
- Code: `api/_nan-fees.ts` (rules and markup), `src/lib/nan-fees.ts` (what the screens show).
- Payout in another currency, step by step: the server asks Proxim for its own quote, works out 3% (at least one cent, rounded up), transfers it to NAN's account with its own Idempotency-Key, and only then sends the payout. If the transfer fails the payout is never sent. If Proxim then refuses the payout outright, the fee is kept as credit (`nanfee:credit:<account>`) and the person's next payout uses it first. One attempt id is one fee, so a retry never pays twice. The owner's own account pays none. The payout screen shows the Nαn fee line and adds it to "You pay".
- Swaps and bridges from a browser wallet (not Circle wallets) cannot be forced by a server: the person's own browser builds and signs the transaction. Only a router contract that takes the fee on chain (or a server-built swap) can enforce it.
- Crypto is free: sending and receiving USDC, in the app or to another wallet, carries no NAN fee. Only fiat is charged: naira deposits and payouts (0.6%), money received in another currency (3%), payouts in another currency (3%), and non-naira accounts ($1 to open, $2 a month).

## Where the fees end up, and how to withdraw (admin, Fees tab)

| Fee | Where it lands |
|---|---|
| Naira deposits and payouts paid from the wallet (markup) | Partner (Proxim) account, settled by Proxim |
| Naira payouts from held balances, international payouts | Partner account (a transfer to NAN's account, taken first) |
| Cards, buying USDC with card or bank, swaps, bridges | The fee wallet on Arc (`FEE_WALLET`, else NAN's own wallet) |

- Admin, Fees: "Earned so far" adds every fiat, card and international fee counted. Counts a naira fee when its payment is paid, once per payment. "Count earlier naira payments" counts paid orders from before the tally started (only the last 30 days are kept by Proxim orders).
- "Withdraw to fee wallet" moves USDC from the partner account to the fee wallet. The destination is fixed on the server, the partner account PIN is needed each time, and the same amount twice within ten minutes is one transfer. Each withdrawal is written to the audit log.
- Fees counted in naira are an estimate of what Proxim settles; the partner account balance is the real figure.

## Funding a card from held money

- On create and top-up the person chooses what pays: their wallet (USDC) or held money (USDC, dollars and naira, including the naira account, that the payment partner holds for them). A choice with nothing in it is not shown, and a choice that cannot cover the card plus fee says "Not enough".
- The Nαn card fee is taken whichever is chosen. From the wallet: paid on chain to the fee wallet first. From held money: taken first from the held balance by a transfer to Nαn's partner account (Proxim converts held fiat to cover it), then the card is loaded. If the held money cannot cover the fee, nothing is loaded; the screen then offers to pay the fee from the wallet. A card the partner refuses outright gives the fee back as credit.
- Code: `takeCardFee` in `api/_proxim-customer.ts` (`fundFrom: 'held'`), `src/components/cards/CardSource.tsx` (the picker).

## Update (26 Dec 2026)
- A payout fee taken first is now tied to the request it was paid for (amount and recipient). Reusing a paid attempt id for a different payout is refused, so a fee cannot be skipped that way (`requestFingerprint` in `api/_nan-fee-first.ts`).
- Pay with another token or chain (`UniversalPayPanel`) now carries the same swap (0.3%) and bridge (0.5%) fee, and shows it before the wallet prompt.
- Cards no longer show a separate "card funding wallet". A card is paid from the wallet or held money, picked when the card is made or topped up.
- Still not enforceable by a server: swaps and bridges signed in a browser wallet, and Gateway transfers (signed by the person and sent to Circle).

## Update (29 Dec 2026): Proxim's wholesale schedule and NAN's own fee on top

Proxim's published schedule (`GET /api/v1/fees`) is wholesale. NAN's fee is separate and always added on top, so each rail earns NAN something after Proxim's cut.

| Rail | Proxim charges | NAN adds | How NAN's part is taken |
|---|---|---|---|
| Naira deposit | 0% | 0.6%, at most ₦15,000 | `markupBps` on the order |
| Naira payout | 0.50% (₦50 to ₦500) | 0.6%, at most ₦15,000 | fee taken first, or `markupBps` (see above) |
| Payout in another currency | partner rail fee + 0.60% (at least $0.50) | 3% | taken first from the person's account |
| Card | $1.25 reusable, $0 single use; 0.75% per load (at least $0.25) | 3% of the load (at least $0.10, at most $50), plus $0.25 reusable or $1 single use at creation | USDC to the fee wallet, or taken first from held money |
| Withdraw to another network (Proxim bridge) | $0.35 + 0.15% | 0.5% (`NETWORK_FEE_BPS`, new) | taken first by a USDC transfer to NAN's account, then the rest is bridged |
| Non-naira account, monthly | USD $2, EUR €2, GBP £2, CAD CA$2, AED 10 (billed to the partner account) | $0.50 | monthly run |
| Gasless Arc USDC transfers | $0 | $0 | none |

- Proxim's fees are paid by the person to Proxim (they are in Proxim's quote and in the card total) and are never taken out of NAN's fee. NAN's fee is an addition on every rail above.
- Cross-chain withdrawals through Proxim used to carry no NAN fee. The fee is taken first (`chargeFeeFirst`, kind `network`, at least one cent) and the bridge then carries the amount typed minus that fee, so the person pays what they typed in all. A bridge Proxim refuses outright gives the fee back as credit. The owner's own account pays none. The screen shows "Nαn fee (0.5%)" next to Proxim's network fee. Moving money to another Arc address stays free. It is not sent as `markupBps`, because Proxim's OpenAPI does not declare that field on `/bridge/transfer`.
- Checkout sessions and payment links: Proxim charges 0.75% (at most ₦1,500 or $15). NAN does not sell customer checkout through Proxim today (only the admin test checkout), so no NAN fee is added there. Savings (10% of yield) and Capital are not part of the NAN product.
- The admin Fees tab lists the network withdrawal row and Proxim's full schedule.
