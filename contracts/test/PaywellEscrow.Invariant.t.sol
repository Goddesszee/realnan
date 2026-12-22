// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {PaywellEscrow} from "../PaywellEscrow.sol";
import {PwTestUSDC} from "../test-helpers/PaywellMocks.sol";
import {PaywellEscrowTestBase} from "./PaywellEscrow.Base.t.sol";

/// @dev Bounded action surface for the invariant fuzzer. `escrowOwner` is the deployer (the test contract).
contract PaywellEscrowHandler is Test {
    PaywellEscrow public escrow;
    PwTestUSDC public usdc;
    address public escrowOwner;
    address public buyer;
    address public merchant;
    address public feeRecip;
    address public other;

    constructor(
        PaywellEscrow _escrow,
        PwTestUSDC _usdc,
        address _owner,
        address _buyer,
        address _merchant,
        address _feeRecip,
        address _other
    ) {
        escrow = _escrow;
        usdc = _usdc;
        escrowOwner = _owner;
        buyer = _buyer;
        merchant = _merchant;
        feeRecip = _feeRecip;
        other = _other;
    }

    function _pick(uint256 seed) internal view returns (bool ok, uint256 id) {
        uint256 n = escrow.nextOrderId();
        if (n == 0) return (false, 0);
        return (true, seed % n);
    }

    function _status(uint256 id) internal view returns (PaywellEscrow.OrderStatus s) {
        (,,,,, s,) = escrow.orders(id);
    }

    function create(uint256 amount) external {
        amount = bound(amount, 1, 500e6);
        vm.prank(buyer);
        escrow.createOrder(merchant, amount);
    }

    function confirm(uint256 seed) external {
        (bool ok, uint256 id) = _pick(seed);
        if (!ok || _status(id) != PaywellEscrow.OrderStatus.Created) return;
        vm.prank(buyer);
        escrow.confirmOrder(id);
    }

    function dispute(uint256 seed) external {
        (bool ok, uint256 id) = _pick(seed);
        if (!ok || _status(id) != PaywellEscrow.OrderStatus.Created) return;
        (,,,, uint256 createdAt,,) = escrow.orders(id);
        if (block.timestamp >= createdAt + 3 days) return;
        vm.prank(buyer);
        escrow.disputeOrder(id);
    }

    function release(uint256 seed) external {
        (bool ok, uint256 id) = _pick(seed);
        if (!ok || _status(id) != PaywellEscrow.OrderStatus.Created) return;
        (,,,, uint256 createdAt,,) = escrow.orders(id);
        if (block.timestamp < createdAt + 3 days) return;
        escrow.releaseAfterTimeout(id);
    }

    function resolveMerchant(uint256 seed) external {
        (bool ok, uint256 id) = _pick(seed);
        if (!ok || _status(id) != PaywellEscrow.OrderStatus.Disputed) return;
        vm.prank(escrowOwner);
        escrow.resolveDisputeToMerchant(id);
    }

    function resolveBuyer(uint256 seed) external {
        (bool ok, uint256 id) = _pick(seed);
        if (!ok || _status(id) != PaywellEscrow.OrderStatus.Disputed) return;
        vm.prank(escrowOwner);
        escrow.resolveDisputeToBuyer(id);
    }

    function cancel(uint256 seed) external {
        (bool ok, uint256 id) = _pick(seed);
        if (!ok || _status(id) != PaywellEscrow.OrderStatus.Created) return;
        (,,,, uint256 createdAt,,) = escrow.orders(id);
        if (block.timestamp >= createdAt + 1 hours) return;
        vm.prank(buyer);
        escrow.cancelOrder(id);
    }

    function refundAfterTimeout(uint256 seed) external {
        (bool ok, uint256 id) = _pick(seed);
        if (!ok || _status(id) != PaywellEscrow.OrderStatus.Disputed) return;
        (,,,,,, uint256 disputedAt) = escrow.orders(id);
        if (block.timestamp < disputedAt + 14 days) return;
        vm.prank(buyer);
        escrow.claimRefundAfterDisputeTimeout(id);
    }

    function claim(uint256 who, bool toOther) external {
        address a = who % 2 == 0 ? merchant : feeRecip;
        if (escrow.claimable(a) == 0) return;
        vm.prank(a);
        if (toOther) escrow.claimTo(other);
        else escrow.claim();
    }

    function donate(uint256 amount) external {
        usdc.mint(address(escrow), bound(amount, 0, 50e6));
    }

    function emergencyWithdraw(uint256 amount) external {
        uint256 bal = usdc.balanceOf(address(escrow));
        uint256 reserved = escrow.lockedBalance() + escrow.totalClaimable();
        if (bal <= reserved) return;
        amount = bound(amount, 1, bal - reserved);
        vm.prank(escrowOwner);
        escrow.emergencyWithdraw(address(usdc), other, amount);
    }

    function warp(uint256 dt) external {
        skip(bound(dt, 0, 5 days));
    }
}

contract PaywellEscrowInvariantTest is PaywellEscrowTestBase {
    PaywellEscrowHandler internal handler;

    function setUp() public override {
        super.setUp();
        handler = new PaywellEscrowHandler(escrow, usdc, address(this), buyer, merchant, feeRecip, other);
        usdc.mint(buyer, 1_000_000e6);
        targetContract(address(handler));
    }

    /// @dev USDC held always covers locked order funds plus unclaimed credits.
    function invariant_BalanceCoversLockedPlusClaimable() public view {
        assertGe(usdc.balanceOf(address(escrow)), escrow.lockedBalance() + escrow.totalClaimable());
    }

    /// @dev totalClaimable is exactly the sum of all individual credits.
    function invariant_TotalClaimableEqualsSumOfCredits() public view {
        assertEq(escrow.totalClaimable(), escrow.claimable(merchant) + escrow.claimable(feeRecip));
    }
}
