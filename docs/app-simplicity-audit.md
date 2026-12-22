# NAN simplicity audit: money in, money out, balances (22 Dec 2026)

Scope: every way money enters or leaves a NAN account, and every place a balance is read. Read from code only; nothing was run against live Proxim data.

## One path for each job

| Job | The one path | Retired or merged |
|---|---|---|
| See the NAN balance | `useProximAccounts` (Home card, Add money, Send to bank) | A separate wallet-only figure inside Send to bank |
| Add naira | Add money > Naira: your account number, or a one-time transfer for an exact amount | Open on-ramp create and order routes (410), the unused OPay route, a second NGN detail sheet reached from the bank list |
| Add USDC | Add money > "Add USDC from my wallet" (to the NAN balance), or Deposit crypto (to your wallet address) | None: these are two different places the money lands |
| Pay a Nigerian bank | Send to bank: balance, PIN, Proxim pays | Open off-ramp create route (410), the wallet-sends-USDC path, the EURC conversion, the demo mode |
| Pay another currency | Send > Bank account > Send abroad (pays from the NAN balance) | Naira entered here goes to Send to bank |
| Cards, savings, capital | Cards page, same PIN as payouts | Nothing duplicated |

## Still two things that look alike (kept on purpose)
- **Deposit crypto vs Add USDC from my wallet.** The first shows an address that fills your wallet. The second moves USDC from your wallet into your NAN balance. Different destinations.
- **Unified balance vs NAN account balance.** The unified figure adds wallet funds and the NAN balance. The NAN card shows only what a bank payout can spend.
- **Fiat tab account list vs Add money > bank list.** One is a view of your accounts, the other is where to send money. NGN in the second now opens the Add money page, so the account number is shown in one place.

## Open items
- Webhook bodies are undocumented, so events only point at an order that is then re-read from Proxim.
- Send abroad still needs a funded NAN balance. It cannot take wallet USDC directly.
- Sole-trader business categories and PIN rotation are not built (see `docs/proxim-integration.md`).

## Providers and other networks (22 Dec 2026)
- **Naira and bank rails:** Proxim only. No other naira provider exists in the code.
- **Buying USDC with a card:** Circle Onramp only (`api/circle-services.ts`, `OnrampPage`).
- **USDC from other networks:** Deposit crypto and Send to network both go through the Proxim account. Every network, Arc included, pays into the NAN balance.
- **Balance:** `arcUsdc` is USDC on Arc that can be spent. USDC on Solana or still crossing is returned apart (`solanaUsdc`, `pendingBridgeUsdc`, `totalUsdc`) and shown as "on its way".
