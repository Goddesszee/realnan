# Send to bank (naira payouts via Proxim) - go-live checklist

1. In the Proxim developer portal, create a `prx_live_` key (Naira KYC or Business KYB must be approved) with the `offramp` and `onramp` scopes. Add it in Vercel as `PROXIM_API_KEY` (Production), never in the repo or in chat. Keep a `prx_test_` key for Preview.
2. Set the key's webhook URL to `https://nanarc.xyz/api/proxim/webhook`.
3. Optional limits in Vercel: `RAMP_MIN_NGN`, `RAMP_MAX_USDC`, `RAMP_DAILY_USDC`, `RAMP_QUOTE_MINUTES`. Check the key's markup in the portal: it is charged on every payout.
4. Set `VITE_NAIRA_RAMP=on`, redeploy.
5. First live test with a small amount (about 5 USDC) to your own bank account, once per login type: browser wallet, passkey, email/Google, and the Agent Wallet. Check:
   - the funding address is on Arc and is not a burn address,
   - the order reaches "Paid" and the bank credit arrives,
   - what the status words really are (the screen maps them in `phaseOf`, `api/_proxim-offramp.ts`),
   - whether the amount the bank receives matches the quote after Proxim's fee.
6. Confirm with Proxim: how long a funding address stays valid (the screen uses `RAMP_QUOTE_MINUTES`), and what happens if an order is funded late or with a different amount.

## Identity check (KYC)
- Everyone who sends naira to a bank must be verified first. `RAMP_KYC_FREE_USDC` (default 0) is a daily USDC allowance without a check; leave it at 0 to require it for every payout.
- Default provider is manual: the person gives name, phone and date of birth, and an admin approves or rejects under Admin > Identity checks (WhatsApp and call buttons are there). Set `KYC_PROVIDER` once an identity service adapter is added in `api/_kyc.ts`.
- Known gap: the wallet address on a payout request is not signed, so a caller could name another person's verified address. Fix before large volumes (session or signature check).
