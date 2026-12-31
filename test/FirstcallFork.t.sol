// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {Plaintexts} from "@fhevm/forge/LibPlaintexts.sol";
import {euint64} from "encrypted-types/EncryptedTypes.sol";
import {console2} from "forge-std/console2.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {FirstcallLauncher} from "../contracts/FirstcallLauncher.sol";
import {FirstcallLauncherFactory} from "../contracts/FirstcallLauncherFactory.sol";
import {FirstcallConfig} from "../contracts/FirstcallFlapLib.sol";
import {ConfidentialWBNB} from "../contracts/wrappers/ConfidentialWBNB.sol";
import {FirstcallWrapperDeployer} from "../contracts/wrappers/FirstcallWrapperDeployer.sol";
import {FirstcallTokenWrapper} from "../contracts/wrappers/FirstcallTokenWrapper.sol";
import {IPortal} from "../contracts/flap/IPortal.sol";
import {State, Result} from "../contracts/core/Clearing.sol";
import {Receipt as OrderReceipt} from "../contracts/core/Orders.sol";

interface IFlapTokenView {
    function mainPool() external view returns (address);
    function buyTaxRate() external view returns (uint16);
    function sellTaxRate() external view returns (uint16);
    function taxExpirationTime() external view returns (uint256);
    function quoteToken() external view returns (address);
    function totalSupply() external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
}

interface IV2PairView {
    function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast);
    function token0() external view returns (address);
    function token1() external view returns (address);
    function totalSupply() external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
}

interface IACLv {
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
}

