# Questions for Proxim about business accounts

NAN now refuses to let a business account send money out, pay a bank, open accounts or make cards until its company check (KYB) reads "approved". Please confirm what Proxim itself does, so we know whether our check is the only one:

1. For a customer wallet whose `/global/kyb/:userId` status is not approved, does Proxim refuse `POST /transfers`, `POST /bridge/transfer`, `POST /offramp/bank-transfer`, `POST /payouts/naira`, `POST /global/payouts`, `POST /global/accounts` and `POST /global/cards/issue`? Which of them, and with which error code?
2. Is the exact body for `POST /global/kyb` for a customer (not the developer account) the one we send? What are the possible `status` values?
3. If the director already has a personal check on another customer, is the company check refused?
4. Does `GET /wallets/:businessUserId/balance` return `fiatBalances` and `nairaVaBalanceNgn` for that customer alone?
5. Can a business customer open an NGN account through `POST /global/accounts` without a BVN?
6. Is the monthly account charge the same for a business customer?
