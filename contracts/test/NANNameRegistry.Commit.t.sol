// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {NANNameRegistry} from "../NANNameRegistry.sol";
import {PwTestUSDC} from "../test-helpers/PaywellMocks.sol";

contract NANNameRegistryCommitTest is Test {
    event NameCommitted(bytes32 indexed commitment, address indexed committer, uint256 blockNumber);
    event NameRegistered(string name, address indexed owner, uint256 expiry, uint256 pricePaid);

    NANNameRegistry internal reg;
    PwTestUSDC internal usdc;

    address internal victim = makeAddr("victim");
    address internal attacker = makeAddr("attacker");

    string internal constant NAME = "alice";
    bytes32 internal constant SALT = keccak256("salt");

    function setUp() public {
        usdc = new PwTestUSDC();
        reg = new NANNameRegistry(address(usdc));
        vm.roll(100);
        address[2] memory users = [victim, attacker];
        for (uint256 i; i < 2; i++) {
            usdc.mint(users[i], 1_000e6);
            vm.prank(users[i]);
            usdc.approve(address(reg), type(uint256).max);
        }
    }

    function _hash(string memory name, bytes32 salt, address who) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(name, salt, who));
    }

    function _commit(address who, bytes32 h) internal {
        vm.prank(who);
        reg.commit(h);
    }

    function _register(address who) internal {
        vm.prank(who);
        reg.register(NAME, 1, SALT);
    }

    function test_Commit_EmitsCommitterAndBlock() public {
        bytes32 h = _hash(NAME, SALT, victim);
        vm.expectEmit(true, true, false, true, address(reg));
        emit NameCommitted(h, victim, block.number);
        _commit(victim, h);
    }

    function test_Register_HappyPathAfterDelay() public {
        _commit(victim, _hash(NAME, SALT, victim));
        vm.roll(block.number + 2);
        vm.expectEmit(false, true, false, false, address(reg));
        emit NameRegistered(NAME, victim, 0, 0);
        _register(victim);
        assertEq(reg.resolve(NAME), victim);
        assertEq(usdc.balanceOf(address(reg)), 2e6);
    }

    function test_RevertRegister_SameBlockAsCommit() public {
        _commit(victim, _hash(NAME, SALT, victim));
        vm.expectRevert(bytes("Too soon after commit"));
        _register(victim);
    }

    function test_RevertRegister_OneBlockAfterCommit() public {
        _commit(victim, _hash(NAME, SALT, victim));
        vm.roll(block.number + 1);
        vm.expectRevert(bytes("Too soon after commit"));
        _register(victim);
    }

    function test_RevertRegister_NoCommitment() public {
        vm.expectRevert(bytes("No commitment found"));
        _register(victim);
    }

    function test_RevertRegister_Expired() public {
        _commit(victim, _hash(NAME, SALT, victim));
        vm.roll(block.number + 257);
        vm.expectRevert(bytes("Commitment expired"));
        _register(victim);
    }

    function test_Register_AtExpiryBoundary() public {
        _commit(victim, _hash(NAME, SALT, victim));
        vm.roll(block.number + 256);
        _register(victim);
        assertEq(reg.resolve(NAME), victim);
    }

    function test_RevertRegister_CommitmentConsumed() public {
        _commit(victim, _hash(NAME, SALT, victim));
        vm.roll(block.number + 2);
        _register(victim);
        vm.expectRevert(bytes("No commitment found"));
        _register(victim);
    }

    // ---- commitments are per caller ----

    function test_AttackerCommitOnSameHash_CannotResetVictimDelay() public {
        bytes32 h = _hash(NAME, SALT, victim);
        _commit(victim, h);
        uint256 victimBlock = block.number;

        vm.roll(block.number + 1);
        _commit(attacker, h); // would reset a global commitment back to "too soon"

        vm.roll(victimBlock + 2);
        _register(victim); // still valid on victim's original schedule
        assertEq(reg.resolve(NAME), victim);
    }

    function test_AttackerCommitOnSameHash_CannotPushVictimIntoExpiry() public {
        bytes32 h = _hash(NAME, SALT, victim);
        _commit(victim, h);
        uint256 victimBlock = block.number;
        vm.roll(victimBlock + 256);
        _commit(attacker, h);
        _register(victim); // at +256, exactly the last valid block
        assertEq(reg.resolve(NAME), victim);
    }

    function test_AttackerCannotRegisterWithVictimsCommitment() public {
        bytes32 h = _hash(NAME, SALT, victim);
        _commit(victim, h);
        vm.roll(block.number + 2);
        // attacker never committed under their own address; victim's commitment is unusable by them
        vm.expectRevert(bytes("No commitment found"));
        _register(attacker);
        // victim's commitment is untouched
        _register(victim);
        assertEq(reg.resolve(NAME), victim);
    }

    function test_AttackerCommittingVictimHash_CannotRegisterEither() public {
        bytes32 h = _hash(NAME, SALT, victim);
        _commit(victim, h);
        _commit(attacker, h);
        vm.roll(block.number + 2);
        // register derives the hash from msg.sender, so attacker's copy of victim's hash never matches
        vm.expectRevert(bytes("No commitment found"));
        _register(attacker);
        assertEq(reg.resolve(NAME), address(0));
    }

    function test_AttackerRegistrationDoesNotConsumeVictimCommitment() public {
        _commit(victim, _hash(NAME, SALT, victim));
        _commit(attacker, _hash(NAME, SALT, attacker));
        vm.roll(block.number + 2);
        _register(attacker);
        // victim's own commitment still exists; name is now taken, so it fails for "Name already taken", not for commitment
        vm.expectRevert(bytes("Name already taken"));
        _register(victim);
    }

    function test_VictimCommitNotOverwrittenByOtherCallersCommitOnSameBlock() public {
        bytes32 h = _hash(NAME, SALT, victim);
        _commit(attacker, h);
        _commit(victim, h);
        vm.roll(block.number + 2);
        _register(victim);
        assertEq(reg.resolve(NAME), victim);
    }

    function testFuzz_OtherCallerCommitNeverAffectsVictim(address other, uint256 gap, bytes32 junk) public {
        vm.assume(other != victim && other != address(0));
        gap = bound(gap, 0, 255);
        bytes32 h = _hash(NAME, SALT, victim);
        _commit(victim, h);
        uint256 start = block.number;
        vm.roll(start + gap);
        _commit(other, h);
        _commit(other, junk);
        if (block.number < start + 2) vm.roll(start + 2);
        _register(victim);
        assertEq(reg.resolve(NAME), victim);
    }
}