interface IFlapTestUsd {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @notice End-to-end fork tests against the real Flap Pool Launch Portal (v1.3.0) and Zama FHEVM on BSC Testnet (chain 97).
/// @dev Requires env `BNB_SMART_CHAIN_TESTNET_RPC_URL` (optional `FORK_BLOCK`, default 149193331). Zero real tBNB spent.
contract FirstcallForkTest is TestFhevm {
    using LibEncryptedInput for EncryptedInput;

    address internal constant PORTAL_97 = 0x000042108465206185A077Edc3F3fd2b49060000;
    address internal constant GUARDIAN_97 = 0x00004d58290854c5E9880F4b5B1993c6Ad8b0000;
    address internal constant WBNB_97 = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    address internal constant TEST_USD_97 = 0x190C989D5665a0e404B444b53CAE9AbCfb600157;
    address internal constant TOKEN_IMPL_97 = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    address internal constant LIVE_USD_FACTORY_97 = 0xBE2A2bD902788b366250E962497a046158e6199d;
    address internal constant LIVE_CUSD_97 = 0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7;
    address internal constant DEAD = 0x000000000000000000000000000000000000dEaD;

    uint256 internal constant FEE = 1e14;
    uint256 internal constant QUOTE_RATE = 1e12;

    bool internal forked;
    uint256 internal saltCounter;
    address internal creator = address(uint160(0xF00D0001));

    ConfidentialWBNB internal cWbnb;
    FirstcallWrapperDeployer internal deployer;
    FirstcallLauncher internal impl;
    FirstcallLauncherFactory internal factory;

    function setUp() public override {
        super.setUp();
        if (bytes(vm.envOr("BNB_SMART_CHAIN_TESTNET_RPC_URL", string(""))).length == 0) return;
        uint256 pinBlock = vm.envOr("FORK_BLOCK", uint256(0));
        if (pinBlock == 0) {
            fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"));
        } else {
            fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"), pinBlock);
        }
        forked = true;
        deployer = new FirstcallWrapperDeployer();
        vm.deal(creator, 50 ether);
    }

    function _ensureBnbStack() internal {
        if (address(factory) != address(0)) return;
        cWbnb = new ConfidentialWBNB(IERC20(WBNB_97));
        impl = new FirstcallLauncher(address(0));
        factory = new FirstcallLauncherFactory(
            PORTAL_97, GUARDIAN_97, WBNB_97, address(cWbnb), address(deployer), address(impl)
        );
    }

    function _user(uint256 i) internal pure returns (address) {
        return address(uint160(0xCAFE0000 + i));
    }

    function _mine7777Salt(bytes32 seed) internal returns (bytes32 salt) {
        uint256 start = ++saltCounter << 128;
        for (uint256 i = start;; ++i) {
            assembly ("memory-safe") {
                mstore(0x00, seed)
                mstore(0x20, i)
                salt := keccak256(0x00, 0x40)
            }
            address predicted = Clones.predictDeterministicAddress(TOKEN_IMPL_97, salt, PORTAL_97);
            if (uint16(uint160(predicted)) == 0x7777) return salt;
        }
    }

    function _cfg() internal pure returns (FirstcallConfig memory) {
        return FirstcallConfig({
            name: "Firstcall Fork",
            symbol: "FCFK",
            meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
            supplyLots: 50_000,
            tokensPerLot: 10_000, // U = 1_000_000_000 tokens (18 dec), S = 500_000_000 tokens
            basePriceRaw: 50, // floor = 2.5 BNB
            stepBps: 500, // 5% per tier, K=32
            window: 120,
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });
    }

    function _createViaRealPortal(FirstcallConfig memory c) internal returns (FirstcallLauncher l) {
        _ensureBnbStack();
        uint256 creationFee = factory.quoteCreationFee();
        assertEq(creationFee, IPortal(PORTAL_97).SALT_LOCK_FEE() + 0.005 ether);
        vm.prank(creator);
        address addr = IPortal(PORTAL_97).newLauncher{value: creationFee}(address(factory), abi.encode(c));
        l = FirstcallLauncher(payable(addr));
        assertEq(IPortal(PORTAL_97).getLauncher(addr).launcherFactory, address(factory));
    }

    function _fundAndBuy(FirstcallLauncher l, address u, uint256 bnbWrap, uint64 q, uint8 L)
        internal
        returns (uint256 id)
    {
        vm.deal(u, bnbWrap + 1 ether);
        vm.startPrank(u);
        cWbnb.wrapNative{value: bnbWrap}(u);
        cWbnb.setOperator(address(l), uint48(block.timestamp + 2 days));
        vm.stopPrank();

        EncryptedInput memory e = encryptValues(tvUint64(q), tvUint8(L), address(l), u);
        (,,, bytes32 ladder,,) = l.info(1);
        vm.prank(u);
        id = l.submitBuy{value: FEE}(
            ladder, type(uint64).max, e.externalEuint64At(0), e.externalEuint8At(1), e.inputProof()
        );
    }

    function _bal(address confToken, address u) internal returns (uint64) {
        euint64 h = ERC7984(confToken).confidentialBalanceOf(u);
        if (euint64.unwrap(h) == bytes32(0)) return 0;
        return plaintextOf(h);
    }

    function test_fork_endToEndRealFlapPortalAndPoolPriceParity() public {
        vm.skip(!forked);
        assertEq(block.chainid, 97);

        FirstcallConfig memory c = _cfg();
        FirstcallLauncher l = _createViaRealPortal(c);

        string memory desc = l.description();
        assertGt(bytes(desc).length, 100);
        assertLe(bytes(desc).length, 4096);

        (uint64 pStar, uint256 expectedRaiseWei) = _submitClearAndUnwrapFork(l);

        // Mine real 0x7777 vanity salt for FlapDirectTaxToken and execute atomically on real Portal
        bytes32 salt = _mine7777Salt("firstcall-fork-e2e");
        vm.prank(_user(77));
        l.execute(salt);
        assertEq(l.batchState(), uint256(State.SETTLED));

        _verifyRealPortalAndPoolFork(l, c, pStar, expectedRaiseWei);
        _verifyClaimsAndUnwrapFork(l, c, pStar);
    }

    function _submitClearAndUnwrapFork(FirstcallLauncher l)
        private
        returns (uint64 pStar, uint256 expectedRaiseWei)
    {
        uint64[5] memory qs = [uint64(15_000), 20_000, 20_000, 10_000, 15_000];
        uint8[5] memory ls = [uint8(12), 8, 5, 5, 1];
        for (uint256 i; i < 5; i++) {
            _fundAndBuy(l, _user(i), 8 ether, qs[i], ls[i]);
        }

        // Verify persistent FHE ACL on escrow handle
        OrderReceipt memory r0 = l.receipt(0);
        address acl = fhevm.protocol().acl;
        assertTrue(IACLv(acl).persistAllowed(euint64.unwrap(r0.escrow), address(l)), "persistAllowed(escrow, launcher)");

        (, uint64 closeAt,,,,) = l.info(1);
        vm.warp(closeAt + 1);
        for (uint256 s; s < 6; s++) {
            l.clearStep(1);
        }
        (Plaintexts memory p, bytes memory clearProof) = decryptPublicWithSignatures(l.handles(1));
        l.settle(1, p.abiEncoded(), clearProof);

        Result memory res = l.result(1);
        assertTrue(res.ok);
        assertEq(res.k, 5);
        assertEq(res.volume, 50_000);

        pStar = l.prices(1)[5];
        expectedRaiseWei = uint256(50_000) * uint256(pStar) * QUOTE_RATE;
        console2.log("Fork clearing tier k* =", res.k);
        console2.log("Fork clearing price p* (raw/lot) =", pStar);
        console2.log("Fork total raised R (wei) =", expectedRaiseWei);

        l.requestUnwrap();
        bytes32[] memory uHandles = new bytes32[](1);
        uHandles[0] = l.requestId();
        (, bytes memory uProof) = decryptPublicWithSignatures(uHandles);
        l.finalizeUnwrap(uProof);
        assertEq(l.batchState(), uint256(State.UNWRAPPED));
    }

    function _verifyRealPortalAndPoolFork(
        FirstcallLauncher l,
        FirstcallConfig memory c,
        uint64 pStar,
        uint256 expectedRaiseWei
    ) private view {
        address token = l.launchedToken();
        address pool = l.launchedPool();
        address wrapper = l.wrappedToken();
        assertEq(uint16(uint160(token)), 0x7777, "token address must end with 0x7777");
        assertTrue(pool != address(0) && wrapper != address(0));

        {
            (uint256 allocTotal, uint256 allocPoolTok, uint256 allocPoolQuote) =
                IPortal(PORTAL_97).getLaunchAllocation(token);
            assertEq(allocTotal, 1_000_000_000 ether);
            assertEq(allocPoolTok, 500_000_000 ether);
            assertEq(allocPoolQuote, expectedRaiseWei);
        }

        {
            IV2PairView pair = IV2PairView(pool);
            (uint112 res0, uint112 res1,) = pair.getReserves();
            uint256 poolTokRes = pair.token0() == token ? uint256(res0) : uint256(res1);
            uint256 poolWbnbRes = pair.token0() == token ? uint256(res1) : uint256(res0);
            assertEq(poolTokRes, 500_000_000 ether, "pool token reserve == S");
            assertEq(poolWbnbRes, expectedRaiseWei, "pool WBNB reserve == R = S * p*");
            assertEq(poolWbnbRes / c.supplyLots, uint256(pStar) * QUOTE_RATE, "initial pool price == clearing price p*");

            uint256 lpTotal = pair.totalSupply();
            assertEq(pair.balanceOf(DEAD), lpTotal - 1000, "all LP burned to DEAD");
            assertEq(pair.balanceOf(address(l)), 0, "launcher holds 0 LP");
            assertEq(pair.balanceOf(creator), 0, "creator holds 0 LP");
            console2.log("FORK E2E OK: poolWbnbRes =", poolWbnbRes);
            console2.log("FORK E2E OK: poolTokRes =", poolTokRes);
        }

        uint64 expectedW = uint64(uint256(c.supplyLots) * uint256(c.tokensPerLot) * 1e6);
        assertEq(l.receivedTokenWei(), 500_000_000 ether, "initializeDistribution received exact 50% supply");
        assertEq(l.wrappedBase(), expectedW, "wrapper received exact 50% supply without tax");
        assertEq(IFlapTokenView(token).buyTaxRate(), 300);
        assertEq(IFlapTokenView(token).sellTaxRate(), 500);
        assertEq(IFlapTokenView(token).quoteToken(), WBNB_97);

        console2.log("FORK E2E OK: token =", token);
        console2.log("FORK E2E OK: pool =", pool);
        console2.log("FORK E2E OK: wrapper =", wrapper);
    }

    function _verifyClaimsAndUnwrapFork(FirstcallLauncher l, FirstcallConfig memory c, uint64 pStar) private {
        address token = l.launchedToken();
        address wrapper = l.wrappedToken();
        uint64 wrapRaw = uint64(8 ether / QUOTE_RATE);
        uint64 expectedW = uint64(uint256(c.supplyLots) * uint256(c.tokensPerLot) * 1e6);

        uint256[] memory b1 = new uint256[](2);
        b1[0] = 0;
        b1[1] = 1;
        l.claim(b1);
        uint256[] memory b2 = new uint256[](2);
        b2[0] = 2;
        b2[1] = 3;
        l.claim(b2);
        uint256[] memory b3 = new uint256[](1);
        b3[0] = 4;
        l.claim(b3);

        uint64[5] memory expLots = [uint64(15_000), 20_000, 10_000, 5_000, 0];
        uint64 unitScale = uint64(uint256(c.tokensPerLot) * 1e6);
        uint64 sumTok;
        for (uint256 i; i < 5; i++) {
            uint64 gotTok = _bal(wrapper, _user(i));
            uint64 gotQuote = _bal(address(cWbnb), _user(i));
            assertEq(gotTok, expLots[i] * unitScale);
            assertEq(gotQuote, wrapRaw - expLots[i] * pStar);
            sumTok += gotTok;
        }
        assertEq(sumTok, expectedW);
        assertEq(_bal(wrapper, address(l)), 0);
        assertEq(_bal(address(cWbnb), address(l)), 0);

        uint64 u0Raw = expLots[0] * unitScale;
        vm.startPrank(_user(0));
        euint64 u0BalH = ERC7984(wrapper).confidentialBalanceOf(_user(0));
        bytes32 tokUnwrapReq = FirstcallTokenWrapper(wrapper).unwrap(_user(0), _user(0), u0BalH);
        vm.stopPrank();
        bytes32[] memory tHs = new bytes32[](1);
        tHs[0] = tokUnwrapReq;
        (, bytes memory tProof) = decryptPublicWithSignatures(tHs);
        FirstcallTokenWrapper(wrapper).finalizeUnwrap(tokUnwrapReq, u0Raw, tProof);
        assertEq(IFlapTokenView(token).balanceOf(_user(0)), uint256(u0Raw) * QUOTE_RATE);
    }

    function test_fork_saltFrontrunAndTimeoutRewrapRefund() public {
        vm.skip(!forked);
        assertEq(block.chainid, 97);

        FirstcallConfig memory c = _cfg();
        FirstcallLauncher l = _createViaRealPortal(c);

        uint256 wrapWei = 5 ether;
        uint64 wrapRaw = uint64(wrapWei / QUOTE_RATE);
        for (uint256 i; i < 3; i++) {
            _fundAndBuy(l, _user(20 + i), wrapWei, 20_000, 3);
        }

        (, uint64 closeAt,,,,) = l.info(1);
        vm.warp(closeAt + 1);
        for (uint256 s; s < 6; s++) {
            l.clearStep(1);
        }
        (Plaintexts memory p, bytes memory clearProof) = decryptPublicWithSignatures(l.handles(1));
        l.settle(1, p.abiEncoded(), clearProof);

        l.requestUnwrap();
        bytes32[] memory uHandles = new bytes32[](1);
        uHandles[0] = l.requestId();
        (, bytes memory uProof) = decryptPublicWithSignatures(uHandles);
        l.finalizeUnwrap(uProof);

        // Front-runner locks vanity salt on real Portal before Launcher
        bytes32 stolenSalt = _mine7777Salt("firstcall-fork-frontrun");
        address frontrunner = _user(99);
        vm.deal(frontrunner, 1 ether);
        vm.prank(frontrunner);
        IPortal(PORTAL_97).lockSalt{value: IPortal(PORTAL_97).SALT_LOCK_FEE()}(stolenSalt, 0);

        // Launcher execute reverts atomically on SaltAlreadyLockedByAnotherUser
        vm.expectRevert();
        l.execute(stolenSalt);
        assertEq(l.batchState(), uint256(State.UNWRAPPED));

        // After deadline expires, abort rewraps native BNB -> real WBNB -> cWBNB and refunds 100%
        vm.warp(uint256(closeAt) + c.deadline + 1);
        l.abort(1);
        assertEq(l.batchState(), uint256(State.REFUNDING));

        for (uint256 i; i < 3; i++) {
            l.claimRefund(i);
            assertEq(_bal(address(cWbnb), _user(20 + i)), wrapRaw);
        }
        assertEq(_bal(address(cWbnb), address(l)), 0);
        console2.log("FORK REWRAP OK: 100% cWBNB restored and refunded after real Portal salt front-run + timeout");
    }

    /// @notice Day-0 / WP-2 Fork Probe: real BSC Testnet Flap Portal (v1.3.0) + official mintable Testnet USD (0x190C...0157)
    ///         + lockSaltEarly + 0x7777 vanity token + real PancakeSwap V2 USD pool + 0-wei parity + LP burn + cToken unwrap.
    function test_fork_endToEndRealFlapPortalUsdQuoteAndEarlySaltLock() public {
        vm.skip(!forked);
        assertEq(block.chainid, 97);

        FirstcallTokenWrapper cUsd = new FirstcallTokenWrapper(IERC20(TEST_USD_97), "Confidential Testnet USD", "cUSD");
        FirstcallLauncher usdImpl = new FirstcallLauncher(TEST_USD_97);
        FirstcallLauncherFactory usdFactory = new FirstcallLauncherFactory(
            PORTAL_97, GUARDIAN_97, WBNB_97, address(cUsd), address(deployer), address(usdImpl)
        );

        FirstcallConfig memory c = FirstcallConfig({
            name: "Firstcall USD Fork",
            symbol: "FCUF",
            meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
            supplyLots: 3_000,
            tokensPerLot: 100_000, // S = 300M, U = 600M
            basePriceRaw: 1_000_000, // 1.0 USD/lot => floor = 3,000 USD (meets create $1,500 & graduation $3,000)
            stepBps: 300,
            window: 120,
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });

        uint256 creationFee = usdFactory.quoteCreationFee();
        vm.prank(creator);
        FirstcallLauncher l =
            FirstcallLauncher(payable(IPortal(PORTAL_97).newLauncher{value: creationFee}(address(usdFactory), abi.encode(c))));

        // Pre-lock real 0x7777 vanity salt while OPEN (F-04)
        bytes32 salt = _mine7777Salt("firstcall-fork-usd-e2e");
        vm.prank(creator);
        l.lockSaltEarly(salt);
        assertEq(l.lockedSalt(), salt);
        assertEq(l.saltFeeReserve(), 0);

        // 4 buyers mint official Flap Testnet USD, wrap into cUSD, and submit FHE bids
        uint256 wrapWei = 5_000 ether;
        {
            uint64[4] memory qs = [uint64(1_000), 1_200, 1_600, 1_000];
            uint8[4] memory ls = [uint8(10), 6, 4, 1];
            for (uint256 i; i < 4; i++) {
                address u = _user(60 + i);
                vm.deal(u, 0.1 ether);
                IFlapTestUsd(TEST_USD_97).mint(u, wrapWei);
                vm.startPrank(u);
                IFlapTestUsd(TEST_USD_97).approve(address(cUsd), wrapWei);
                cUsd.wrap(u, wrapWei);
                cUsd.setOperator(address(l), uint48(block.timestamp + 2 days));
                vm.stopPrank();

                EncryptedInput memory e = encryptValues(tvUint64(qs[i]), tvUint8(ls[i]), address(l), u);
                (,,, bytes32 ladder,,) = l.info(1);
                vm.prank(u);
                l.submitBuy{value: FEE}(
                    ladder, type(uint64).max, e.externalEuint64At(0), e.externalEuint8At(1), e.inputProof()
                );
            }
        }

        (, uint64 closeAt,,,,) = l.info(1);
        vm.warp(closeAt + 1);
        for (uint256 s; s < 6; s++) {
            l.clearStep(1);
        }
        {
            (Plaintexts memory p, bytes memory clearProof) = decryptPublicWithSignatures(l.handles(1));
            l.settle(1, p.abiEncoded(), clearProof);
        }

        uint64 pStar;
        {
            Result memory res = l.result(1);
            assertTrue(res.ok);
            assertEq(res.k, 4);
            assertEq(res.volume, 3_000);
            pStar = l.prices(1)[4];
        }
        uint256 expectedRaiseWei = uint256(3_000) * uint256(pStar) * QUOTE_RATE;

        {
            l.requestUnwrap();
            bytes32[] memory uHs = new bytes32[](1);
            uHs[0] = l.requestId();
            (, bytes memory uProof) = decryptPublicWithSignatures(uHs);
            l.finalizeUnwrap(uProof);
        }
        assertEq(IFlapTestUsd(TEST_USD_97).balanceOf(address(l)), expectedRaiseWei);

        // Execute with bytes32(0) using pre-locked 0x7777 salt on real Flap Portal (0 native value sent!)
        vm.prank(_user(77));
        l.execute(bytes32(0));
        assertEq(l.batchState(), uint256(State.SETTLED));

        _verifyUsdPoolFork(l, c.supplyLots, pStar, expectedRaiseWei);
        _verifyUsdClaimsFork(l, cUsd, wrapWei);
    }

    function _verifyUsdPoolFork(FirstcallLauncher l, uint64 supplyLots, uint64 pStar, uint256 expectedRaiseWei)
        private
        view
    {
        address token = l.launchedToken();
        address pool = l.launchedPool();
        assertEq(uint16(uint160(token)), 0x7777, "USD-quoted token must still end in 0x7777");
        assertEq(IFlapTokenView(token).quoteToken(), TEST_USD_97, "token quote must be official Flap Testnet USD");

        IV2PairView pair = IV2PairView(pool);
        (uint112 res0, uint112 res1,) = pair.getReserves();
        uint256 poolTokRes = pair.token0() == token ? uint256(res0) : uint256(res1);
        uint256 poolUsdRes = pair.token0() == token ? uint256(res1) : uint256(res0);
        assertEq(poolTokRes, 300_000_000 ether, "pool token reserve == S");
        assertEq(poolUsdRes, expectedRaiseWei, "pool USD reserve == R = S * p*");
        assertEq(poolUsdRes / supplyLots, uint256(pStar) * QUOTE_RATE, "0-wei pool price parity in USD");
        assertEq(pair.balanceOf(DEAD), pair.totalSupply() - 1000, "all USD LP burned to DEAD");
        console2.log("USD FORK E2E OK: token =", token);
        console2.log("USD FORK E2E OK: pool =", pool);
        console2.log("USD FORK E2E OK: poolUsdRes =", poolUsdRes);
    }

    function _verifyUsdClaimsFork(FirstcallLauncher l, FirstcallTokenWrapper cUsd, uint256 wrapWei) private {
        uint256[] memory b1 = new uint256[](2);
        b1[0] = 0;
        b1[1] = 1;
        l.claim(b1);
        uint256[] memory b2 = new uint256[](2);
        b2[0] = 2;
        b2[1] = 3;
        l.claim(b2);
        assertEq(_bal(l.wrappedToken(), address(l)), 0);
        assertEq(_bal(address(cUsd), address(l)), 0);
        assertEq(_bal(address(cUsd), _user(63)), uint64(wrapWei / QUOTE_RATE), "outbid buyer gets 100% cUSD refund");
    }

    function _mineNon7777Salt(bytes32 seed) internal returns (bytes32 salt) {
        uint256 start = (++saltCounter << 128) + 1;
        for (uint256 i = start;; ++i) {
            assembly ("memory-safe") {
                mstore(0x00, seed)
                mstore(0x20, i)
                salt := keccak256(0x00, 0x40)
            }
            address predicted = Clones.predictDeterministicAddress(TOKEN_IMPL_97, salt, PORTAL_97);
            if (uint16(uint160(predicted)) != 0x7777) return salt;
        }
    }

    /// @notice Empirical BSC Testnet Fork proof for F-12 (post-clearing invalid-salt veto attempt against real Flap Portal v1.3.0):
    ///         even if creator leaves lockedSalt == 0 during OPEN and tries to call lockSaltEarly(non7777Salt) after clearing,
    ///         real Flap Portal v1.3.0 rejects lockSalt(badSalt, 0) immediately with VanityAddressRequirementNotMet(address)
    ///         (0xca4c5b2d), atomically rolling back lockedSalt == 0 so any permissionless keeper can still execute(validSalt).
    ///         (Defense-in-depth fallback against a relaxed Portal is verified in FirstcallUnit.t.sol.)
    function test_fork_postClearingInvalidSaltVetoBlockedByRealPortal() public {
        vm.skip(!forked);
        assertEq(block.chainid, 97);

        FirstcallTokenWrapper cUsd = new FirstcallTokenWrapper(IERC20(TEST_USD_97), "Confidential Testnet USD", "cUSD");
        FirstcallLauncher usdImpl = new FirstcallLauncher(TEST_USD_97);
        FirstcallLauncherFactory usdFactory = new FirstcallLauncherFactory(
            PORTAL_97, GUARDIAN_97, WBNB_97, address(cUsd), address(deployer), address(usdImpl)
        );

        FirstcallConfig memory c = FirstcallConfig({
            name: "Firstcall Salt Veto",
            symbol: "FCSV",
            meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
            supplyLots: 3_000,
            tokensPerLot: 100_000,
            basePriceRaw: 1_000_000,
            stepBps: 300,
            window: 120,
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });

        uint256 creationFee = usdFactory.quoteCreationFee();
        vm.prank(creator);
        FirstcallLauncher l = FirstcallLauncher(
            payable(IPortal(PORTAL_97).newLauncher{value: creationFee}(address(usdFactory), abi.encode(c)))
        );
        // Creator intentionally leaves lockedSalt == 0 during OPEN window
        assertEq(l.lockedSalt(), bytes32(0));

        uint256 wrapWei = 5_000 ether;
        for (uint256 i; i < 3; i++) {
            address u = _user(120 + i);
            vm.deal(u, 0.1 ether);
            IFlapTestUsd(TEST_USD_97).mint(u, wrapWei);
            vm.startPrank(u);
            IFlapTestUsd(TEST_USD_97).approve(address(cUsd), wrapWei);
            cUsd.wrap(u, wrapWei);
            cUsd.setOperator(address(l), uint48(block.timestamp + 2 days));
            vm.stopPrank();

            EncryptedInput memory e = encryptValues(tvUint64(1_200), tvUint8(5), address(l), u);
            (,,, bytes32 ladder,,) = l.info(1);
            vm.prank(u);
            l.submitBuy{value: FEE}(
                ladder, type(uint64).max, e.externalEuint64At(0), e.externalEuint8At(1), e.inputProof()
            );
        }

        (, uint64 closeAt,,,,) = l.info(1);
        vm.warp(closeAt + 1);
        for (uint256 s; s < 6; s++) {
            l.clearStep(1);
        }
        {
            (Plaintexts memory p, bytes memory clearProof) = decryptPublicWithSignatures(l.handles(1));
            l.settle(1, p.abiEncoded(), clearProof);
        }
        assertTrue(l.result(1).ok);

        {
            l.requestUnwrap();
            bytes32[] memory uHs = new bytes32[](1);
            uHs[0] = l.requestId();
            (, bytes memory uProof) = decryptPublicWithSignatures(uHs);
            l.finalizeUnwrap(uProof);
        }
        assertEq(l.batchState(), uint256(State.UNWRAPPED));

        // Post-clearing veto attempt: creator tries to lock a non-0x7777 salt after seeing clearing price
        bytes32 badSalt = _mineNon7777Salt("firstcall-invalid-salt-veto");
        address badPredicted = Clones.predictDeterministicAddress(TOKEN_IMPL_97, badSalt, PORTAL_97);
        assertTrue(uint16(uint160(badPredicted)) != 0x7777);

        // Real Flap Portal v1.3.0 immediately reverts inside lockSalt(badSalt, 0) with VanityAddressRequirementNotMet(badPredicted)
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSignature("VanityAddressRequirementNotMet(address)", badPredicted));
        l.lockSaltEarly(badSalt);

        // Atomic rollback preserves lockedSalt == 0 and saltFeeReserve, defeating the veto attempt
        assertEq(l.lockedSalt(), bytes32(0));
        assertEq(l.saltFeeReserve(), IPortal(PORTAL_97).SALT_LOCK_FEE());

        // Permissionless keeper completes launch with a valid 0x7777 salt without creator cooperation
        bytes32 validSalt = 0x34fff89f0d10a6781b35798a8cea2e59ba66706a0b3b48845d73cf9d36a1835b;
        assertEq(uint16(uint160(Clones.predictDeterministicAddress(TOKEN_IMPL_97, validSalt, PORTAL_97))), 0x7777);
        vm.prank(_user(199));
        l.execute(validSalt);
        assertEq(l.batchState(), uint256(State.SETTLED));
        assertEq(uint16(uint160(l.launchedToken())), 0x7777);
        console2.log("REAL PORTAL VETO DEFENSE VERIFIED: badSalt reverted VanityAddressRequirementNotMet & keeper launched", l.launchedToken());
    }

