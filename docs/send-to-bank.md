# Send to bank (naira payouts) - go-live checklist

1. Paycrest: sign up as a Sender at app.paycrest.io and finish business verification (KYB).
2. Copy the API key and API secret. In Vercel add `PAYCREST_API_KEY` and `PAYCREST_API_SECRET` (Production), never in the repo or in chat.
3. In the Paycrest dashboard, Settings > Webhooks, set `https://nanarc.xyz/api/naira-ramp?action=webhook`.
4. Optional limits and fee in Vercel: `RAMP_MIN_NGN`, `RAMP_MAX_USDC`, `RAMP_DAILY_USDC`, `RAMP_FEE_PERCENT` (paid to `FEE_WALLET`).
5. Set `VITE_NAIRA_RAMP=on`, redeploy.
6. First live test with a small amount (about 5 USDC) to your own bank account, once per login type:
   browser wallet, passkey, email/Google. Check: the order reaches "Paid", the bank credit arrives, and the
   bank reference shows on the receipt.
7. Check what happens on a short deposit: the bridge amount is raised for Circle's fees, but confirm with a
   real order that Paycrest credits it in full. If it is ever short, Paycrest refunds to the refund address
   (the user's wallet on Base).

Open questions to confirm with Paycrest: whether an order can be paid slightly over the quoted amount, the
order validity window (the quote screen shows a countdown), and whether Arc will be supported directly.


## Identity check (KYC)
- Everyone who sends naira to a bank must be verified first. `RAMP_KYC_FREE_USDC` (default 0) is a daily USDC allowance without a check; leave it at 0 to require it for every payout.
- Default provider is manual: the person gives name, phone and date of birth, and an admin approves or rejects under Admin > Identity checks (WhatsApp and call buttons are there). Set `KYC_PROVIDER` once an identity service adapter is added in `api/_kyc.ts`.
- Ask Paycrest what they require from you for end-user KYC at your volumes, and whether results from your own provider are accepted.
- Known gap: the wallet address on a payout request is not signed, so a caller could name another person's verified address. Fix before large volumes (session or signature check).
