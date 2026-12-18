// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FirstcallBase} from "./Base.t.sol";
import {FirstcallLauncher} from "../contracts/FirstcallLauncher.sol";
import {FirstcallLauncherFactory} from "../contracts/FirstcallLauncherFactory.sol";
import {FirstcallConfig} from "../contracts/FirstcallFlapLib.sol";
import {LauncherDataSchema} from "../contracts/flap/IVaultSchemas.sol";
import {LauncherFactoryBase} from "../contracts/flap/LauncherFactoryBase.sol";
import {LauncherBase} from "../contracts/flap/LauncherBase.sol";
import {LaunchBook} from "../contracts/core/LaunchBook.sol";
import {CallbookBook} from "../contracts/core/CallbookBook.sol";
import {Orders, Receipt as OrderReceipt} from "../contracts/core/Orders.sol";
import {State, Result} from "../contracts/core/Clearing.sol";
import {MockV2Pool} from "./mocks/MockPortal.sol";
import {ReentrantAttacker} from "./mocks/ReentrantAttacker.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {euint64} from "encrypted-types/EncryptedTypes.sol";

contract FirstcallUnitTest is FirstcallBase {
    bytes32 internal constant SALT_A = keccak256("firstcall-salt-a");
    bytes32 internal constant SALT_B = keccak256("firstcall-salt-b");

    function test_factorySpecSchemaAndImmutability() public {
        assertEq(factory.factorySpecVersion(), "lf-v1");
        assertEq(factory.quoteCreationFee(), 0.005 ether + 0.005 ether);

        // Dynamic quoteCreationFee reads live Portal.SALT_LOCK_FEE()
        portal.setSaltLockFee(0.008 ether);
        assertEq(factory.quoteCreationFee(), 0.008 ether + 0.005 ether);
        portal.setSaltLockFee(0.005 ether);

        // Schema fields: 12 unique names matching FirstcallConfig struct order
        LauncherDataSchema memory s = factory.launcherDataSchema();
        assertFalse(s.isArray);
        assertEq(s.fields.length, 12);
        for (uint256 i; i < s.fields.length; i++) {
            for (uint256 j = i + 1; j < s.fields.length; j++) {
                assertTrue(keccak256(bytes(s.fields[i].name)) != keccak256(bytes(s.fields[j].name)));
            }
        }

        // Direct non-hub call reverts
        FirstcallConfig memory c = _defaultConfig();
        uint256 fee = factory.quoteCreationFee();
        vm.prank(CREATOR);
        vm.expectRevert(abi.encodeWithSelector(LauncherFactoryBase.NotHub.selector, CREATOR));
        factory.newLauncher{value: fee}(CREATOR, abi.encode(c));

        // Immutable: even Flap Guardian cannot upgrade Launcher implementation
        vm.prank(GUARDIAN);
        vm.expectRevert(FirstcallLauncherFactory.ImmutableLauncher.selector);
        factory.upgradeVaultImplementation(address(0x1234));

        // Implementation itself is locked against initialization
        uint64[] memory grid = factory.buildLadder(50, 500);
        vm.expectRevert(FirstcallLauncher.AlreadyInitialized.selector);
        impl.initialize{value: 0.01 ether}(
            address(portal), GUARDIAN, address(wbnb), address(cWbnb), address(deployer), CREATOR, c, grid
        );
    }

    function test_factoryValidationAndDescriptionJson() public {
        FirstcallConfig memory c = _defaultConfig();
        c.name = 'Escaped "Token" \\ Name';
        c.symbol = "ESC\\1";
        FirstcallLauncher l = _createLauncher(c);

        string memory desc = l.description();
        assertGt(bytes(desc).length, 100);
        assertLe(bytes(desc).length, 4096);
        assertEq(portal.getLauncher(address(l)).launcherFactory, address(factory));
        assertTrue(factory.isLauncher(address(l)));
        assertEq(factory.launcherCount(), 1);

        // Trailing non-canonical bytes rejected
        bytes memory badData = abi.encodePacked(abi.encode(c), bytes1(0x01));
        uint256 fee = factory.quoteCreationFee();
        vm.prank(CREATOR);
        vm.expectRevert(FirstcallLauncherFactory.InvalidData.selector);
        portal.newLauncher{value: fee}(address(factory), badData);

        // Floor below Portal 50%-pool minimum (2.5 BNB) rejected at creation
        FirstcallConfig memory low = _defaultConfig();
        low.basePriceRaw = 40; // 50_000 * 40 * 1e12 = 2.0 BNB < 2.5 BNB
        vm.prank(CREATOR);
        vm.expectRevert(FirstcallLauncherFactory.MinRaiseBelowPortalFloor.selector);
        portal.newLauncher{value: fee}(address(factory), abi.encode(low));
    }

    function test_successFullLifecycleAndInitialPoolPriceParity() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);

        uint64[] memory grid = launcher.prices(1);
        assertEq(grid.length, 32);
        assertEq(grid[0], 50);

        // 5 encrypted bidders across different tiers -> clears strictly above floor
        // S = 50_000 lots.
        // u0: 15_000 @ L=15 (priority)
        // u1: 20_000 @ L=10 (priority)
        // u2: 20_000 @ L=6  (marginal tier: priority=35_000, quota=15_000, tier demand=30_000 -> 50% fill)
        // u3: 10_000 @ L=6  (marginal tier: 50% fill)
        // u4: 25_000 @ L=2  (below clearing tier L=6 -> 0 fill, full refund)
        uint64[5] memory qs = [uint64(15_000), 20_000, 20_000, 10_000, 25_000];
        uint8[5] memory ls = [uint8(15), 10, 6, 6, 2];
        uint256[5] memory fundedRaw;

        for (uint256 i; i < 5; i++) {
            uint256 wrapWei = 10 ether;
            _fundBuyer(_user(i), wrapWei);
            fundedRaw[i] = wrapWei / QUOTE_RATE;
            _buy(_user(i), qs[i], ls[i]);
        }
        assertEq(launcher.orderCount(), 5);

        _clearAndSettle();
        Result memory r = launcher.result(1);
        assertTrue(r.ok);
        assertEq(r.k, 6);
        assertEq(r.volume, 50_000);
        assertEq(r.priority, 35_000);
        assertEq(r.level, 65_000);

        uint64 pStar = grid[6];
        uint256 expectedRaiseWei = uint256(50_000) * uint256(pStar) * QUOTE_RATE;
        assertEq(launcher.clearingPriceWei(), uint256(pStar) * QUOTE_RATE);
        assertEq(launcher.raisedWei(), expectedRaiseWei);

        _unwrapAll();
        assertEq(launcher.batchState(), uint256(State.UNWRAPPED));
        assertEq(address(launcher).balance, expectedRaiseWei + 0.005 ether + 0.005 ether + 5 * FEE);

        // Execute atomically: lockSalt + launchTaxTokenV2 + initializeDistribution + wrap
        launcher.execute(SALT_A);
        assertEq(launcher.batchState(), uint256(State.SETTLED));
        assertEq(portal.declaredCreator(launcher.launchedToken()), CREATOR);

        // Verify initial V2 pool price == clearing price p*
        MockV2Pool po = MockV2Pool(launcher.launchedPool());
        assertEq(po.reserveToken(), launcher.poolTokenWei());
        assertEq(po.reserveQuote(), expectedRaiseWei);
        // price per lot in wei = reserveQuote / supplyLots == pStar * QUOTE_RATE
        assertEq(po.reserveQuote() / c.supplyLots, uint256(pStar) * QUOTE_RATE);

        // Verify wrappedBase W == S * tokensPerLot * 1e6 (5e14 raw)
        uint64 expectedW = uint64(uint256(c.supplyLots) * uint256(c.tokensPerLot) * 1e6);
        assertEq(launcher.wrappedBase(), expectedW);

        // Claim all 5 orders (rationed cap = 2 per tx)
        launcher.claim(_ids(0, 2));
        launcher.claim(_ids(2, 2));
        launcher.claim(_ids(4, 1));

        // Expected fills: u0=15_000, u1=20_000, u2=10_000, u3=5_000, u4=0
        uint64[5] memory expLots = [uint64(15_000), 20_000, 10_000, 5_000, 0];
        uint64 unitScale = uint64(uint256(c.tokensPerLot) * 1e6);
        address cTok = launcher.wrappedToken();
        uint64 totalDelivered;
        for (uint256 i; i < 5; i++) {
            uint64 tokBal = _bal(cTok, _user(i));
            uint64 quoteBal = _bal(address(cWbnb), _user(i));
            assertEq(tokBal, expLots[i] * unitScale);
            assertEq(quoteBal, uint64(fundedRaw[i]) - expLots[i] * pStar);
            totalDelivered += tokBal;
        }
        assertEq(totalDelivered, expectedW);
        assertEq(_bal(cTok, address(launcher)), 0);
        assertEq(_bal(address(cWbnb), address(launcher)), 0);
        assertEq(launcher.bondLeft(), 0);
    }

    function test_undersubscribedRefundsAllAndSponsorFee() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);

        // 3 buyers, total demand 30_000 < S = 50_000 -> undersubscribed
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 10_000, 20);
        }

        _clearAndSettle();
        assertEq(launcher.batchState(), uint256(State.REFUNDING));
        assertEq(abi.encode(launcher.result(1)), abi.encode(Result(false, 0, 0, false, 0, 0)));
        assertEq(launcher.launchedToken(), address(0));

        // Full cWBNB refund for all bidders
        for (uint256 i; i < 3; i++) {
            launcher.claimRefund(i);
            assertEq(_bal(address(cWbnb), _user(i)), uint64(5 ether / QUOTE_RATE));
        }
        assertEq(_bal(address(cWbnb), address(launcher)), 0);

        // Creator gets back both BOND and unused SALT_LOCK_FEE via pull credits
        assertEq(launcher.credits(CREATOR), 0.005 ether + 0.005 ether);
        uint256 beforeBal = CREATOR.balance;
        vm.prank(CREATOR);
        launcher.withdraw(payable(CREATOR));
        assertEq(CREATOR.balance - beforeBal, 0.01 ether);
    }

    function test_insufficientFundedOrdersUnder3Cancelled() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);

        // 2 funded buyers covering S=50_000 + 1 unfunded buyer (0 cWBNB balance)
        for (uint256 i; i < 2; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 30_000, 10);
        }
        // user 2 has 0 cWBNB wrapped, only ETH for FEE -> escrow transfer returns 0 -> unfunded
        _fundBuyer(_user(2), 0.001 ether); // insufficient for 30_000 * p_10
        _buy(_user(2), 30_000, 10);

        _clearAndSettle();
        assertEq(launcher.batchState(), uint256(State.REFUNDING));
        assertEq(abi.encode(launcher.result(1)), abi.encode(Result(false, 0, 0, false, 0, 0)));

        for (uint256 i; i < 3; i++) {
            launcher.claimRefund(i);
        }
        assertEq(_bal(address(cWbnb), _user(0)), uint64(5 ether / QUOTE_RATE));
        assertEq(_bal(address(cWbnb), _user(1)), uint64(5 ether / QUOTE_RATE));
        assertEq(_bal(address(cWbnb), _user(2)), uint64(0.001 ether / QUOTE_RATE));
        assertEq(_bal(address(cWbnb), address(launcher)), 0);
    }

    function test_saltFrontrunRetryAndTimeoutRewrapRefund() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, 5);
        }
        _clearAndSettle();
        _unwrapAll();

        // Attacker front-runs SALT_A on Portal
        address attacker = _user(99);
        vm.deal(attacker, 1 ether);
        vm.prank(attacker);
        portal.lockSalt{value: 0.005 ether}(SALT_A, 0);

        // Snapshot to test both paths: (A) retry with fresh salt succeeds; (B) timeout rewraps and refunds
        uint256 snap = vm.snapshotState();

        // Path A: front-run salt reverts atomically; switching to SALT_B succeeds
        vm.expectRevert();
        launcher.execute(SALT_A);
        assertEq(launcher.batchState(), uint256(State.UNWRAPPED));
        assertEq(launcher.saltFeeReserve(), 0.005 ether);

        launcher.execute(SALT_B);
        assertEq(launcher.batchState(), uint256(State.SETTLED));

        // Path B: restore to UNWRAPPED, let deadline expire, abort rewraps BNB -> WBNB -> cWBNB and refunds 100%
        vm.revertToState(snap);
        vm.expectRevert();
        launcher.execute(SALT_A);

        (, uint64 closeAt,,,,) = launcher.info(1);
        vm.warp(uint256(closeAt) + c.deadline + 1);

        vm.expectRevert(CallbookBook.WrongState.selector);
        launcher.execute(SALT_B);

        vm.prank(_user(50));
        launcher.abort(1);
        assertEq(launcher.batchState(), uint256(State.REFUNDING));

        for (uint256 i; i < 3; i++) {
            launcher.claimRefund(i);
            assertEq(_bal(address(cWbnb), _user(i)), uint64(5 ether / QUOTE_RATE));
        }
        assertEq(_bal(address(cWbnb), address(launcher)), 0);
    }

    function test_floorRecheckFailureAndGuardianRestriction() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, 0); // clears at floor 2.5 BNB
        }
        _clearAndSettle();
        assertEq(launcher.batchState(), uint256(State.PRICED));

        // While floor is met, even Flap Guardian CANNOT abort a valid priced launch
        vm.prank(GUARDIAN);
        vm.expectRevert(LaunchBook.FloorStillMet.selector);
        launcher.abortIfBelowFloor();

        uint256 snap = vm.snapshotState();

        // Case 1: Portal drops BNB/USD price 600 -> 300 before requestUnwrap -> immediate REFUNDING
        portal.setQuoteConfig(true, 300e18);
        launcher.requestUnwrap();
        assertEq(launcher.batchState(), uint256(State.REFUNDING));
        for (uint256 i; i < 3; i++) {
            launcher.claimRefund(i);
            assertEq(_bal(address(cWbnb), _user(i)), uint64(5 ether / QUOTE_RATE));
        }

        // Case 2: Portal drops BNB/USD price AFTER unwrap -> Guardian/anyone aborts & rewraps to REFUNDING
        vm.revertToState(snap);
        _unwrapAll();
        portal.setQuoteConfig(true, 300e18);
        vm.prank(GUARDIAN);
        launcher.abortIfBelowFloor();
        assertEq(launcher.batchState(), uint256(State.REFUNDING));
        for (uint256 i; i < 3; i++) {
            launcher.claimRefund(i);
            assertEq(_bal(address(cWbnb), _user(i)), uint64(5 ether / QUOTE_RATE));
        }
    }

    function test_fakeInitializeDistributionRejected() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);

        // Non-hub call rejected
        vm.prank(_user(1));
        vm.expectRevert(abi.encodeWithSelector(LauncherBase.NotHub.selector, _user(1)));
        launcher.initializeDistribution(address(wbnb), 100 ether, "", bytes32(0));

        // Even hub calling outside EXECUTING is rejected
        vm.expectRevert(FirstcallLauncher.NotExecuting.selector);
        portal.forceCallback(address(launcher), address(wbnb), 100 ether);

        // Prepare launch and test double callback during EXECUTING
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, 3);
        }
        _clearAndSettle();
        _unwrapAll();

        portal.setReenterDistribution(true);
        vm.expectRevert(FirstcallLauncher.NotExecuting.selector);
        launcher.execute(SALT_A);

        portal.setReenterDistribution(false);
        launcher.execute(SALT_A);

        // Post-SETTLED hub callback rejected
        address tok = launcher.launchedToken();
        vm.expectRevert(FirstcallLauncher.NotExecuting.selector);
        portal.forceCallback(address(launcher), tok, 100 ether);
    }

    function test_reentrancyAndDirectEthBlocked() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);

        // Direct ETH from non-WBNB rejected
        vm.deal(_user(1), 1 ether);
        vm.prank(_user(1));
        (bool ok,) = address(launcher).call{value: 0.1 ether}("");
        assertFalse(ok);

        // Fund orders, let attacker advance clearStep to earn credits, then try reentering withdraw()
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, 3);
        }
        (, uint64 closeAt,,,,) = launcher.info(1);
        vm.warp(closeAt + 1);

        ReentrantAttacker attacker = new ReentrantAttacker(launcher);
        attacker.advanceClear(1);
        assertGt(launcher.credits(address(attacker)), 0);

        attacker.attackWithdraw();
        assertTrue(attacker.attempted());
        assertFalse(attacker.reenterSucceeded());
        assertEq(launcher.credits(address(attacker)), 0);
    }

    function test_fullClaimBatchCap6AndRationedCap2() public {
        FirstcallConfig memory c = _defaultConfig();
        c.supplyLots = 50_000;
        _createLauncher(c);

        // Exact demand == supply (10 orders x 5_000 = 50_000) -> volume == level -> NOT rationed
        for (uint256 i; i < 10; i++) {
            _fundBuyer(_user(i), 1 ether);
            _buy(_user(i), 5_000, 4);
        }
        _clearAndSettle();
        _unwrapAll();
        launcher.execute(SALT_A);

        // 7 full-fill claims in one tx MUST revert (cap is 6 <= 15M HCU)
        vm.expectRevert(CallbookBook.InvalidOrder.selector);
        launcher.claim(_ids(0, 7));

        // 6 full-fill claims in one tx succeeds
        launcher.claim(_ids(0, 6));
        launcher.claim(_ids(6, 4));
        assertEq(_bal(launcher.wrappedToken(), address(launcher)), 0);
        assertEq(_bal(address(cWbnb), address(launcher)), 0);
    }

    function test_proportionalScalingWithTransferTaxOnWrap() public {
        FirstcallConfig memory c = _defaultConfig();
        c.supplyLots = 50_003; // prime S
        c.tokensPerLot = 7; // 50_003 * 7 * 1e6 * (10000 - 317) / 10000 has remainder mod 50_003
        _createLauncher(c);

        for (uint256 i; i < 4; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, i == 0 ? 10 : 5);
        }
        _clearAndSettle();
        _unwrapAll();

        // Simulate 3.17% transfer tax when Launcher transfers tokens into FirstcallTokenWrapper
        portal.setNextTokenTransferTaxBps(317);
        launcher.execute(SALT_A);

        uint64 W = launcher.wrappedBase();
        uint64 S = launcher.result(1).volume;
        assertEq(S, 50_003);
        assertTrue(W % S != 0);
        assertLt(W, uint64(uint256(S) * uint256(c.tokensPerLot) * 1e6));

        // Rationed + non-exact W requires prepareClaim first
        vm.expectRevert(Orders.NotPrepared.selector);
        launcher.claim(_ids(0, 1));

        // Also batch > 1 rejected when non-exact W
        for (uint256 i; i < 4; i++) {
            launcher.prepareClaim(i);
        }
        vm.expectRevert(CallbookBook.InvalidOrder.selector);
        launcher.claim(_ids(0, 2));

        // Claim in reverse order to prove order-independence of cumulative prefixes
        uint64 sumDelivered;
        for (uint256 i = 4; i > 0; i--) {
            uint256 idx = i - 1;
            launcher.claim(_ids(idx, 1));
            sumDelivered += _bal(launcher.wrappedToken(), _user(idx));
        }
        assertEq(sumDelivered, W);
        assertEq(_bal(launcher.wrappedToken(), address(launcher)), 0);
        assertEq(_bal(address(cWbnb), address(launcher)), 0);
    }

    function test_discloseBeforeAndAfterClaimAndPendingAbort() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, 4);
        }

        // Disclose order 0 to viewer before claim; enforce max 3 viewers
        address v1 = _user(81);
        address v2 = _user(82);
        address v3 = _user(83);
        address v4 = _user(84);
        vm.startPrank(_user(0));
        launcher.disclose(0, v1);
        launcher.disclose(0, v2);
        launcher.disclose(0, v3);
        vm.expectRevert(Orders.UnauthorizedViewer.selector);
        launcher.disclose(0, v4);
        vm.stopPrank();

        _clearAndSettle();
        launcher.requestUnwrap();

        // Timeout while pending unwrap -> ABORTING -> finalizeUnwrap triggers rewrap -> REFUNDING
        (, uint64 closeAt,,,,) = launcher.info(1);
        vm.warp(uint256(closeAt) + c.deadline + 1);
        launcher.abort(1);
        assertEq(launcher.batchState(), uint256(State.ABORTING));

        bytes memory proof = _unwrapProof();
        launcher.finalizeUnwrap(proof);
        assertEq(launcher.batchState(), uint256(State.REFUNDING));

        launcher.claimRefund(0);
        launcher.claimRefund(1);
        launcher.claimRefund(2);

        // Disclose after refund grants outputs ACL too
        vm.prank(_user(1));
        launcher.disclose(1, v1);

        // Retry shortfall is permissionless and leaves zero debt
        launcher.claimShortfall(0);
        OrderReceipt memory rec = launcher.receipt(0);
        assertEq(plaintextOf(rec.quoteDebt), 0);
        assertEq(_bal(address(cWbnb), address(launcher)), 0);
    }

    function test_unfundedOrderInSettledBatchCannotDrainEscrow() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);

        // 3 funded orders clear successfully at tier 4; 4th order is unfunded (escrow == 0, need > 0)
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, 4);
        }
        // Unfunded attacker submits order whose need (2_000 * p_4) fits inside other bidders' refund pool,
        // while holding insufficient balance (escrow transfers 0, need > 0).
        address unfunded = _user(3);
        _fundBuyer(unfunded, 0.001 ether);
        uint64 unfundedStart = _bal(address(cWbnb), unfunded);
        _buy(unfunded, 2_000, 4);

        _clearAndSettle();
        assertEq(launcher.batchState(), uint256(State.PRICED));
        _unwrapAll();
        launcher.execute(SALT_A);
        assertEq(launcher.batchState(), uint256(State.SETTLED));

        // Claim unfunded order first to prove it cannot steal funded buyers' cWBNB refunds
        launcher.claim(_ids(3, 1));
        OrderReceipt memory uRec = launcher.receipt(3);
        assertEq(plaintextOf(uRec.refund), 0);
        assertEq(plaintextOf(uRec.quoteDebt), 0);
        assertEq(_bal(launcher.wrappedToken(), unfunded), 0);
        assertEq(_bal(address(cWbnb), unfunded), unfundedStart);

        // Claim remaining 3 funded orders and verify full solvency & zero leftover
        launcher.claim(_ids(0, 2));
        launcher.claim(_ids(2, 1));
        assertEq(_bal(launcher.wrappedToken(), address(launcher)), 0);
        assertEq(_bal(address(cWbnb), address(launcher)), 0);
    }

    /// @notice Gate-4 regression for F-03: reject supplyLots * tokensPerLot < 2 (pToken <= 1 ether) at creation.
    function test_redteamF03_minSupplyFloorPreventsLaunchMismatch() public {
        uint256 fee = factory.quoteCreationFee();

        // Exact red-team counterexample: supplyLots = 1, tokensPerLot = 1 => pToken = rem = 1 ether
        FirstcallConfig memory bad = _defaultConfig();
        bad.supplyLots = 1;
        bad.tokensPerLot = 1;
        bad.basePriceRaw = 2_500_000; // 2.5 BNB floor
        bad.stepBps = 100;
        vm.prank(CREATOR);
        vm.expectRevert(FirstcallLauncherFactory.InvalidSupply.selector);
        portal.newLauncher{value: fee}(address(factory), abi.encode(bad));

        // Boundary positive case 1: supplyLots = 2, tokensPerLot = 1 => pToken = rem = 2 ether (> 1 ether)
        FirstcallConfig memory minLots = _defaultConfig();
        minLots.supplyLots = 2;
        minLots.tokensPerLot = 1;
        minLots.basePriceRaw = 1_250_000; // 2 * 1.25e6 * 1e12 = 2.5 BNB
        minLots.stepBps = 100;
        FirstcallLauncher l = _createLauncher(minLots);
        assertEq(l.poolTokenWei(), 2 ether);

        // Prove end-to-end execution reaches SETTLED without LaunchMismatch
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 1, 2);
        }
        _clearAndSettle();
        _unwrapAll();
        l.execute(SALT_A);
        assertEq(l.batchState(), uint256(State.SETTLED));
        assertEq(l.receivedTokenWei(), 2 ether);

        // Boundary positive case 2: supplyLots = 1, tokensPerLot = 2 => pToken = 2 ether
        FirstcallConfig memory minTok = _defaultConfig();
        minTok.supplyLots = 1;
        minTok.tokensPerLot = 2;
        minTok.basePriceRaw = 2_500_000;
        minTok.stepBps = 100;
        FirstcallLauncher l2 = _createLauncher(minTok);
        assertEq(l2.poolTokenWei(), 2 ether);
    }

    /// @notice Gate-4 regression for F-06 & F-11a: clearingPriceWei/raisedWei return 0 in ABORTING and REFUNDING.
    function test_redteamF06_abortedAndRefundingGettersReturnZero() public {
        FirstcallConfig memory c = _defaultConfig();
        _createLauncher(c);
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, 4);
        }
        _clearAndSettle();
        assertEq(launcher.batchState(), uint256(State.PRICED));
        assertGt(launcher.clearingPriceWei(), 0);
        assertGt(launcher.raisedWei(), 0);

        uint256 snap = vm.snapshotState();

        // Path A: Pending unwrap timeout -> ABORTING -> getters must already return 0, repeat abort reverts (F-11a)
        launcher.requestUnwrap();
        (, uint64 closeAt,,,,) = launcher.info(1);
        vm.warp(uint256(closeAt) + c.deadline + 1);
        launcher.abort(1);
        assertEq(launcher.batchState(), uint256(State.ABORTING));
        assertEq(launcher.clearingPriceWei(), 0);
        assertEq(launcher.raisedWei(), 0);

        vm.expectRevert(CallbookBook.WrongState.selector);
        launcher.abort(1);

        // Finalize unwrap -> rewrap -> REFUNDING -> getters remain 0
        launcher.finalizeUnwrap(_unwrapProof());
        assertEq(launcher.batchState(), uint256(State.REFUNDING));
        assertEq(launcher.clearingPriceWei(), 0);
        assertEq(launcher.raisedWei(), 0);

        // Path B: Direct floor-drop abort from PRICED -> REFUNDING -> getters return 0
        vm.revertToState(snap);
        portal.setQuoteConfig(true, 200e18);
        launcher.abortIfBelowFloor();
        assertEq(launcher.batchState(), uint256(State.REFUNDING));
        assertEq(launcher.clearingPriceWei(), 0);
        assertEq(launcher.raisedWei(), 0);
    }
}
