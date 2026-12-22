// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {PaywellEscrow} from "../PaywellEscrow.sol";
import {PwTestUSDC} from "../test-helpers/PaywellMocks.sol";
import {PaywellEscrowTestBase} from "./PaywellEscrow.Base.t.sol";

contract PaywellEscrowCreditsTest is PaywellEscrowTestBase {
    event PaymentCredited(uint256 indexed orderId, address indexed beneficiary, uint256 amount);
    event PaymentClaimed(address indexed beneficiary, address indexed to, uint256 amount);
    event OrderConfirmed(
        uint256 indexed orderId, address indexed merchant, uint256 merchantAmount, uint256 feeAmount, bool byTimeout
    );

    uint256 internal constant NET = AMOUNT - FEE;

    // ---------- confirmOrder credits instead of transferring ----------

    function test_Confirm_CreditsInsteadOfTransferring() public {
        uint256 id = _create();

        vm.expectEmit(true, true, false, true, address(escrow));
        emit PaymentCredited(id, merchant, NET);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit PaymentCredited(id, feeRecip, FEE);
        _confirm(id);

        assertEq(usdc.balanceOf(merchant), 0);
        assertEq(usdc.balanceOf(feeRecip), 0);
        assertEq(usdc.balanceOf(address(escrow)), AMOUNT);
        assertEq(escrow.claimable(merchant), NET);
        assertEq(escrow.claimable(feeRecip), FEE);
        assertEq(escrow.totalClaimable(), AMOUNT);
        assertEq(escrow.lockedBalance(), 0);
        assertEq(uint8(_status(id)), uint8(PaywellEscrow.OrderStatus.Confirmed));
    }

    function test_Confirm_EmitsOrderConfirmed() public {
        uint256 id = _create();
        vm.expectEmit(true, true, false, true, address(escrow));
        emit OrderConfirmed(id, merchant, NET, FEE, false);
        _confirm(id);
    }

    function test_ReleaseAfterTimeout_CreditsInsteadOfTransferring() public {
        uint256 id = _create();
        skip(3 days);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit OrderConfirmed(id, merchant, NET, FEE, true);
        escrow.releaseAfterTimeout(id);
        assertEq(usdc.balanceOf(merchant), 0);
        assertEq(escrow.claimable(merchant), NET);
        assertEq(escrow.claimable(feeRecip), FEE);
        assertEq(escrow.totalClaimable(), AMOUNT);
    }

    function test_Credits_AccumulateAcrossOrders() public {
        _confirm(_create());
        _confirm(_create(50e6));
        assertEq(escrow.claimable(merchant), NET + 50e6 - 0.5e6);
        assertEq(escrow.claimable(feeRecip), FEE + 0.5e6);
        assertEq(escrow.totalClaimable(), AMOUNT + 50e6);
    }

    // ---------- resolveDisputeToMerchant ----------

    function test_ResolveToMerchant_CreditsInsteadOfTransferring() public {
        uint256 id = _create();
        _dispute(id);

        vm.expectEmit(true, true, false, true, address(escrow));
        emit PaymentCredited(id, merchant, NET);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit PaymentCredited(id, feeRecip, FEE);
        escrow.resolveDisputeToMerchant(id);

        assertEq(usdc.balanceOf(merchant), 0);
        assertEq(usdc.balanceOf(feeRecip), 0);
        assertEq(escrow.claimable(merchant), NET);
        assertEq(escrow.claimable(feeRecip), FEE);
        assertEq(escrow.totalClaimable(), AMOUNT);
        assertEq(escrow.lockedBalance(), 0);
        assertEq(uint8(_status(id)), uint8(PaywellEscrow.OrderStatus.Confirmed));
    }

    function test_RevertResolveToMerchant_NonOwner() public {
        uint256 id = _create();
        _dispute(id);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, attacker));
        escrow.resolveDisputeToMerchant(id);
    }

    function test_RevertResolveToMerchant_NotDisputed() public {
        uint256 id = _create();
        vm.expectRevert(bytes("order not disputed"));
        escrow.resolveDisputeToMerchant(id);
    }

    function test_ResolveToBuyer_StillRefundsDirectly() public {
        uint256 id = _create();
        _dispute(id);
        uint256 before = usdc.balanceOf(buyer);
        escrow.resolveDisputeToBuyer(id);
        assertEq(usdc.balanceOf(buyer), before + AMOUNT);
        assertEq(escrow.totalClaimable(), 0);
    }

    // ---------- claim ----------

    function test_Claim_PaysCreditOnce() public {
        _confirm(_create());

        vm.expectEmit(true, true, false, true, address(escrow));
        emit PaymentClaimed(merchant, merchant, NET);
        vm.prank(merchant);
        escrow.claim();

        assertEq(usdc.balanceOf(merchant), NET);
        assertEq(escrow.claimable(merchant), 0);
        assertEq(escrow.totalClaimable(), FEE);
        assertEq(usdc.balanceOf(address(escrow)), FEE);

        vm.prank(merchant);
        vm.expectRevert(bytes("nothing to claim"));
        escrow.claim();
        assertEq(usdc.balanceOf(merchant), NET);
    }

    function test_Claim_OnlyConsumesCallersCredit() public {
        _confirm(_create());
        vm.prank(merchant);
        escrow.claim();
        assertEq(escrow.claimable(feeRecip), FEE);
        vm.prank(feeRecip);
        escrow.claim();
        assertEq(usdc.balanceOf(feeRecip), FEE);
        assertEq(escrow.totalClaimable(), 0);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_RevertClaim_NoCredit() public {
        vm.prank(attacker);
        vm.expectRevert(bytes("nothing to claim"));
        escrow.claim();
    }

    function test_RevertClaim_CannotStealOthersCredit() public {
        _confirm(_create());
        vm.prank(attacker);
        vm.expectRevert(bytes("nothing to claim"));
        escrow.claim();
        assertEq(escrow.claimable(merchant), NET);
    }

    // ---------- claimTo ----------

    function test_ClaimTo_PaysAnotherAddress() public {
        _confirm(_create());
        vm.expectEmit(true, true, false, true, address(escrow));
        emit PaymentClaimed(merchant, other, NET);
        vm.prank(merchant);
        escrow.claimTo(other);

        assertEq(usdc.balanceOf(other), NET);
        assertEq(usdc.balanceOf(merchant), 0);
        assertEq(escrow.claimable(merchant), 0);
        assertEq(escrow.totalClaimable(), FEE);

        vm.prank(merchant);
        vm.expectRevert(bytes("nothing to claim"));
        escrow.claimTo(other);
    }

    function test_RevertClaimTo_ZeroAddress() public {
        _confirm(_create());
        vm.prank(merchant);
        vm.expectRevert(bytes("invalid recipient"));
        escrow.claimTo(address(0));
        assertEq(escrow.claimable(merchant), NET);
    }

    function test_RevertClaimTo_NoCredit() public {
        vm.prank(attacker);
        vm.expectRevert(bytes("nothing to claim"));
        escrow.claimTo(other);
    }

    // ---------- merchant that cannot receive USDC ----------

    function test_BlockedMerchant_DoesNotBlockConfirmOrder() public {
        usdc.setBlacklisted(merchant, true);
        uint256 id = _create();
        _confirm(id); // must not revert
        assertEq(uint8(_status(id)), uint8(PaywellEscrow.OrderStatus.Confirmed));
        assertEq(escrow.claimable(merchant), NET);
        assertEq(escrow.lockedBalance(), 0);

        // fee recipient is unaffected and can claim
        vm.prank(feeRecip);
        escrow.claim();
        assertEq(usdc.balanceOf(feeRecip), FEE);
    }

    function test_BlockedMerchant_DoesNotBlockResolveAndTimeoutRelease() public {
        usdc.setBlacklisted(merchant, true);
        uint256 a = _create();
        _dispute(a);
        escrow.resolveDisputeToMerchant(a);
        uint256 b = _create();
        skip(3 days);
        escrow.releaseAfterTimeout(b);
        assertEq(escrow.claimable(merchant), 2 * NET);
    }

    function test_BlockedMerchant_ClaimFailsButCreditPreservedAndClaimToWorks() public {
        usdc.setBlacklisted(merchant, true);
        _confirm(_create());

        vm.prank(merchant);
        vm.expectRevert();
        escrow.claim();
        // failed claim restores the credit
        assertEq(escrow.claimable(merchant), NET);
        assertEq(escrow.totalClaimable(), AMOUNT);

        vm.prank(merchant);
        escrow.claimTo(other);
        assertEq(usdc.balanceOf(other), NET);
        assertEq(escrow.claimable(merchant), 0);
        assertEq(escrow.totalClaimable(), FEE);
    }

    // ---------- emergencyWithdraw cannot touch credits ----------

    function test_EmergencyWithdraw_CannotTouchTotalClaimable() public {
        _confirm(_create()); // all of the balance is credit
        vm.expectRevert(bytes("no surplus to withdraw"));
        escrow.emergencyWithdraw(address(usdc), other, 1);
        assertEq(usdc.balanceOf(address(escrow)), AMOUNT);
    }

    function test_EmergencyWithdraw_OnlySurplusAboveCreditsAndLocked() public {
        _confirm(_create());
        _create(40e6);
        _donate(3e6);

        vm.expectRevert(bytes("amount exceeds surplus"));
        escrow.emergencyWithdraw(address(usdc), other, 3e6 + 1);

        escrow.emergencyWithdraw(address(usdc), other, 3e6);
        assertEq(usdc.balanceOf(other), 3e6);

        // credits remain fully claimable
        vm.prank(merchant);
        escrow.claim();
        vm.prank(feeRecip);
        escrow.claim();
        assertEq(usdc.balanceOf(merchant), NET);
        assertEq(usdc.balanceOf(feeRecip), FEE);
    }

    function test_RevertEmergencyWithdraw_NonOwner() public {
        _donate(1e6);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, attacker));
        escrow.emergencyWithdraw(address(usdc), attacker, 1e6);
    }

    function test_EmergencyWithdraw_NonUsdcTokenUnrestricted() public {
        PwTestUSDC stray = new PwTestUSDC();
        stray.mint(address(escrow), 5e6);
        _confirm(_create());
        escrow.emergencyWithdraw(address(stray), other, 5e6);
        assertEq(stray.balanceOf(other), 5e6);
    }
}
