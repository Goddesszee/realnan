# Security review and fixes (December 2026)

Scope: sign-in, and whether one person can reach another person's data or money. Done by reading the code and by tests.
Nothing was tried on a live server, a real phone, or with real money.

## The rule that was missing

A wallet address, an email, or a header the page sends is not proof of who is asking. Addresses are public. Every route that keeps a
person's data now asks one question first: is the caller signed in (the HttpOnly cookie from `/api/auth`), and is the wallet named on
the request one of that account's own wallets? The check lives in `api/_caller.ts` and is used by the routes below.

## Fixed

| Area | Before | Now |
|---|---|---|
| Invoices | Anyone could overwrite any invoice and point the payment to their own wallet | Only the wallet that made an invoice can change or delete it. Owner and owner email come from the sign-in. The public pay link no longer shows the owner or the customer's email |
| Payment requests, recurring payments, group requests, agent state | Read and written by anyone who named an address | Signed in, and the wallet must be on the caller's account. Updates accept only listed fields |
| Fake login tokens | A made-up token, or an email or wallet wrapped in base64, counted as that person | Removed. Only the signed-in cookie or a code-login record the server wrote counts |
| Support tickets, notifications, profile, identify | Keyed by a wallet header or an address in the request | Keyed by the signed-in account. Old tickets filed under a wallet stay visible to that wallet's owner |
| Disputed orders | Anyone could post a "buyer" or "seller" statement | The caller must own the buyer or seller wallet of that order on chain |
| Cards and bank setup | Anyone could set up a wallet they do not own before the owner did | Setup needs a sign-in that owns the wallet |
| Bank payout history and starting a payout | Public by wallet address, including the account holder's full name | Signed in and owner only |
| Wrong PINs on cards and payouts | Counted per action, about 1,400 guesses a day | One shared counter: five wrong PINs lock spending for 30 minutes |
| Email codes | Unlimited guesses, unlimited sends | Five wrong guesses delete the code. Sends limited per email and per person |
| Activity history, referrals, rewards, push alerts | Open by address. Rewards could be minted | Owner only. Push alerts only to real browser push services |
| Onramp (add money by card) | Anyone could start a session to any address | Signed in, and the money goes to the caller's own wallet |
| Spending guard | Anyone could fill or read any wallet's ledger | Signed in. A wallet's ledger belongs to the first account that uses it. Saved limits win over numbers the page sends |
| AI chat, paid services, agent registry | Open to the internet, using the app's AI and search keys | Signed in, rate limited. Registering needs a sign-in. Approving or suspending an agent is admin only. New agents are not listed until approved |
| Recurring-payment job, push scan | Ran for anyone when no secret was set. The job could pay from a platform wallet | Both refuse without `CRON_SECRET`. The platform-wallet payment path is removed |
| Admin token | Signed with the admin password, and the password could be read from a public setting | Signed with a separate secret. The public-setting fallback is removed |
| Invoice claim emails | HTML could be injected into the email to the merchant | Every value is escaped. Claims are limited per person and per invoice |
| Invoice and QR print pages | Text from an invoice could run as page code | All text is escaped |
| CORS | Any website could call most routes | Only the app's own pages. Pay links stay open for reading |
| Headers | No Content-Security-Policy | Added `object-src 'none'`, `base-uri`, `frame-ancestors` and a Permissions-Policy (script sources are not restricted, see below) |
| Railway server | Swap, bridge, referral and rewards routes open and able to move real funds | Swap and bridge are off unless `ENABLE_APPKIT_ROUTES=1`. The rest need a sign-in and the caller's own wallet. Same checks as above on invoices, payment requests, support, push, activity |
| `.gitignore` | Only `.env` and `.env.local` | Also `.env.*`, `.vercel/`, `*.pem`, recovery files |

## Not fixed, and why

- The Proxim device code is still kept in the browser and is checked together with the wallet address, not with the sign-in. Setup now needs the sign-in, but later card and bank calls do not.
- Wallets made before NAN kept a PIN record take the first PIN typed as their PIN (by design for old wallets).
- A card top-up fee can be skipped if Proxim forgets an idempotency key before 7 days. Proxim's retention is not known.
- The 1% add-money fee is only recorded when the browser reports the deposit. Reading deposits from Proxim's webhook is not built.
- Agent wallet limits and the `confirmed` flag still come from the page. The owner's PIN is the real protection there.
- `api/wallet.ts` accepts a Circle token on its own, without the sign-in. A leaked token would still work.
- Linking an existing Proxim account by email may show its accounts without a code if Proxim replies "already owned". Not confirmed against Proxim.
- Webhook replay controls come from unsigned headers (low impact).
- No `script-src` in the Content-Security-Policy. It needs testing with the Circle, Google and onramp pages first.
- The Railway server's chat, marketplace and Circle wallet routes were not changed.
- The Solidity audit of the escrow and name registry did not run. Only the escrow's admin functions were read: the owner can refund orders and settle disputes, but cannot send escrowed funds to themselves.

## What you may notice

- A person whose connected wallet is not linked to their NAN account will no longer sync invoices, payment requests or card setup for that wallet. They need to sign in with the account that owns it.
- Admin sign-in uses `ADMIN_SESSION_SECRET`, or `AUTH_SECRET`, or the Circle key if neither is set.
- The recurring-payment job and `/api/push-scan` stop running until `CRON_SECRET` is set.