    /// @notice 12-wallet marginal-rationed fork proof against real Flap Portal v1.3.0:
    ///         measures gas/log side-channel isomorphism across 9 distinct price tiers, 16x warm funded bid sizes (50-800 lots),
    ///         and 0-capital spam (which uses ~16k less gas and is distinguishable as zero-balance, while neutralized to 0 fills),
    ///         verifies buyersRationed == true exact conservation across all 12 claims, and proves disclose() ACL.
    function test_fork_12WalletMarginalRationingSideChannelAndDiscloseAcl() public {
        vm.skip(!forked);
        assertEq(block.chainid, 97);

        (FirstcallLauncher l, FirstcallTokenWrapper cUsd) = _deploy12WalletUsdLauncherFork();
        uint256 wrapWei = 4_000 ether;
        _submit12WalletBidsFork(l, cUsd, wrapWei);
        _clearSettleAndExecute12WalletFork(l);
        _verify12WalletClaimsAndDiscloseFork(l, cUsd, wrapWei);
    }

    function _deploy12WalletUsdLauncherFork()
        private
        returns (FirstcallLauncher l, FirstcallTokenWrapper cUsd)
    {
        cUsd = new FirstcallTokenWrapper(IERC20(TEST_USD_97), "Confidential Testnet USD", "cUSD");
        FirstcallLauncher usdImpl = new FirstcallLauncher(TEST_USD_97);
        FirstcallLauncherFactory usdFactory = new FirstcallLauncherFactory(
            PORTAL_97, GUARDIAN_97, WBNB_97, address(cUsd), address(deployer), address(usdImpl)
        );
        FirstcallConfig memory c = FirstcallConfig({
            name: "Firstcall Scale 12",
            symbol: "FC12",
            meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
            supplyLots: 3_000,
            tokensPerLot: 100_000,
            basePriceRaw: 1_000_000,
            stepBps: 300,
            window: 180,
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });
        uint256 creationFee = usdFactory.quoteCreationFee();
        vm.prank(creator);
        l = FirstcallLauncher(
            payable(IPortal(PORTAL_97).newLauncher{value: creationFee}(address(usdFactory), abi.encode(c)))
        );
        bytes32 salt = 0xb53b05e3d64705c9f121566c08fb13c1d21153dfa9937dbaa83a51c6e3468d57;
        assertEq(uint16(uint160(Clones.predictDeterministicAddress(TOKEN_IMPL_97, salt, PORTAL_97))), 0x7777);
        vm.prank(creator);
        l.lockSaltEarly(salt);
    }

