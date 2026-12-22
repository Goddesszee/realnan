// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {NANNameRegistry} from "../NANNameRegistry.sol";
import {PwTestUSDC} from "../test-helpers/PaywellMocks.sol";

abstract contract NANPruneBase is Test {
    NANNameRegistry internal reg;
    PwTestUSDC internal usdc;

    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    uint256 internal constant YEAR = 365 days;
    uint256 internal constant CAP = 20;

    function setUp() public virtual {
        usdc = new PwTestUSDC();
        reg = new NANNameRegistry(address(usdc));
        vm.roll(100);
        vm.warp(1_700_000_000);
        address[2] memory users = [alice, bob];
        for (uint256 i; i < 2; i++) {
            usdc.mint(users[i], 100_000e6);
            vm.prank(users[i]);
            usdc.approve(address(reg), type(uint256).max);
        }
    }

    function _n(string memory p, uint256 i) internal pure returns (string memory) {
        return string.concat(p, vm.toString(i));
    }

    function _commitWait(address who, string memory name) internal {
        bytes32 salt = keccak256(bytes(name));
        vm.prank(who);
        reg.commit(keccak256(abi.encodePacked(name, salt, who)));
        vm.roll(block.number + 2);
    }

    function _reg(address who, string memory name, uint8 dur) internal {
        _commitWait(who, name);
        vm.prank(who);
        reg.register(name, dur, keccak256(bytes(name)));
    }

    function _regN(address who, string memory p, uint256 from, uint256 to, uint8 dur) internal {
        for (uint256 i = from; i < to; i++) {
            _reg(who, _n(p, i), dur);
        }
    }

    function _contains(string[] memory arr, string memory s) internal pure returns (bool) {
        for (uint256 i; i < arr.length; i++) {
            if (keccak256(bytes(arr[i])) == keccak256(bytes(s))) return true;
        }
        return false;
    }

    function _expireOneYear() internal {
        vm.warp(block.timestamp + YEAR + 1);
    }

    function _names(address who) internal view returns (string[] memory) {
        return reg.getNamesForAddress(who);
    }
}

