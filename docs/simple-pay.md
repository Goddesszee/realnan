# Simple, safe paying (31 Dec 2026)

One pay screen for Nαn names, payment links, pay requests, split shares and invoices.

- **Safety strip** under the amount: who is being paid (name and @handle), that the amount is set by them and cannot be changed, and that Nαn never asks for a PIN by message.
- **Three choices:** Pay with my Nαn account (opens Nαn filled in; confirm with PIN), Pay by bank transfer, Pay by card. Wallet, Any chain, Scan QR and Copy address are under "More ways to pay".
- **Pay by bank transfer, one currency at a time:** the payer picks one of the recipient's accounts (naira first, then USD, EUR, GBP and the rest), sees the exact amount to send in that currency and the details to copy. A small-amount note appears for non-naira accounts under $5 (the receiving bank keeps a fee). The payment is noticed automatically.
- **Money received keeps the existing rules:** naira has its own fee; money received in USD, EUR and similar owes the 3%, taken when it converts to USDC, before it reaches the wallet.
- **Paid tracking:** when money arrives in the creator's wallet it marks one open split share (same amount and coin, after the split was made, oldest first) or one open payment request (up to 2% short) as paid, once per transaction, and sends a notification.
- The full list of bank accounts is kept for the printed copy only (`pay-printonly`).
