# Fee security audit (24 Dec 2026)

## Result in one line
The 3% card fee is now enforced by the server, on the chain's own records. Swap and bridge fees on a browser wallet cannot be enforced by any server. Two fees are not collected (buy-USDC 1%, marketplace 2% vs the contract's 1%).

## Revenue wallet
- `0xCF81a5B4D6b205B6Ba805b418388e388513eF9C2`, in `src/lib/nan-wallet.ts`.
- On Arc mainnet it is an ordinary wallet (no contract code), has sent 48 transactions, and holds 0.099481 USDC.
- It is the `owner()` and the `feeRecipient()` of the escrow contract `0xcbfd97D01d1a3896bf1C899304106D60F1876d80` (both read from the chain).
- Before this change agent payments were sent to `0x5B12...Ef42`, the wallet shared by every Arc Studio user, which cannot be withdrawn from. All six agents now pay the fee wallet.

## Fee by fee: who enforces it
| Fee | Rate | Enforced by | Can a user bypass it? | Evidence |
| --- | --- | --- | --- | --- |
| Card creation and top-up | 2% | Server (`api/_card-fee.ts`, `api/_proxim-customer.ts`) | No. The server will not call the card partner until the payment is read on Arc | `tests/card-fee.test.ts` (11 tests); 3 changes to the code made the tests fail as expected |
| Marketplace escrow | 1% (contract constant `FEE_BPS = 100`) | The contract, inside `createOrder` | No. Direct contract calls compute the same fee | 87 Foundry tests pass, including invariants; `FEE_BPS` read from the chain = 100 |
| Naira 0.6% (max N1,000) and other currencies 3% | | Server sets Proxim `markupBps` | Not from the browser. If Proxim refuses the markup the payment goes ahead without it; this is now logged as FEE NOT COLLECTED and counted in Redis | `tests/nan-fees.test.ts`, `tests/proxim-*.test.ts` |
| Swap 0.3%, bridge 0.5% on a Circle wallet | | Server (`api/wallet.ts`) sets `customFee` | No | `tests/` pass; fee wallet now always valid |
| Swap 0.3%, bridge 0.5% on a browser wallet | | The browser builds and signs the transaction | **Yes.** Modified browser code can drop the fee. No server can stop a user sending their own transaction | Not enforceable |
| Buy USDC with a card (Circle onramp) | 1% shown | Nothing | The fee is displayed but never collected | `api/onramp-session.ts` has no collection step |
| Agent payments | per agent price | The payer sends to the registered address | n/a | Registry now points to the fee wallet |

## How the card fee works
1. `card-fee-quote`: the server returns the amount (3% of the load, rounded up, in micro-USDC), the wallet, and a quote id. The browser's own numbers are ignored.
2. The person pays that USDC on Arc.
3. `card-fee-claim`: the server reads the transaction on Arc. It must hold a USDC Transfer from the person's wallet to the fee wallet, made after the quote, for at least the quoted amount. Each transaction can be claimed once, ever. The amount paid becomes credit.
4. `card-issue` and `card-topup`: the server takes the fee out of the credit before calling the card partner. The same attempt id never pays twice (it is bound to the action, card and amount). A load the partner refuses outright gives the fee back. A load that may have gone through (timeout, server error) keeps the fee for that attempt.
5. Live check: `verifyUsdcTransfer` was run against a real USDC transfer on Arc mainnet. Right payer and payee returned the exact amount (18,924 micro-USDC); wrong payer, wrong payee, and an unknown hash were refused.

## Tests run
- Whole suite: 256 pass, 0 fail. `tsc` and `oxlint`: clean.
- Escrow contract: 87 Foundry tests pass.
- Not tested: a real card fee payment on mainnet (no funded wallet in this sandbox, and Arc Studio does not transact on mainnet), the real Proxim card partner, a real browser wallet.

## Still needs configuration or a decision
- Redis must be set (the server refuses card actions without it).
- `FEE_WALLET` / `VITE_FEE_WALLET` `FEE_CARD_BPS` and `FEE_CARD_MAX_USD` are optional; leave them unset to use the wallet above, 3% and a $10 cap.
- Decide on the buy-USDC 1% (remove the display, or find another way to collect it).
- `src/lib/fees.ts` says marketplace 2%, the deployed escrow contract takes 1% and cannot change it. A new contract would be needed for 2%.
- A user who pays the card fee and never loads a card keeps the credit; it is used on the next load. There is no refund path.


## Update (24 Dec 2026, later): every fee now routes to one wallet
- Wallet: `0xCF81a5B4D6b205B6Ba805b418388e388513eF9C2` (also the escrow contract's `feeRecipient()`, read from the chain). `FEE_WALLET` or `VITE_FEE_WALLET` can change it, but only to a valid address.
- Marketplace: app and contract both 1%. The app's rate is fixed (`src/lib/fees.ts`).
- Buy USDC, 1%: now collected. After a purchase the browser reports the deposit transaction, the server reads the amount from the chain and records a fee due (1%, rounded up). The person pays it to the fee wallet, the server reads that payment on the chain, and no new onramp session is minted while a fee of one cent or more is due (`api/_onramp-fee.ts`, route `/api/onramp-fee`). Each deposit and each payment counts once, and a payment cannot also pay the card fee.
- Express `/api/appkit/swap` and `/api/appkit/bridge` now add the same swap and bridge fee as the Vercel functions (`api/_fee-config.ts`).
- Removed a `skipPlatformFee` flag the browser could send to `api/wallet.ts` to skip the bridge fee.
- Admin fee panel shows the real fee wallet instead of a "not set" warning.

Still not caught: a person who closes the page before the deposit is reported, buys into a different account or wallet, or buys through an invoice or payment-request page (USDC goes to the merchant, not their wallet). Swap and bridge fees on a browser wallet can still be removed by modified client code.