contract NANNameRegistryPruneTest is NANPruneBase {
    // ---------- 20 expired names can register a new one ----------

    function test_TwentyExpiredNamesAllowNewRegistration() public {
        _regN(alice, "old-", 0, CAP, 1);
        assertEq(_names(alice).length, CAP);
        _expireOneYear();
        assertEq(_names(alice).length, 0);

        _reg(alice, "fresh", 1);

        string[] memory n = _names(alice);
        assertEq(n.length, 1);
        assertEq(n[0], "fresh");
        assertEq(reg.resolve("fresh"), alice);
        assertEq(reg.resolve("old-0"), address(0));
        assertTrue(reg.isAvailable("old-0"));
    }

    function test_RevertRegister_TwentyActiveNames() public {
        _regN(alice, "act-", 0, CAP, 1);
        _commitWait(alice, "extra");
        vm.expectRevert(bytes("Too many names"));
        vm.prank(alice);
        reg.register("extra", 1, keccak256(bytes("extra")));
    }

    function test_RevertRegister_TwentyActiveOneJustExpiredStillFreesSlot() public {
        _reg(alice, "short", 1);
        _regN(alice, "long-", 0, CAP - 1, 5);
        _expireOneYear(); // "short" expired, 19 long active
        _reg(alice, "fresh", 1);
        assertEq(_names(alice).length, CAP);
        assertFalse(_contains(_names(alice), "short"));
    }

    // ---------- pruneExpired ----------

    function test_Prune_RemovesOnlyExpiredAndFreesCapacity() public {
        _regN(alice, "exp-", 0, 10, 1);
        _regN(alice, "act-", 0, 10, 5);
        _expireOneYear();

        vm.prank(alice);
        reg.pruneExpired();

        string[] memory n = _names(alice);
        assertEq(n.length, 10);
        for (uint256 i; i < 10; i++) {
            assertTrue(_contains(n, _n("act-", i)));
            assertFalse(_contains(n, _n("exp-", i)));
            assertEq(reg.resolve(_n("act-", i)), alice);
            assertEq(reg.resolve(_n("exp-", i)), address(0));
        }

        // Stored list is genuinely shrunk: 10 more fit, the 11th does not.
        _regN(alice, "new-", 0, 10, 5);
        assertEq(_names(alice).length, CAP);
        _commitWait(alice, "one-too-many");
        vm.expectRevert(bytes("Too many names"));
        vm.prank(alice);
        reg.register("one-too-many", 1, keccak256(bytes("one-too-many")));
    }

    function test_Prune_NeverRemovesActiveNames() public {
        _regN(alice, "act-", 0, CAP, 2);
        vm.prank(alice);
        reg.pruneExpired();
        string[] memory n = _names(alice);
        assertEq(n.length, CAP);
        for (uint256 i; i < CAP; i++) {
            assertTrue(_contains(n, _n("act-", i)));
            assertEq(reg.resolve(_n("act-", i)), alice);
        }
        // still at the cap -> prune freed nothing
        _commitWait(alice, "extra");
        vm.expectRevert(bytes("Too many names"));
        vm.prank(alice);
        reg.register("extra", 1, keccak256(bytes("extra")));
    }

    function test_Prune_ExpiryBoundary_ActiveAtExactExpiry() public {
        _reg(alice, "edge", 1);
        uint256 expiryTs = block.timestamp + YEAR;
        vm.warp(expiryTs); // timestamp == expiry -> still active
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(reg.resolve("edge"), alice);
        assertEq(_names(alice).length, 1);

        vm.warp(expiryTs + 1); // now expired
        assertEq(reg.resolve("edge"), address(0));
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(_names(alice).length, 0);
    }

    function test_Prune_OnlyAffectsCaller() public {
        _regN(bob, "bexp-", 0, 5, 1);
        _regN(bob, "bact-", 0, 5, 5);
        _regN(alice, "aexp-", 0, 5, 1);
        _regN(alice, "aact-", 0, 5, 5);
        _expireOneYear();

        vm.prank(alice);
        reg.pruneExpired();

        // bob's active names untouched
        string[] memory bn = _names(bob);
        assertEq(bn.length, 5);
        for (uint256 i; i < 5; i++) {
            assertEq(reg.resolve(_n("bact-", i)), bob);
        }
        // bob's expired records still belong to bob and are renewable
        vm.prank(bob);
        reg.renew("bexp-0", 1);
        assertEq(reg.resolve("bexp-0"), bob);
        assertTrue(_contains(_names(bob), "bexp-0"));
        assertEq(_names(bob).length, 6);

        // alice only has her active names
        assertEq(_names(alice).length, 5);
    }

    function test_Prune_EmptyAndRepeatedAreNoops() public {
        vm.prank(alice);
        reg.pruneExpired();
        _reg(alice, "solo", 1);
        _expireOneYear();
        vm.startPrank(alice);
        reg.pruneExpired();
        reg.pruneExpired();
        vm.stopPrank();
        assertEq(_names(alice).length, 0);
    }

    function test_Prune_DoesNotDeleteRecordsOrPrimaryUnexpiredState() public {
        _reg(alice, "alpha", 1);
        assertEq(reg.primaryName(alice), "alpha");
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(reg.primaryName(alice), ""); // expired
        // renewing restores primary resolution too
        vm.prank(alice);
        reg.renew("alpha", 1);
        assertEq(reg.primaryName(alice), "alpha");
    }

    // ---------- pruned name taken by someone else ----------

    function test_PrunedNameRegisteredByOther_NotOwnedByOldOwner() public {
        _reg(alice, "alpha", 1);
        _reg(alice, "keep", 5);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();

        _reg(bob, "alpha", 1);

        assertEq(reg.resolve("alpha"), bob);
        assertFalse(_contains(_names(alice), "alpha"));
        assertTrue(_contains(_names(bob), "alpha"));
        assertEq(_names(bob).length, 1);
        assertEq(_names(alice).length, 1);
        assertEq(reg.primaryName(alice), ""); // "alpha" was alice's primary; no longer hers

        vm.prank(alice);
        vm.expectRevert(bytes("Not your name"));
        reg.renew("alpha", 1);

        vm.prank(alice);
        vm.expectRevert(bytes("Not your name"));
        reg.setPrimaryName("alpha");

        // alice pruning again does not disturb bob
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(reg.resolve("alpha"), bob);
        assertEq(_names(bob).length, 1);
    }

    function test_UnprunedExpiredNameRegisteredByOther_RemovedFromOldOwner() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        _reg(bob, "alpha", 1);
        assertEq(reg.resolve("alpha"), bob);
        assertEq(_names(alice).length, 0);
        assertEq(_names(bob).length, 1);
        // alice pruning later is harmless
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(reg.resolve("alpha"), bob);
        assertEq(_names(bob).length, 1);
    }

    function test_PrunedNameTakenByOther_OldOwnerCanReRegisterAfterOtherExpires() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        _reg(bob, "alpha", 1);
        _expireOneYear();
        _reg(alice, "alpha", 1);
        assertEq(reg.resolve("alpha"), alice);
        string[] memory n = _names(alice);
        assertEq(n.length, 1);
        assertEq(n[0], "alpha");
        assertEq(_names(bob).length, 0);
    }

    // ---------- renewing a pruned name ----------

    function test_RenewPrunedName_RestoresOwnership() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(_names(alice).length, 0);

        vm.prank(alice);
        reg.renew("alpha", 2);

        assertEq(reg.resolve("alpha"), alice);
        string[] memory n = _names(alice);
        assertEq(n.length, 1);
        assertEq(n[0], "alpha");

        // hash/list consistent: further renew does not duplicate; prune keeps it
        vm.prank(alice);
        reg.renew("alpha", 1);
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(_names(alice).length, 1);
        assertEq(reg.resolve("alpha"), alice);
    }

    function test_RenewPrunedName_ExpiryExtendsFromNow() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        uint256 t = block.timestamp;
        vm.prank(alice);
        reg.renew("alpha", 1);
        vm.warp(t + YEAR); // still active at exactly new expiry
        assertEq(reg.resolve("alpha"), alice);
        vm.warp(t + YEAR + 1);
        assertEq(reg.resolve("alpha"), address(0));
    }

    function test_RenewPrunedName_RevertsAtCapAndTakesNoPayment() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        _regN(alice, "act-", 0, CAP, 5);

        uint256 bal = usdc.balanceOf(alice);
        uint256 regBal = usdc.balanceOf(address(reg));
        vm.prank(alice);
        vm.expectRevert(bytes("Too many names"));
        reg.renew("alpha", 1);

        assertEq(usdc.balanceOf(alice), bal);
        assertEq(usdc.balanceOf(address(reg)), regBal);
        assertEq(reg.resolve("alpha"), address(0));
        assertEq(_names(alice).length, CAP);
    }

    function test_RenewPrunedName_CannotExceedTwentyActive() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        _regN(alice, "act-", 0, CAP - 1, 5);

        vm.prank(alice);
        reg.renew("alpha", 1); // 20th active: allowed
        assertEq(_names(alice).length, CAP);

        _commitWait(alice, "extra");
        vm.expectRevert(bytes("Too many names"));
        vm.prank(alice);
        reg.register("extra", 1, keccak256(bytes("extra")));
    }

    function test_RenewUnprunedExpiredName_WithTwentyExpiredStored() public {
        _regN(alice, "old-", 0, CAP, 1);
        _expireOneYear();
        vm.prank(alice);
        reg.renew("old-7", 1);
        string[] memory n = _names(alice);
        assertEq(n.length, 1);
        assertEq(n[0], "old-7");
        assertEq(reg.resolve("old-7"), alice);
        // now plenty of room
        _regN(alice, "new-", 0, CAP - 1, 5);
        assertEq(_names(alice).length, CAP);
    }

    function test_RevertRenew_NeverRegistered() public {
        vm.prank(alice);
        vm.expectRevert(bytes("Not your name"));
        reg.renew("ghost", 1);
    }

    function test_RenewActiveNameAtCap_Succeeds() public {
        _regN(alice, "act-", 0, CAP, 1);
        vm.prank(alice);
        reg.renew("act-3", 1);
        assertEq(_names(alice).length, CAP);
    }

    // ---------- reading results ----------

    function test_GetNames_FiltersExpiredBeforeAndAfterPrune() public {
        _regN(alice, "exp-", 0, 3, 1);
        _regN(alice, "act-", 0, 3, 5);
        _expireOneYear();
        string[] memory before_ = _names(alice);
        assertEq(before_.length, 3);
        vm.prank(alice);
        reg.pruneExpired();
        string[] memory after_ = _names(alice);
        assertEq(after_.length, 3);
        for (uint256 i; i < 3; i++) {
            assertTrue(_contains(before_, _n("act-", i)));
            assertTrue(_contains(after_, _n("act-", i)));
        }
    }

    // ---------- fuzz ----------

    function testFuzz_PruneThenCapMatchesActiveCount(uint8 expiredSeed, uint8 activeSeed) public {
        uint256 e = bound(expiredSeed, 0, 10);
        uint256 a = bound(activeSeed, 0, 10);
        _regN(alice, "exp-", 0, e, 1);
        _regN(alice, "act-", 0, a, 5);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(_names(alice).length, a);
        for (uint256 i; i < a; i++) {
            assertEq(reg.resolve(_n("act-", i)), alice);
        }
        for (uint256 i; i < e; i++) {
            assertEq(reg.resolve(_n("exp-", i)), address(0));
        }
        // exactly CAP - a more names fit
        _regN(alice, "new-", 0, CAP - a, 5);
        assertEq(_names(alice).length, CAP);
    }
}

