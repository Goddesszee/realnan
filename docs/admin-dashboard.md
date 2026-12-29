# Admin dashboard

Open it from the admin entry in the app and sign in with the admin password. Everything on it is read only except the actions that were already there (support replies, identity decisions, fee withdrawals, rewards). Nothing in the user records is changed.

## Command centre (top of Overview)
- Live strip: people, active today, volume, fees earned, tickets waiting, card holders. Each tile opens its tab.
- Support tickets waiting: open and in-progress tickets, newest customer message first, with a red dot when the customer wrote last.
- Fees and how to withdraw them: four places fees end up, the live amount in each, and the steps to take it out.
  - Fee wallet on Arc (USDC). Sent from the wallet app that holds its key.
  - Partner account (naira, cards, international). Fees & Revenue, Withdraw: convert to USDC, then it goes to the fee wallet.
  - Name treasury. Treasury tab, owner wallet signs the withdrawal.
  - Sell safely (escrow) fee. Shows who the contract pays and whether that is your fee wallet.

## Users & Wallets
- Account type per person: Personal, Business (has a business workspace) or Owner (wallet linked to the business owner's own Proxim account). Filter by it, see counts, and it is in the CSV.
- Sign-in method per person: Email, Passkey or Wallet, with the wallets listed on the person's page.
- Volume, transactions, identity status, phone and name, as before.

Account type is read from the saved partner records (`proxim:cust:<env>:<wallet>` and `:business`) and cached for two minutes. If those cannot be read, everyone shows as Personal.
