# PIN rules for Proxim calls (22 Dec 2026)

| Wallet | Cards (issue, top-up, unload) | Card details | Payouts, withdrawals, conversions, moves |
|---|---|---|---|
| Business owner account (`-2430174323`, or any wallet linked to it) | 4-digit Proxim PIN sent | 4-digit Proxim PIN sent | 4-digit Proxim PIN sent |
| Customer wallet made with `POST /wallets` (for example `-2718609894`) | No PIN sent, none asked | NAN checks the PIN, none sent | NAN checks the PIN, none sent |

- NAN keeps a salted hash of a customer's PIN (made when the wallet is set up) and checks it before showing card details or spending.
- A wallet made before NAN kept a hash has nothing to check against. Proxim does not need its PIN, so none is sent, and the PIN typed on the first spend becomes the wallet's PIN once that payment goes through.
- The business owner account's PIN is the one set on Proxim. If it is forgotten, change it in Proxim (Profile).
- Which mode applies is decided on the server (`ownerPin` and `pinGate` in `api/_proxim-customer.ts`). The card list reply carries `pinMode` so the card screens ask for the owner PIN only when it is needed.