    function _submit12WalletBidsFork(FirstcallLauncher l, FirstcallTokenWrapper cUsd, uint256 wrapWei) private {
        uint64[12] memory qs = [
            uint64(600), 500, 400, 300,
            700, 600, 500, 400,
            800, 500, 50,
            5_000
        ];
        uint8[12] memory ls = [
            uint8(20), 15, 11, 9,
            7, 7, 7, 7,
            4, 2, 0,
            31
        ];
        (,,, bytes32 ladder,,) = l.info(1);
        for (uint256 i; i < 12; i++) {
            address u = _user(200 + i);
            vm.deal(u, 0.1 ether);
            if (i < 11) {
                IFlapTestUsd(TEST_USD_97).mint(u, wrapWei);
                vm.startPrank(u);
                IFlapTestUsd(TEST_USD_97).approve(address(cUsd), wrapWei);
                cUsd.wrap(u, wrapWei);
                cUsd.setOperator(address(l), uint48(block.timestamp + 2 days));
                vm.stopPrank();
            } else {
                vm.prank(u);
                cUsd.setOperator(address(l), uint48(block.timestamp + 2 days));
            }
            EncryptedInput memory e = encryptValues(tvUint64(qs[i]), tvUint8(ls[i]), address(l), u);
            uint256 g0 = gasleft();
            vm.prank(u);
            l.submitBuy{value: FEE}(
                ladder, type(uint64).max, e.externalEuint64At(0), e.externalEuint8At(1), e.inputProof()
            );
            console2.log("SIDECHANNEL_BID", i, g0 - gasleft());
        }
    }

