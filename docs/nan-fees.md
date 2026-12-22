# What NAN earns on deposits and payouts (22 Dec 2026)

| Money | NAN fee | How it is taken |
|---|---|---|
| Naira deposit (add money with a bank transfer) | 0.6%, at most ₦1,000 | `markupBps` on the Proxim order |
| Naira payout to a bank (USDC or held naira) | 0.6%, at most ₦1,000 | `markupBps` on the Proxim payout |
| Converting held USD, EUR, GBP, CAD or AED to USDC | 3% | `markupBps` on the conversion |
| Payout in another currency | 3% | `markupBps` on the payout |

- Proxim lets a developer add 0 to 5% to a request (`markupBps`) and settles it into the developer Proxim account. Proxim's own fees are separate: 0% on naira deposits, 0.50% (at most ₦500) on naira payouts.
- Because Proxim takes a percentage, the ₦1,000 cap is met by lowering the percentage on large amounts (`nairaMarkupBps`).
- If Proxim rejects the request because of the markup field, the request is sent again once without it, so a payment is never blocked by fee setup. Check the first live deposit and payout in the Proxim portal to confirm the markup was settled.
- Money that other people send straight into a foreign-currency account is credited by Proxim itself, so NAN has no request to attach a fee to at that moment. The 3% is taken when that money is converted or paid out. Converting "everything held" at once carries no fee.
- Card creation and top-ups carry Proxim's own fees only.
- Turn all NAN markups off with the server variable `NAN_FEES=off`.
- Code: `api/_nan-fees.ts` (rules and markup), `src/lib/nan-fees.ts` (what the screens show).
