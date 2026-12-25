# Nαn wallets hold the money. The payment partner only runs bank accounts and cards.

Applies to personal and business accounts.

## The rule

- All USDC and EURC are spent from, and received into, the person's own Nαn wallet on Arc (business: the business wallet).
- The payment partner (Proxim) only runs fiat bank accounts (naira, USD, EUR, GBP and others) and cards. It holds no dollars for anyone in advance.

## How money moves

| What the person does | What happens |
|---|---|
| Receives a bank deposit (naira or any currency), a card refund, or crypto sent to the partner's address | The partner credits it on its side. The app then asks the server to `settle`: held currencies are converted to USDC and everything on Arc is sent to the person's own wallet. No PIN is needed, because the server fixes the destination (personal: the wallet; business: the registered business wallet). A request can never name another address. |
| Creates or tops up a card, sends abroad, sends USDC to another network | The shortfall is sent from the Nαn wallet to the partner just before the action (`useWalletFunding`). `settle-hold` stops the money sent over from being swept back before the action uses it (10 minutes). |
| Sends to a Nigerian bank | Paid from the wallet's USDC (an order with a deposit address), or from naira held in the naira account. Whichever holds enough can pay. |
| Moves money between personal and business | A plain USDC transfer between the two Nαn wallets, approved with the wallet's PIN, passkey or connected wallet. |

## Limits worth knowing

- `settle` runs when the app reads the balance (open app, or the partner reports a change). A deposit made while the app is closed lands in the wallet the next time it is opened.
- A business account is only settled once its business wallet exists and is registered (`register-biz-wallet`, called automatically when the wallet is found).
- The business owner's own partner account (linked from the admin page) is spent with a PIN set on the partner, so it is never swept without one.
- EURC held on the partner's side is not swept yet.
- Held amounts below the smallest worth moving (USD 1, USDC 0.50, and similar for other currencies) stay put.

## Business and agent wallets: one owner, signed in until logout

- **One owner.** The first account to set up a business wallet or an Agent Wallet owns it for good. Anyone else who tries to add it is told it belongs to another user, and an account cannot swap its wallet for a different one. Logging out of the wallet only ends its session; the wallet stays the owner's.
- **Stays signed in.** The server keeps each wallet's Circle session sealed beside the account (business: `auth:circlebiz:<uid>`, agent: `auth:circleagent:<uid>`) and refreshes it. The app renews both in the background while it is open, so neither signs the person out. Only logging out of the Agent Wallet, or signing out everywhere, ends them (a saved session also lapses after 90 days unused, or if Circle refuses to refresh it).
- **Wallets that already exist** are claimed by their owner the first time they open them.
- **Browser-wallet users** have a Nαn account from signing in, so they create a business wallet the same way as passkey users: an email code and a PIN that makes a separate Circle wallet.
- **Releasing a wallet (a lost account).** Delete `auth:walletowner:<address>` and `auth:bound:<business|agent>:<uid>` (and the saved session key above) in Redis. The wallet can then be set up by its new account.