// ---------------- Invariant handler ----------------

contract NANPruneHandler is Test {
    NANNameRegistry public reg;
    address[] public actors;
    uint256 public constant POOL = 30;

    constructor(NANNameRegistry r, address[] memory a) {
        reg = r;
        actors = a;
    }

    function poolName(uint256 i) public pure returns (string memory) {
        return string.concat("p-", vm.toString(i));
    }

    function actorsLength() external view returns (uint256) {
        return actors.length;
    }

    function register(uint256 actorSeed, uint256 nameSeed, uint8 durSeed) external {
        address who = actors[actorSeed % actors.length];
        string memory name = poolName(nameSeed % POOL);
        uint8 dur = durSeed % 3 == 0 ? 1 : (durSeed % 3 == 1 ? 2 : 5);
        bytes32 salt = keccak256(abi.encode(nameSeed, block.number));
        vm.startPrank(who);
        reg.commit(keccak256(abi.encodePacked(name, salt, who)));
        vm.roll(block.number + 2);
        try reg.register(name, dur, salt) {} catch {}
        vm.stopPrank();
    }

    function renew(uint256 actorSeed, uint256 nameSeed, uint8 durSeed) external {
        address who = actors[actorSeed % actors.length];
        uint8 dur = durSeed % 2 == 0 ? 1 : 2;
        vm.prank(who);
        try reg.renew(poolName(nameSeed % POOL), dur) {} catch {}
    }

    function prune(uint256 actorSeed) external {
        vm.prank(actors[actorSeed % actors.length]);
        reg.pruneExpired();
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 1, 200 days));
    }
}

