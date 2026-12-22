// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {PaywellEscrowTestBase} from "./PaywellEscrow.Base.t.sol";

contract PaywellEscrowCctpTest is PaywellEscrowTestBase {
    bytes32 internal constant RECIPIENT = bytes32(uint256(uint160(0xBEEF)));
    bytes32 internal constant DEST_CALLER = bytes32(uint256(uint160(0xCAFE)));
    uint32 internal constant DOMAIN = 6;
    uint32 internal constant FINALITY = 1000;
    uint256 internal constant MAX_FEE = 1e6;

    function _burn(uint256 amount, uint256 maxFee) internal {
        escrow.cctpBurnAndTransfer(amount, DOMAIN, RECIPIENT, DEST_CALLER, maxFee, FINALITY);
    }

    function test_Cctp_CallsV2SevenArgDepositForBurn() public {
        _create();
        _donate(50e6);

        bytes memory expected = abi.encodeWithSelector(
            bytes4(keccak256("depositForBurn(uint256,uint32,bytes32,address,bytes32,uint256,uint32)")),
            50e6,
            DOMAIN,
            RECIPIENT,
            address(usdc),
            DEST_CALLER,
            MAX_FEE,
            FINALITY
        );
        vm.expectCall(address(messenger), expected);
        _burn(50e6, MAX_FEE);

        assertEq(messenger.callCount(), 1);
        assertEq(messenger.lastAmount(), 50e6);
        assertEq(messenger.lastDestinationDomain(), DOMAIN);
        assertEq(messenger.lastMintRecipient(), RECIPIENT);
        assertEq(messenger.lastBurnToken(), address(usdc));
        assertEq(messenger.lastDestinationCaller(), DEST_CALLER);
        assertEq(messenger.lastMaxFee(), MAX_FEE);
        assertEq(uint256(messenger.lastMinFinalityThreshold()), uint256(FINALITY));
        assertEq(messenger.lastCaller(), address(escrow));
    }

    function test_Cctp_ApprovesExactAmountThenClearsAllowance() public {
        _donate(50e6);
        _burn(30e6, MAX_FEE);
        assertEq(messenger.allowanceSeen(), 30e6);
        assertEq(usdc.allowance(address(escrow), address(messenger)), 0);
        assertEq(usdc.balanceOf(address(escrow)), 20e6);
    }

    function test_Cctp_MaxFeeBelowAmountBoundaryAllowed() public {
        _donate(50e6);
        _burn(50e6, 50e6 - 1);
        assertEq(messenger.lastMaxFee(), 50e6 - 1);
    }

    function test_Cctp_ZeroMaxFeeAllowed() public {
        _donate(50e6);
        _burn(50e6, 0);
        assertEq(messenger.lastMaxFee(), 0);
    }

    function test_RevertCctp_MaxFeeEqualsAmount() public {
        _donate(50e6);
        vm.expectRevert(bytes("max fee must be less than amount"));
        _burn(50e6, 50e6);
        assertEq(messenger.callCount(), 0);
    }

    function test_RevertCctp_MaxFeeAboveAmount() public {
        _donate(50e6);
        vm.expectRevert(bytes("max fee must be less than amount"));
        _burn(50e6, 50e6 + 1);
    }

    function test_RevertCctp_ZeroAmount() public {
        _donate(50e6);
        vm.expectRevert(bytes("amount is zero"));
        _burn(0, 0);
    }

    function test_RevertCctp_NonOwner() public {
        _donate(50e6);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, attacker));
        escrow.cctpBurnAndTransfer(10e6, DOMAIN, RECIPIENT, DEST_CALLER, 0, FINALITY);
    }

    function test_RevertCctp_CannotBurnLockedBalance() public {
        _create(); // balance == lockedBalance == AMOUNT, no surplus
        vm.expectRevert(bytes("no surplus to bridge"));
        _burn(1, 0);
        assertEq(usdc.balanceOf(address(escrow)), AMOUNT);
    }

    function test_RevertCctp_AmountAboveSurplusWhenLocked() public {
        _create();
        _donate(10e6);
        vm.expectRevert(bytes("amount exceeds surplus"));
        _burn(10e6 + 1, 0);
        // exactly the surplus is fine
        _burn(10e6, 0);
        assertEq(usdc.balanceOf(address(escrow)), AMOUNT);
        assertEq(escrow.lockedBalance(), AMOUNT);
    }

    function test_RevertCctp_CannotBurnTotalClaimable() public {
        uint256 id = _create();
        _confirm(id); // locked = 0, totalClaimable = AMOUNT, balance = AMOUNT
        assertEq(escrow.lockedBalance(), 0);
        assertEq(escrow.totalClaimable(), AMOUNT);
        vm.expectRevert(bytes("no surplus to bridge"));
        _burn(1, 0);
    }

    function test_RevertCctp_AmountAboveSurplusWhenClaimable() public {
        _confirm(_create());
        _donate(5e6);
        vm.expectRevert(bytes("amount exceeds surplus"));
        _burn(5e6 + 1, 0);
        _burn(5e6, 0);
        // merchant and feeRecipient can still claim in full
        vm.prank(merchant);
        escrow.claim();
        vm.prank(feeRecip);
        escrow.claim();
        assertEq(usdc.balanceOf(merchant), AMOUNT - FEE);
        assertEq(usdc.balanceOf(feeRecip), FEE);
    }

    function test_RevertCctp_ReservedByLockedAndClaimableTogether() public {
        _confirm(_create()); // claimable AMOUNT
        _create(40e6); // locked 40e6
        _donate(7e6);
        vm.expectRevert(bytes("amount exceeds surplus"));
        _burn(7e6 + 1, 0);
        _burn(7e6, 0);
        assertEq(usdc.balanceOf(address(escrow)), AMOUNT + 40e6);
    }

    function testFuzz_Cctp_OnlyUnreservedSurplusBurnable(uint256 locked, uint256 credited, uint256 surplus, uint256 amt)
        public
    {
        locked = bound(locked, 0, 1_000e6);
        credited = bound(credited, 0, 1_000e6);
        surplus = bound(surplus, 0, 1_000e6);
        if (credited > 0) _confirm(_create(credited));
        if (locked > 0) _create(locked);
        _donate(surplus);
        amt = bound(amt, 1, 3_000e6);

        uint256 balBefore = usdc.balanceOf(address(escrow));
        if (amt <= surplus) {
            _burn(amt, amt - 1);
            assertEq(usdc.balanceOf(address(escrow)), balBefore - amt);
        } else {
            vm.expectRevert();
            _burn(amt, amt - 1);
        }
        assertGe(usdc.balanceOf(address(escrow)), escrow.lockedBalance() + escrow.totalClaimable());
    }
}
