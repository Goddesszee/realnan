// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {PaywellEscrow} from "../PaywellEscrow.sol";
import {PaywellEscrowTestBase} from "./PaywellEscrow.Base.t.sol";

contract PaywellEscrowDisputeTest is PaywellEscrowTestBase {
    event OrderDisputed(uint256 indexed orderId, address indexed buyer);
    event OrderRefunded(uint256 indexed orderId, address indexed buyer, uint256 amount);
    event DisputeTimeoutRefund(uint256 indexed orderId, address indexed buyer, uint256 amount);

    uint256 internal constant WINDOW = 3 days;
    uint256 internal constant RESOLUTION = 14 days;

    function test_Dispute_SetsDisputedAtAndStatus() public {
        uint256 id = _create();
        assertEq(_disputedAt(id), 0);

        skip(1 days);
        vm.expectEmit(true, true, false, false, address(escrow));
        emit OrderDisputed(id, buyer);
        _dispute(id);

        assertEq(_disputedAt(id), block.timestamp);
        assertGt(_disputedAt(id), _createdAt(id));
        assertEq(uint8(_status(id)), uint8(PaywellEscrow.OrderStatus.Disputed));
    }

    function test_Dispute_LastSecondBeforeDeadlineSucceeds() public {
        uint256 id = _create();
        vm.warp(_createdAt(id) + WINDOW - 1);
        _dispute(id);
        assertEq(_disputedAt(id), _createdAt(id) + WINDOW - 1);
    }

    function test_RevertDispute_AtReleaseDeadline() public {
        uint256 id = _create();
        vm.warp(_createdAt(id) + WINDOW);
        vm.prank(buyer);
        vm.expectRevert(bytes("dispute window has passed"));
        escrow.disputeOrder(id);
    }

    function test_RevertDispute_AfterReleaseDeadline() public {
        uint256 id = _create();
        vm.warp(_createdAt(id) + WINDOW + 1 days);
        vm.prank(buyer);
        vm.expectRevert(bytes("dispute window has passed"));
        escrow.disputeOrder(id);
        // order is still releasable by anyone, merchant gets credit
        escrow.releaseAfterTimeout(id);
        assertEq(escrow.claimable(merchant), AMOUNT - FEE);
    }

    function test_RevertDispute_AfterReleaseAlreadyHappened() public {
        uint256 id = _create();
        skip(WINDOW);
        escrow.releaseAfterTimeout(id);
        vm.prank(buyer);
        vm.expectRevert(bytes("order not active"));
        escrow.disputeOrder(id);
    }

    function test_RevertDispute_NonBuyer() public {
        uint256 id = _create();
        vm.prank(attacker);
        vm.expectRevert(bytes("only buyer"));
        escrow.disputeOrder(id);
    }

    function testFuzz_Dispute_WindowBoundary(uint256 dt) public {
        dt = bound(dt, 0, 10 days);
        uint256 id = _create();
        vm.warp(_createdAt(id) + dt);
        if (dt < WINDOW) {
            _dispute(id);
            assertEq(_disputedAt(id), block.timestamp);
        } else {
            vm.prank(buyer);
            vm.expectRevert(bytes("dispute window has passed"));
            escrow.disputeOrder(id);
        }
    }

    function test_RevertClaimRefund_BeforeDisputedAtPlusTimeout() public {
        uint256 id = _create();
        skip(2 days);
        _dispute(id);
        uint256 d = _disputedAt(id);

        vm.warp(d + RESOLUTION - 1);
        vm.prank(buyer);
        vm.expectRevert(bytes("dispute timeout not reached"));
        escrow.claimRefundAfterDisputeTimeout(id);
    }

    function test_RevertClaimRefund_CountsFromDisputeNotCreation() public {
        uint256 id = _create();
        uint256 created = _createdAt(id);
        skip(2 days);
        _dispute(id);
        // 14 days after CREATION is still before 14 days after the DISPUTE
        vm.warp(created + RESOLUTION);
        vm.prank(buyer);
        vm.expectRevert(bytes("dispute timeout not reached"));
        escrow.claimRefundAfterDisputeTimeout(id);
    }

    function test_ClaimRefund_SucceedsAtDisputedAtPlusTimeout() public {
        uint256 id = _create();
        skip(2 days);
        _dispute(id);
        vm.warp(_disputedAt(id) + RESOLUTION);

        uint256 before = usdc.balanceOf(buyer);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit OrderRefunded(id, buyer, AMOUNT);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit DisputeTimeoutRefund(id, buyer, AMOUNT);
        vm.prank(buyer);
        escrow.claimRefundAfterDisputeTimeout(id);

        assertEq(usdc.balanceOf(buyer), before + AMOUNT);
        assertEq(escrow.lockedBalance(), 0);
        assertEq(uint8(_status(id)), uint8(PaywellEscrow.OrderStatus.Refunded));
    }

    function test_ClaimRefund_CannotBeTakenTwice() public {
        uint256 id = _create();
        _dispute(id);
        skip(RESOLUTION);
        vm.startPrank(buyer);
        escrow.claimRefundAfterDisputeTimeout(id);
        vm.expectRevert(bytes("order not disputed"));
        escrow.claimRefundAfterDisputeTimeout(id);
        vm.stopPrank();
    }

    function test_RevertClaimRefund_NonBuyer() public {
        uint256 id = _create();
        _dispute(id);
        skip(RESOLUTION);
        vm.prank(attacker);
        vm.expectRevert(bytes("only buyer"));
        escrow.claimRefundAfterDisputeTimeout(id);
    }

    function test_RevertClaimRefund_NotDisputed() public {
        uint256 id = _create();
        skip(RESOLUTION);
        vm.prank(buyer);
        vm.expectRevert(bytes("order not disputed"));
        escrow.claimRefundAfterDisputeTimeout(id);
    }

    function testFuzz_ClaimRefund_TimeoutBoundary(uint256 disputeDelay, uint256 wait) public {
        disputeDelay = bound(disputeDelay, 0, WINDOW - 1);
        wait = bound(wait, 0, 30 days);
        uint256 id = _create();
        skip(disputeDelay);
        _dispute(id);
        skip(wait);
        vm.prank(buyer);
        if (wait < RESOLUTION) {
            vm.expectRevert(bytes("dispute timeout not reached"));
        }
        escrow.claimRefundAfterDisputeTimeout(id);
    }
}