contract NANNameRegistryPruneInvariantTest is NANPruneBase {
    NANPruneHandler internal handler;

    function setUp() public override {
        super.setUp();
        address[] memory a = new address[](2);
        a[0] = alice;
        a[1] = bob;
        handler = new NANPruneHandler(reg, a);
        targetContract(address(handler));
    }

    /// No address ever exposes more than 20 active names, and every exposed name resolves to it.
    function invariant_ActiveNamesCappedAndConsistent() public view {
        address[2] memory who = [alice, bob];
        for (uint256 k; k < 2; k++) {
            string[] memory n = reg.getNamesForAddress(who[k]);
            assertLe(n.length, CAP);
            for (uint256 i; i < n.length; i++) {
                assertEq(reg.resolve(n[i]), who[k]);
            }
        }
    }

    /// A resolvable name always appears in its owner's name list (and only that owner's).
    function invariant_ResolvedNameListedForOwnerOnly() public view {
        for (uint256 i; i < handler.POOL(); i++) {
            string memory name = handler.poolName(i);
            address o = reg.resolve(name);
            if (o == address(0)) continue;
            assertTrue(_contains(reg.getNamesForAddress(o), name));
            address other = o == alice ? bob : alice;
            assertFalse(_contains(reg.getNamesForAddress(other), name));
        }
    }
}
