# What NAN earns on deposits and payouts (22 Dec 2026)

| Money | NAN fee | How it is taken |
|---|---|---|
| Naira deposit (add money with a bank transfer) | 0.6%, at most ₦1,000 | `markupBps` on the Proxim order |
| Naira payout to a bank paid from USDC held at Proxim | 0.6%, at most ₦1,000 | Taken first: a USDC transfer to NAN's account, then the payout is sent with no markup |
| Naira payout to a bank paid from held naira | 0.6%, at most ₦1,000 | Taken first: a transfer to NAN's account (Proxim converts held fiat to cover it), then the payout is sent with no markup. If the transfer cannot be covered (the naira sits where a transfer cannot reach it), the fee rides on the payout as `markupBps` instead, and the payout stops if Proxim refuses it |
| Naira payout to a bank paid straight from the wallet | 0.6%, at most ₦1,000 | `markupBps` on the Proxim order (nothing is held at Proxim to take it from first) |
| Receiving money in another currency, and converting it to USDC | Free | none |
| Payout in another currency | 3% of the payout's USD value | Taken first: a USDC transfer from the person's account to NAN's account, then the payout is sent to Proxim with no markup |

- Proxim lets a developer add 0 to 5% to a request (`markupBps`) and settles it into the developer Proxim account. Proxim's own fees are separate: 0% on naira deposits, 0.50% (at most ₦500) on naira payouts.
- Because Proxim takes a percentage, the ₦1,000 cap is met by lowering the percentage on large amounts (`nairaMarkupBps`).
- The fee is part of the request NAN sends to Proxim, so it is worked out first and Proxim never receives the request without it. If Proxim refuses the markup field (for example the key may not add a markup), the payment stops with a clear message and nothing is sent. It is never sent again without the fee. The refusal is logged as `FEE NOT APPLIED` and counted in Redis (`nan:fees:markup_refused:<day>`), so the key's markup setting can be fixed in the Proxim portal.
- Money that other people send straight into a foreign-currency account is credited by Proxim itself, and converting it to USDC is free. NAN's 3% is taken only when the person sends money out in another currency (see below).
- Card creation and top-ups: Nαn charges 3% of the amount loaded, at most $10 a load (`FEE_CARD_BPS`, `FEE_CARD_MAX_USD`), paid in USDC to the fee wallet before the card is loaded. Proxim's own card fees are separate.
- There is no switch to turn the markups off. `NAN_FEES=off` is ignored.
- Swap and bridge fees on the server (`FEE_SWAP_BPS`, `FEE_BRIDGE_BPS`) cannot be set to zero: an empty, zero or invalid value uses the default (0.3% and 0.5%).
- Buying USDC with a card or bank: if the server cannot check whether an earlier fee is unpaid, the new purchase is held back instead of waved through.
- Code: `api/_nan-fees.ts` (rules and markup), `src/lib/nan-fees.ts` (what the screens show).
- Payout in another currency, step by step: the server asks Proxim for its own quote, works out 3% (at least one cent, rounded up), transfers it to NAN's account with its own Idempotency-Key, and only then sends the payout. If the transfer fails the payout is never sent. If Proxim then refuses the payout outright, the fee is kept as credit (`nanfee:credit:<account>`) and the person's next payout uses it first. One attempt id is one fee, so a retry never pays twice. The owner's own account pays none. The payout screen shows the Nαn fee line and adds it to "You pay".
- Swaps and bridges from a browser wallet (not Circle wallets) cannot be forced by a server: the person's own browser builds and signs the transaction. Only a router contract that takes the fee on chain (or a server-built swap) can enforce it.
- Crypto is free: sending and receiving USDC, in the app or to another wallet, carries no NAN fee. Only fiat is charged: naira deposits and payouts (0.6%) and payouts in another currency (3%). Receiving money in another currency and converting it to USDC are free.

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
