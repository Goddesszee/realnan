// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {PaywellEscrow} from "../PaywellEscrow.sol";
import {PwTestUSDC, PwRecordingMessengerV2} from "../test-helpers/PaywellMocks.sol";

/// @dev Shared fixture. Contains no test functions. The deployer (this contract) is the escrow owner.
abstract contract PaywellEscrowTestBase is Test {
    PaywellEscrow internal escrow;
    PwTestUSDC internal usdc;
    PwRecordingMessengerV2 internal messenger;

    address internal buyer = makeAddr("buyer");
    address internal merchant = makeAddr("merchant");
    address internal feeRecip = makeAddr("feeRecipient");
    address internal attacker = makeAddr("attacker");
    address internal other = makeAddr("other");

    uint256 internal constant AMOUNT = 100e6;
    uint256 internal constant FEE = 1e6; // 1% of AMOUNT

    function setUp() public virtual {
        usdc = new PwTestUSDC();
        messenger = new PwRecordingMessengerV2();
        escrow = new PaywellEscrow(address(usdc), address(messenger), feeRecip);

        usdc.mint(buyer, 10_000e6);
        vm.prank(buyer);
        usdc.approve(address(escrow), type(uint256).max);
    }

    function _create() internal returns (uint256 id) {
        return _create(AMOUNT);
    }

    function _create(uint256 amount) internal returns (uint256 id) {
        vm.prank(buyer);
        id = escrow.createOrder(merchant, amount);
    }

    function _confirm(uint256 id) internal {
        vm.prank(buyer);
        escrow.confirmOrder(id);
    }

    function _dispute(uint256 id) internal {
        vm.prank(buyer);
        escrow.disputeOrder(id);
    }

    /// @dev Sends USDC straight to the escrow (unreserved surplus).
    function _donate(uint256 amount) internal {
        usdc.mint(address(escrow), amount);
    }

    function _disputedAt(uint256 id) internal view returns (uint256 d) {
        (,,,,,, d) = escrow.orders(id);
    }

    function _createdAt(uint256 id) internal view returns (uint256 c) {
        (,,,, c,,) = escrow.orders(id);
    }

    function _status(uint256 id) internal view returns (PaywellEscrow.OrderStatus s) {
        (,,,,, s,) = escrow.orders(id);
    }
}
