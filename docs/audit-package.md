# Nαn smart contract audit package

Prepared for an independent security review and for the Circle Developer Grants application (audit funding).
Items marked **CONFIRM** must be checked by the team before this is sent.

## 1. What to audit

| Contract | File | Lines | Purpose |
| --- | --- | --- | --- |
| PaywellEscrow | `contracts/PaywellEscrow.sol` | 366 | Protected payments in USDC: a buyer locks funds, the merchant is paid on confirmation, disputes are resolved by the owner, and either side can use timeouts |
| NANNameRegistry | `contracts/NANNameRegistry.sol` | 277 | Paid, expiring Nαn names (`@name`) with commit-reveal registration, renewal, primary name, and pruning of expired names |

Both are built on OpenZeppelin `Ownable` and `ReentrancyGuard`. Neither uses inline assembly (checked by a source scan). Solidity `^0.8.20`.

**Source to freeze:** git commit `9694e5f` was the latest when this was written. **CONFIRM** the commit you submit, and make no contract changes while the review runs.

## 2. Deployments (Arc mainnet)

| Contract | Address | Notes |
| --- | --- | --- |
| PaywellEscrow | `0xcbfd97D01d1a3896bf1C899304106D60F1876d80` | Deployed from the owner's own wallet, Dec 2026. Fee 100 bps (1%). Owner and fee recipient are the deployer wallet |
| NANNameRegistry | `0x7b839c3bE9394b2a6baC286776f37042609f83b2` | USDC is the payment token |

USDC on Arc: `0x3600000000000000000000000000000000000000`. Circle token messenger used by the escrow: `0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d`. (Source: project notes in `AGENTS.md`. **CONFIRM** against the explorer.)

## 3. How the escrow works (for the reviewer)

- `createOrder(merchant, amount)`: buyer pays USDC into the contract. A 1% fee is recorded. `lockedBalance` rises by the amount.
- `confirmOrder`: buyer releases funds. Merchant and fee recipient are credited (`claimable`), then claim with `claim()` or `claimTo(address)`.
- `cancelOrder`: buyer can cancel within 1 hour (`CANCEL_WINDOW`).
- `disputeOrder`: buyer can dispute inside a window; a disputed order is resolved by the owner (`resolveDisputeToMerchant`, `resolveDisputeToBuyer`).
- `releaseAfterTimeout`: after 3 days (`DISPUTE_TIMEOUT`) the order can be released without the buyer.
- `claimRefundAfterDisputeTimeout`: if the owner does not resolve a dispute within 14 days (`DISPUTE_RESOLUTION_TIMEOUT`), the buyer can take a refund. This removes the risk of funds stuck for ever.
- Accounting: `lockedBalance` (funds in open orders) and `totalClaimable` (unclaimed credits). Owner functions may only touch funds above `lockedBalance + totalClaimable`.
- Owner-only: `ownerRefundOrder`, `resolveDispute*`, `cctpBurnAndTransfer` (bridge unlocked USDC out through Circle's cross-chain transfer), `setFeeRecipient`, `setTokenMessenger`, `emergencyWithdraw` (unlocked funds only), `transferOwnership`, `renounceOwnership`.

## 4. How the name registry works

- Names are registered in two steps to stop front-running: `commit(hash)`, wait the delay, then `register(name, duration, salt)`.
- `renew`, `setPrimaryName`, `pruneExpired`, and owner `updatePrices` and `withdraw` (revenue).
- Each address may hold a limited number of names (a cap is enforced). Expired names are filtered out.

## 5. Trust model and known design decisions

- The escrow **owner is a single wallet**. The owner decides disputes and can change the fee recipient and the token messenger. Reviewers should assess this centralisation and whether a multisig or timelock is needed. **CONFIRM** the plan.
- The owner can send unlocked USDC to another chain through the token messenger. The destination is chosen by the owner.
- Disputes are resolved by the owner, with a 14-day buyer refund fallback.
- Prices and fees are fixed by constants (escrow) or owner-set values (registry).

## 6. Testing already done

- Foundry tests in `contracts/test/` (9 files): unit tests for escrow and name registry, plus invariant tests (locked balance plus claimable credits never exceeds the contract balance; total claimable equals the sum of credits), run for 256 runs of 128,000 calls each.
- Run: `forge test` from the project root. **CONFIRM** it passes on the frozen commit.
- Internal reviews (not independent): `docs/mainnet-readiness-oct2026.md`, `docs/mainnet-readiness-oct13-2026.md`, `docs/security-review.md`, `docs/funds-audit.md`. The critical and high findings from these were fixed: escrow accounting for locked funds, the dispute lock-up timeout, front-runnable registration, and unbounded name lists.

## 7. Questions for the auditor

1. Can any path let the owner or any other party take funds that belong to open orders or unclaimed credits?
2. Is the accounting (`lockedBalance`, `totalClaimable`) correct across every state transition, including partial or repeated calls?
3. Are the timeouts and windows safe against timestamp manipulation or griefing?
4. Is the commit-reveal scheme sound (commitment expiry, replay, ownership of commitments)?
5. Are there token-handling risks (non-standard ERC-20 return values, fee-on-transfer tokens) given the contract uses USDC on Arc?
6. Is the owner key model acceptable for mainnet, and what is the recommended setup?

## 8. Suggested text for the grant application

> We have not had an independent audit yet and are requesting audit funding. Scope: two Solidity contracts on Arc mainnet, an escrow contract (about 370 lines) and a name registry (about 280 lines). So far we have done internal security reviews and fixed the critical and high findings, including escrow accounting for locked funds, a dispute timeout so funds cannot be stuck, and commit-reveal name registration. We have 9 Foundry test files, including invariant tests, all passing. We plan to complete an external audit as an early milestone, before holding significantly more user funds, and to publish the report.

## 9. Before sending

- [ ] Freeze the commit and record its hash here.
- [ ] Re-run `forge test` and keep the output.
- [ ] Confirm the addresses and owner wallet on the explorer.
- [ ] Decide on a multisig for the owner role, or explain why not.
- [ ] Add a contact person and a preferred start date.