    function _clearSettleAndExecute12WalletFork(FirstcallLauncher l) private {
        (, uint64 closeAt,,,,) = l.info(1);
        vm.warp(closeAt + 1);
        for (uint256 s; s < 6; s++) {
            l.clearStep(1);
        }
        (Plaintexts memory p, bytes memory clearProof) = decryptPublicWithSignatures(l.handles(1));
        l.settle(1, p.abiEncoded(), clearProof);

        Result memory res = l.result(1);
        assertTrue(res.ok);
        assertEq(res.k, 7);
        assertEq(res.volume, 3_000);
        assertTrue(res.buyersRationed, "must trigger marginal pro-rata rationing");
        assertEq(res.priority, 1_800);
        assertEq(res.level, 4_000);

        l.requestUnwrap();
        bytes32[] memory uHs = new bytes32[](1);
        uHs[0] = l.requestId();
        (, bytes memory uProof) = decryptPublicWithSignatures(uHs);
        l.finalizeUnwrap(uProof);

        vm.prank(_user(299));
        l.execute(bytes32(0));
        assertEq(l.batchState(), uint256(State.SETTLED));
        assertEq(uint16(uint160(l.launchedToken())), 0x7777);
    }

    function _verify12WalletClaimsAndDiscloseFork(
        FirstcallLauncher l,
        FirstcallTokenWrapper cUsd,
        uint256 wrapWei
    ) private {
        for (uint256 b; b < 6; b++) {
            uint256[] memory ids = new uint256[](2);
            ids[0] = b * 2;
            ids[1] = b * 2 + 1;
            l.claim(ids);
        }

        address wrapper = l.wrappedToken();
        assertEq(_bal(wrapper, address(l)), 0, "all cToken distributed");
        assertEq(_bal(address(cUsd), address(l)), 0, "all cUSD settled or refunded");
        assertEq(_bal(wrapper, _user(211)), 0, "unfunded spam receives 0 tokens");
        assertEq(_bal(address(cUsd), _user(211)), 0, "unfunded spam drains 0 cUSD");
        uint64 wrapRaw = uint64(wrapWei / QUOTE_RATE);
        for (uint256 i = 8; i < 11; i++) {
            assertEq(_bal(wrapper, _user(200 + i)), 0);
            assertEq(_bal(address(cUsd), _user(200 + i)), wrapRaw);
        }

        address auditor = _user(290);
        address unauthorized = _user(291);
        OrderReceipt memory r0 = l.receipt(0);
        address acl = fhevm.protocol().acl;
        assertFalse(IACLv(acl).persistAllowed(euint64.unwrap(r0.delivered), auditor));
        assertFalse(IACLv(acl).persistAllowed(euint64.unwrap(r0.delivered), unauthorized));

        vm.prank(_user(200));
        l.disclose(0, auditor);

        assertTrue(IACLv(acl).persistAllowed(euint64.unwrap(r0.delivered), auditor), "auditor granted ACL");
        assertTrue(IACLv(acl).persistAllowed(euint64.unwrap(r0.escrow), auditor), "auditor granted escrow ACL");
        assertFalse(IACLv(acl).persistAllowed(euint64.unwrap(r0.delivered), unauthorized), "unauthorized still blocked");
    }
}
