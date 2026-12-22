// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Vm} from "forge-std/Vm.sol";
import {NANPruneBase} from "./NANNameRegistry.Prune.t.sol";

/// Complementary coverage for expired-name pruning: ownership-flag (_ownsNameHash) consistency
/// observed through renew/register/getNamesForAddress, ordering of swap-and-pop, events, and a
/// model-based fuzz of register/renew/prune/warp.
contract NANNameRegistryPruneExtraTest is NANPruneBase {
    event NameRegistered(string name, address indexed owner, uint256 expiry, uint256 pricePaid);
    event NameRenewed(string name, address indexed owner, uint256 newExpiry);

    // ---------- 20 expired names + implicit prune on register ----------

    function test_TwentyExpired_RegisterNew_ThenRenewOldRestoresExactlyOnce() public {
        _regN(alice, "old-", 0, CAP, 1);
        _expireOneYear();
        _reg(alice, "fresh", 1); // implicit prune clears all 20 ownership flags

        vm.prank(alice);
        reg.renew("old-3", 1); // must be re-added (flag cleared), not silently skipped
        string[] memory n = _names(alice);
        assertEq(n.length, 2);
        assertTrue(_contains(n, "fresh"));
        assertTrue(_contains(n, "old-3"));
        assertEq(reg.resolve("old-3"), alice);

        // renewing again must not duplicate
        vm.prank(alice);
        reg.renew("old-3", 1);
        assertEq(_names(alice).length, 2);
    }

    function test_TwentyExpired_RenewAllAfterPrune_ThenCapEnforced() public {
        _regN(alice, "old-", 0, CAP, 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        for (uint256 i; i < CAP; i++) {
            vm.prank(alice);
            reg.renew(_n("old-", i), 1);
        }
        string[] memory n = _names(alice);
        assertEq(n.length, CAP);
        for (uint256 i; i < CAP; i++) {
            assertTrue(_contains(n, _n("old-", i)));
        }
        _commitWait(alice, "extra");
        vm.prank(alice);
        vm.expectRevert(bytes("Too many names"));
        reg.register("extra", 1, keccak256(bytes("extra")));
    }

    function test_TwentyExpired_RenewOne_ThenFillRestAndCapHolds() public {
        _regN(alice, "old-", 0, CAP, 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        _regN(alice, "act-", 0, CAP - 1, 5);
        vm.prank(alice);
        reg.renew("old-0", 1); // 20th
        vm.prank(alice);
        vm.expectRevert(bytes("Too many names"));
        reg.renew("old-1", 1);
        assertEq(_names(alice).length, CAP);
        assertEq(reg.resolve("old-1"), address(0));
    }

    // ---------- re-registering own expired name ----------

    function test_ReRegisterOwnPrunedName_NoDuplicate() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        _reg(alice, "alpha", 1);
        string[] memory n = _names(alice);
        assertEq(n.length, 1);
        assertEq(n[0], "alpha");
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(_names(alice).length, 1);
    }

    function test_ReRegisterOwnExpiredUnprunedName_AtTwentyStored_NoDuplicate() public {
        _regN(alice, "old-", 0, CAP, 1);
        _expireOneYear();
        _reg(alice, "old-5", 1);
        string[] memory n = _names(alice);
        assertEq(n.length, 1);
        assertEq(n[0], "old-5");
        assertEq(reg.resolve("old-5"), alice);
    }

    function test_RevertRegister_OwnActiveName_StillTaken() public {
        _reg(alice, "alpha", 1);
        _commitWait(alice, "alpha");
        vm.prank(alice);
        vm.expectRevert(bytes("Name already taken"));
        reg.register("alpha", 1, keccak256(bytes("alpha")));
    }

    // ---------- swap-and-pop with interleaved positions ----------

    function test_Prune_InterleavedExpiredPositions() public {
        // alternate expiring (1yr) and surviving (5yr) so expired sit at first, middle, last slots
        for (uint256 i; i < CAP; i++) {
            _reg(alice, _n("n-", i), i % 2 == 0 ? 1 : 5);
        }
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        string[] memory n = _names(alice);
        assertEq(n.length, CAP / 2);
        for (uint256 i; i < CAP; i++) {
            if (i % 2 == 0) {
                assertFalse(_contains(n, _n("n-", i)));
                assertEq(reg.resolve(_n("n-", i)), address(0));
            } else {
                assertTrue(_contains(n, _n("n-", i)));
                assertEq(reg.resolve(_n("n-", i)), alice);
            }
        }
        // ten slots free exactly
        _regN(alice, "z-", 0, CAP / 2, 1);
        assertEq(_names(alice).length, CAP);
    }

    function test_Prune_OnlyLastEntryExpired() public {
        _regN(alice, "act-", 0, CAP - 1, 5);
        _reg(alice, "last", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        assertEq(_names(alice).length, CAP - 1);
        assertFalse(_contains(_names(alice), "last"));
        vm.prank(alice);
        reg.renew("last", 1);
        assertEq(_names(alice).length, CAP);
    }

    function test_Prune_OnlyFirstEntryExpired() public {
        _reg(alice, "first", 1);
        _regN(alice, "act-", 0, CAP - 1, 5);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        string[] memory n = _names(alice);
        assertEq(n.length, CAP - 1);
        for (uint256 i; i < CAP - 1; i++) {
            assertTrue(_contains(n, _n("act-", i)));
        }
    }

    function test_Prune_ConsecutiveExpiredRun() public {
        _regN(alice, "act-", 0, 3, 5);
        _regN(alice, "exp-", 0, 14, 1);
        _regN(alice, "bct-", 0, 3, 5);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        string[] memory n = _names(alice);
        assertEq(n.length, 6);
        for (uint256 i; i < 3; i++) {
            assertTrue(_contains(n, _n("act-", i)));
            assertTrue(_contains(n, _n("bct-", i)));
        }
    }

    // ---------- prune caller isolation ----------

    function test_Prune_ByThirdPartyDoesNotAlterOthers() public {
        _regN(alice, "a-", 0, 4, 1);
        _regN(alice, "ac-", 0, 4, 5);
        _expireOneYear();
        vm.prank(bob); // bob holds nothing
        reg.pruneExpired();
        assertEq(_names(alice).length, 4);
        // alice's stored expired entries intact: renewing one of them leaves flag semantic correct
        vm.prank(alice);
        reg.renew("a-0", 1);
        assertEq(_names(alice).length, 5);
        assertEq(reg.resolve("a-0"), alice);
    }

    function test_Prune_EmitsNoEvents() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.recordLogs();
        vm.prank(alice);
        reg.pruneExpired();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 0);
    }

    // ---------- pruned name taken by someone else ----------

    function test_PrunedNameTakenByOther_OldOwnerCannotRenewEvenAfterOtherExpiresAndPrunes() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        _reg(bob, "alpha", 1);
        _expireOneYear();
        vm.prank(bob);
        reg.pruneExpired();

        vm.prank(alice);
        vm.expectRevert(bytes("Not your name"));
        reg.renew("alpha", 1);
        assertTrue(reg.isAvailable("alpha"));
        assertEq(_names(alice).length, 0);
        assertEq(_names(bob).length, 0);
    }

    function test_UnprunedNameTakenByOther_OldOwnerCannotRenewAndHasNoEntry() public {
        _regN(alice, "old-", 0, CAP, 1);
        _expireOneYear();
        _reg(bob, "old-9", 1);
        vm.prank(alice);
        vm.expectRevert(bytes("Not your name"));
        reg.renew("old-9", 1);
        assertEq(reg.resolve("old-9"), bob);
        assertFalse(_contains(_names(alice), "old-9"));
        // alice's other expired entries still renewable
        vm.prank(alice);
        reg.renew("old-10", 1);
        assertEq(_names(alice).length, 1);
    }

    function test_PrunedNameTakenByOther_PrimaryNameNotLeakedToOldOwner() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        _reg(bob, "alpha", 1);
        assertEq(reg.primaryName(bob), "alpha");
        assertEq(reg.primaryName(alice), "");
    }

    // ---------- events on the cap path ----------

    function test_Renew_PrunedName_EmitsRenewed() public {
        _reg(alice, "alpha", 1);
        _expireOneYear();
        vm.prank(alice);
        reg.pruneExpired();
        uint256 expectedExpiry = block.timestamp + 2 * YEAR;
        vm.expectEmit(false, true, false, true, address(reg));
        emit NameRenewed("alpha", alice, expectedExpiry);
        vm.prank(alice);
        reg.renew("alpha", 2);
    }

    function test_Register_AfterTwentyExpired_EmitsRegistered() public {
        _regN(alice, "old-", 0, CAP, 1);
        _expireOneYear();
        _commitWait(alice, "fresh");
        uint256 expectedExpiry = block.timestamp + YEAR;
        vm.expectEmit(false, true, false, true, address(reg));
        emit NameRegistered("fresh", alice, expectedExpiry, reg.price1Yr());
        vm.prank(alice);
        reg.register("fresh", 1, keccak256(bytes("fresh")));
    }

    function test_Register_AfterTwentyExpired_ChargesPrice() public {
        _regN(alice, "old-", 0, CAP, 1);
        _expireOneYear();
        uint256 bal = usdc.balanceOf(alice);
        _reg(alice, "fresh", 2);
        assertEq(bal - usdc.balanceOf(alice), reg.price2Yr());
    }

    // ---------- observation: stale primary after full expiry ----------

    /// Documents current behaviour: _primaryNames is only set when empty, so once every name has
    /// expired a freshly registered name does not become primary; primaryName() returns "".
    function test_Observation_PrimaryStaysStaleAfterAllExpiredAndNewRegistration() public {
        _reg(alice, "old-0", 1);
        _expireOneYear();
        _reg(alice, "fresh", 1);
        assertEq(reg.resolve("fresh"), alice);
        assertEq(reg.primaryName(alice), "");
    }

    // ---------- model-based fuzz ----------

    uint256 internal constant POOLN = 24;
    address[2] internal actorsArr;
    address[POOLN] internal mOwner;
    uint256[POOLN] internal mExp;

    function _mActive(uint256 i) internal view returns (bool) {
        return mOwner[i] != address(0) && block.timestamp <= mExp[i];
    }

    function _mCount(address a) internal view returns (uint256 c) {
        for (uint256 i; i < POOLN; i++) {
            if (mOwner[i] == a && _mActive(i)) c++;
        }
    }

    function _check() internal view {
        for (uint256 i; i < POOLN; i++) {
            address exp = _mActive(i) ? mOwner[i] : address(0);
            assertEq(reg.resolve(_n("m-", i)), exp, "resolve");
        }
        for (uint256 k; k < 2; k++) {
            string[] memory n = _names(actorsArr[k]);
            assertEq(n.length, _mCount(actorsArr[k]), "count");
            for (uint256 j; j < n.length; j++) {
                assertEq(reg.resolve(n[j]), actorsArr[k], "listed resolves to owner");
            }
        }
    }

    function _doRegister(address a, uint256 i, uint8 dur) internal {
        string memory name = _n("m-", i);
        bool expected = (mOwner[i] == address(0) || block.timestamp > mExp[i]) && _mCount(a) < CAP;
        bytes32 salt = keccak256(abi.encode(name, block.number));
        vm.startPrank(a);
        reg.commit(keccak256(abi.encodePacked(name, salt, a)));
        vm.roll(block.number + 2);
        bool ok;
        try reg.register(name, dur, salt) {
            ok = true;
        } catch {}
        vm.stopPrank();
        assertEq(ok, expected, "register outcome");
        if (ok) {
            mOwner[i] = a;
            mExp[i] = block.timestamp + uint256(dur) * YEAR;
        }
    }

    function _doRenew(address a, uint256 i, uint8 dur) internal {
        bool expected = mOwner[i] == a && (_mActive(i) || _mCount(a) < CAP);
        bool ok;
        vm.prank(a);
        try reg.renew(_n("m-", i), dur) {
            ok = true;
        } catch {}
        assertEq(ok, expected, "renew outcome");
        if (ok) {
            uint256 base = mExp[i] > block.timestamp ? mExp[i] : block.timestamp;
            mExp[i] = base + uint256(dur) * YEAR;
        }
    }

    function testFuzz_ModelRegisterRenewPruneWarp(uint256 seed) public {
        actorsArr = [alice, bob];
        for (uint256 step; step < 45; step++) {
            uint256 r = uint256(keccak256(abi.encode(seed, step)));
            uint256 op = r % 6;
            address a = actorsArr[(r >> 8) % 2];
            uint256 i = (r >> 16) % POOLN;
            if (op <= 2) {
                _doRegister(a, i, (r >> 32) % 2 == 0 ? 1 : 5);
            } else if (op == 3) {
                _doRenew(a, i, (r >> 32) % 2 == 0 ? 1 : 2);
            } else if (op == 4) {
                vm.prank(a);
                reg.pruneExpired();
            } else {
                vm.warp(block.timestamp + 1 + ((r >> 40) % (400 days)));
            }
            _check();
        }
    }
}
