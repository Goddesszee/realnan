# Account numbers for each currency (Proxim flow)

Every NAN user is their own Proxim customer under NAN's API key. Verification on Proxim's own site (personal or business)
is a separate thing and is never used for NAN customers.

| Currency | Steps for the person | What NAN calls on Proxim |
|---|---|---|
| NGN | 6-digit PIN, BVN or NIN, WhatsApp code, "Get my account number" | `POST /wallets`, `/naira/kyc/start`, `/naira/kyc/verify-otp`, `/naira/virtual-account` |
| USD, GBP, EUR, CAD, AED | 6-digit PIN, identity check (3 steps), wait for approval, "Open <currency> account" | `POST /wallets`, `/global/kyc`, `/global/kyc/documents` (identity, proof_of_address), poll `/global/kyc/:userId`, `POST /global/accounts` |
| Cards | Same identity check as above, then create a card | `/global/cards/*` |

Notes
- One identity check covers all of USD, GBP, EUR, CAD and AED. Each account is opened on request.
- Proxim bills monthly maintenance for each non-NGN account to the developer wallet.
- One naira account per person (Proxim warns against two NGN accounts for one person). Whichever comes first is kept: the dedicated account from the BVN or NIN check, or the global NGN account from the photo-ID check. The other is never opened for that person.
- The Proxim API key needs the `wallets`, `onramp`, `global_payouts` and `virtual_cards` features.
- A BVN, ID or email already on another Proxim record is refused by Proxim ("A record with this person already exists").
