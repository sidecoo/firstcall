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
import {FirstcallWrapperDeployer} from "../contracts/wrappers/FirstcallWrapperDeployer.sol";
import {FirstcallTokenWrapper} from "../contracts/wrappers/FirstcallTokenWrapper.sol";
import {FirstcallTaxSplitVault} from "../contracts/extensions/FirstcallTaxSplitVault.sol";
import {IPortal} from "../contracts/flap/IPortal.sol";
import {State, Result} from "../contracts/core/Clearing.sol";

interface IFlapTestUsdFork {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface ICUsdFork {
    function wrap(address to, uint256 amount) external returns (bytes32);
    function setOperator(address operator, uint48 until) external;
    function confidentialBalanceOf(address account) external view returns (euint64);
}

interface IV2PairFork {
    function token0() external view returns (address);
    function getReserves() external view returns (uint112, uint112, uint32);
    function totalSupply() external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
}

interface IV2RouterFork {
    function swapExactTokensForTokensSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;
}

interface IFlapTokenTaxFork {
    function taxProcessor() external view returns (address);
}

interface ITaxProcessorFork {
    function dispatch() external;
}

/// @notice Real BSC Testnet (Chain 97) Fork proofs against the FROZEN deployed USD Factory (`0xBE2A...199d`)
///         and real Flap Pool Launch Portal v1.3.0 (`0x00004210...0000`):
///         1. Standalone additive `FirstcallTaxSplitVault` acting as `creator`, receiving live Flap `TaxProcessor`
///            USD fee payouts after real V2 swaps, and splitting them proportionally to contributors.
///         2. 64-wallet, 16-tier stress test against the frozen Chain-97 USD Factory + real Flap Portal.
contract FirstcallTaxSplitForkTest is TestFhevm {
    using LibEncryptedInput for EncryptedInput;

    address internal constant PORTAL_97 = 0x000042108465206185A077Edc3F3fd2b49060000;
    address internal constant GUARDIAN_97 = 0x00004d58290854c5E9880F4b5B1993c6Ad8b0000;
    address internal constant WBNB_97 = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    address internal constant TEST_USD_97 = 0x190C989D5665a0e404B444b53CAE9AbCfb600157;
    address internal constant TOKEN_IMPL_97 = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    address internal constant PANCAKE_ROUTER_97 = 0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3;
    address internal constant DEAD = 0x000000000000000000000000000000000000dEaD;

    uint256 internal constant FEE = 1e14;
    uint256 internal constant QUOTE_RATE = 1e12;

    bool internal forked;
    uint256 internal saltCounter;
    address internal admin = address(uint160(0xF00D9001));
    FirstcallWrapperDeployer internal deployer;
    FirstcallTokenWrapper internal cUsd;
    FirstcallLauncherFactory internal usdFactory;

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
        vm.deal(admin, 10 ether);
        deployer = new FirstcallWrapperDeployer();
        cUsd = new FirstcallTokenWrapper(IERC20(TEST_USD_97), "Confidential Testnet USD", "cUSD");
        FirstcallLauncher usdImpl = new FirstcallLauncher(TEST_USD_97);
        usdFactory = new FirstcallLauncherFactory(
            PORTAL_97, GUARDIAN_97, WBNB_97, address(cUsd), address(deployer), address(usdImpl)
        );
    }

    function _user(uint256 i) internal pure returns (address) {
        return address(uint160(0xBEEF0000 + i));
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

    function _bal(address confToken, address u) internal returns (uint64) {
        euint64 h = ERC7984(confToken).confidentialBalanceOf(u);
        if (euint64.unwrap(h) == bytes32(0)) return 0;
        return plaintextOf(h);
    }

    /// @notice Fork E2E: FirstcallTaxSplitVault acts as `creator` on the FROZEN Chain-97 USD Factory (0xBE2A...199d),
    ///         launches a real 0x7777 token on real Flap Portal v1.3.0, receives real Flap TaxProcessor USD fees
    ///         from PancakeSwap V2 swaps, and splits them proportionally to contributors.
    function test_fork_taxSplitVaultWithRealFlapPortalAndTaxProcessor() public {
        vm.skip(!forked);
        assertEq(block.chainid, 97);

        FirstcallTaxSplitVault vault = _deployTaxSplitVaultFork();
        FirstcallLauncher l = _launchViaTaxSplitVaultFork(vault);
        address token = _settleAndExecuteTaxSplitFork(l);
        _swapDispatchAndVerifySplitFork(vault, token);
    }

    function _deployTaxSplitVaultFork() private returns (FirstcallTaxSplitVault) {
        address[] memory recips = new address[](3);
        recips[0] = _user(1);
        recips[1] = _user(2);
        recips[2] = _user(3);
        uint16[] memory bps = new uint16[](3);
        bps[0] = 6_000;
        bps[1] = 2_500;
        bps[2] = 1_500;
        return new FirstcallTaxSplitVault(admin, recips, bps);
    }

    function _launchViaTaxSplitVaultFork(FirstcallTaxSplitVault vault) private returns (FirstcallLauncher l) {
        FirstcallConfig memory c = FirstcallConfig({
            name: "Firstcall Split Fork",
            symbol: "FCSF",
            meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
            supplyLots: 3_000,
            tokensPerLot: 100_000,
            basePriceRaw: 1_000_000,
            stepBps: 300,
            window: 60,
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });
        uint256 fee = usdFactory.quoteCreationFee();
        vm.prank(admin);
        address lAddr = vault.createLauncher{value: fee}(PORTAL_97, address(usdFactory), c);
        l = FirstcallLauncher(payable(lAddr));
        assertEq(l.creator(), address(vault), "Vault is creator on unmodified FirstcallLauncherFactory");

        bytes32 salt = _mine7777Salt("firstcall-taxsplit-fork");
        vm.prank(admin);
        vault.lockSaltEarly(salt);

        uint256 wrapWei = 3_000 ether;
        (,,, bytes32 ladder,,) = l.info(1);
        for (uint256 i; i < 3; i++) {
            address u = _user(10 + i);
            vm.deal(u, 0.1 ether);
            IFlapTestUsdFork(TEST_USD_97).mint(u, wrapWei);
            vm.startPrank(u);
            IFlapTestUsdFork(TEST_USD_97).approve(address(cUsd), wrapWei);
            cUsd.wrap(u, wrapWei);
            cUsd.setOperator(lAddr, uint48(block.timestamp + 2 days));
            vm.stopPrank();

            EncryptedInput memory e = encryptValues(tvUint64(1_200), tvUint8(5), lAddr, u);
            vm.prank(u);
            l.submitBuy{value: FEE}(
                ladder, type(uint64).max, e.externalEuint64At(0), e.externalEuint8At(1), e.inputProof()
            );
        }
    }

    function _settleAndExecuteTaxSplitFork(FirstcallLauncher l) private returns (address token) {
        (, uint64 closeAt,,,,) = l.info(1);
        vm.warp(closeAt + 1);
        for (uint256 s; s < 6; s++) {
            l.clearStep(1);
        }
        {
            (Plaintexts memory p, bytes memory clearProof) = decryptPublicWithSignatures(l.handles(1));
            l.settle(1, p.abiEncoded(), clearProof);
        }
        {
            l.requestUnwrap();
            bytes32[] memory uHs = new bytes32[](1);
            uHs[0] = l.requestId();
            (, bytes memory uProof) = decryptPublicWithSignatures(uHs);
            l.finalizeUnwrap(uProof);
        }
        l.execute(bytes32(0));
        assertEq(l.batchState(), uint256(State.SETTLED));
        token = l.launchedToken();
        assertEq(uint16(uint160(token)), 0x7777);
    }

    function _swapDispatchAndVerifySplitFork(FirstcallTaxSplitVault vault, address token) private {
        address trader = _user(90);
        vm.deal(trader, 1 ether);
        IFlapTestUsdFork(TEST_USD_97).mint(trader, 2_000 ether);
        address[] memory buyPath = new address[](2);
        buyPath[0] = TEST_USD_97;
        buyPath[1] = token;
        address[] memory sellPath = new address[](2);
        sellPath[0] = token;
        sellPath[1] = TEST_USD_97;

        vm.startPrank(trader);
        IFlapTestUsdFork(TEST_USD_97).approve(PANCAKE_ROUTER_97, 2_000 ether);
        IV2RouterFork(PANCAKE_ROUTER_97).swapExactTokensForTokensSupportingFeeOnTransferTokens(
            1_500 ether, 0, buyPath, trader, block.timestamp + 300
        );
        uint256 tokBal = IERC20(token).balanceOf(trader);
        IERC20(token).approve(PANCAKE_ROUTER_97, tokBal);
        IV2RouterFork(PANCAKE_ROUTER_97).swapExactTokensForTokensSupportingFeeOnTransferTokens(
            tokBal / 2, 0, sellPath, trader, block.timestamp + 300
        );
        vm.stopPrank();

        address tp = IFlapTokenTaxFork(token).taxProcessor();
        ITaxProcessorFork(tp).dispatch();

        uint256 vaultUsd = IFlapTestUsdFork(TEST_USD_97).balanceOf(address(vault));
        assertGt(vaultUsd, 0, "Flap TaxProcessor must route MARKETING USD to FirstcallTaxSplitVault");

        uint256 cA = vault.claim(TEST_USD_97, _user(1));
        uint256 cB = vault.claim(TEST_USD_97, _user(2));
        uint256 cT = vault.claim(TEST_USD_97, _user(3));
        assertEq(cA, (vaultUsd * 6_000) / 10_000);
        assertEq(cB, (vaultUsd * 2_500) / 10_000);
        assertEq(cT, (vaultUsd * 1_500) / 10_000);
        console2.log("FORK TAX-SPLIT VAULT OK: token=", token, "taxProcessor=", tp);
        console2.log("FORK TAX-SPLIT USD DISTRIBUTED (wei):", vaultUsd, "contribA=", cA);
    }

    /// @notice Fork E2E: 64-wallet, 16-tier stress test against FROZEN Chain-97 USD Factory (0xBE2A...199d)
    ///         and real Flap Portal v1.3.0 with real Zama FHEVM + HCULimit active.
    function test_fork_64Wallet16TierStressOnRealFlapPortal() public {
        vm.skip(!forked);
        assertEq(block.chainid, 97);

        FirstcallLauncher l = _deploy64WalletForkLauncher();
        (uint256 minWarmGas, uint256 maxWarmGas) = _submit64WalletForkBids(l);
        _settleExecuteAndVerify64WalletFork(l, minWarmGas, maxWarmGas);
    }

    function _deploy64WalletForkLauncher() private returns (FirstcallLauncher l) {
        FirstcallConfig memory c = FirstcallConfig({
            name: "Firstcall Fork 64",
            symbol: "FF64",
            meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
            supplyLots: 6_400,
            tokensPerLot: 50_000, // S = 320M, U = 640M
            basePriceRaw: 1_000_000, // 1.0 USD/lot -> floor = 6,400 USD
            stepBps: 300,
            window: 60,
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });
        uint256 fee = usdFactory.quoteCreationFee();
        vm.prank(admin);
        address lAddr = IPortal(PORTAL_97).newLauncher{value: fee}(address(usdFactory), abi.encode(c));
        l = FirstcallLauncher(payable(lAddr));
        bytes32 salt = _mine7777Salt("firstcall-fork-64-stress");
        vm.prank(admin);
        l.lockSaltEarly(salt);
    }

    function _submit64WalletForkBids(FirstcallLauncher l)
        private
        returns (uint256 minWarmGas, uint256 maxWarmGas)
    {
        uint8[8] memory prioTiers = [uint8(28), 25, 22, 19, 16, 14, 12, 11];
        uint8[7] memory outTiers = [uint8(9), 8, 7, 5, 3, 1, 0];
        uint256 wrapWei = 1_500 ether;
        (,,, bytes32 ladder,,) = l.info(1);
        minWarmGas = type(uint256).max;

        // Mint & approve once from admin so fork RPC only fetches 1 TEST_USD_97 holder slot (not 64),
        // then wrap directly to each of the 64 distinct bidder wallets.
        IFlapTestUsdFork(TEST_USD_97).mint(admin, wrapWei * 64);
        vm.prank(admin);
        IFlapTestUsdFork(TEST_USD_97).approve(address(cUsd), wrapWei * 64);

        for (uint256 i; i < 64; i++) {
            address u = _user(500 + i);
            uint64 q = i < 32 ? 150 : (i < 40 ? 400 : 100);
            uint8 tier = i < 32 ? prioTiers[i / 4] : (i < 40 ? 10 : outTiers[(i - 40) % 7]);

            vm.deal(u, 0.1 ether);
            vm.prank(admin);
            cUsd.wrap(u, wrapWei);
            vm.prank(u);
            cUsd.setOperator(address(l), uint48(block.timestamp + 2 days));

            EncryptedInput memory e = encryptValues(tvUint64(q), tvUint8(tier), address(l), u);
            uint256 g0 = gasleft();
            vm.prank(u);
            l.submitBuy{value: FEE}(
                ladder, type(uint64).max, e.externalEuint64At(0), e.externalEuint8At(1), e.inputProof()
            );
            uint256 used = g0 - gasleft();
            if (i > 0) {
                if (used < minWarmGas) minWarmGas = used;
                if (used > maxWarmGas) maxWarmGas = used;
            }
        }
        assertEq(l.orderCount(), 64);
    }

    function _settleExecuteAndVerify64WalletFork(
        FirstcallLauncher l,
        uint256 minWarmGas,
        uint256 maxWarmGas
    ) private {
        (, uint64 closeAt,,,,) = l.info(1);
        vm.warp(closeAt + 1);
        for (uint256 s; s < 6; s++) {
            l.clearStep(1);
        }
        {
            (Plaintexts memory p, bytes memory clearProof) = decryptPublicWithSignatures(l.handles(1));
            l.settle(1, p.abiEncoded(), clearProof);
        }
        Result memory res = l.result(1);
        assertTrue(res.ok && res.buyersRationed);
        assertEq(res.k, 10);
        assertEq(res.volume, 6_400);
        assertEq(res.priority, 4_800);
        assertEq(res.level, 8_000);

        {
            l.requestUnwrap();
            bytes32[] memory uHs = new bytes32[](1);
            uHs[0] = l.requestId();
            (, bytes memory uProof) = decryptPublicWithSignatures(uHs);
            l.finalizeUnwrap(uProof);
        }
        l.execute(bytes32(0));
        assertEq(l.batchState(), uint256(State.SETTLED));

        address token = l.launchedToken();
        address pool = l.launchedPool();
        assertEq(uint16(uint160(token)), 0x7777);

        {
            IV2PairFork pair = IV2PairFork(pool);
            (uint112 r0, uint112 r1,) = pair.getReserves();
            uint256 quoteRes = pair.token0() == token ? uint256(r1) : uint256(r0);
            assertEq(quoteRes / 6_400, l.clearingPriceWei(), "0-wei opening spread on 64-wallet fork launch");
            assertEq(pair.balanceOf(DEAD), pair.totalSupply() - 1000, "100% distributable LP burned");
        }

        for (uint256 b; b < 32; b++) {
            uint256[] memory ids = new uint256[](2);
            ids[0] = b * 2;
            ids[1] = b * 2 + 1;
            l.claim(ids);
        }

        address wrapper = l.wrappedToken();
        assertEq(_bal(wrapper, address(l)), 0, "0 cToken dust");
        assertEq(_bal(address(cUsd), address(l)), 0, "0 cUSD dust");

        uint64 unitScale = uint64(50_000 * 1e6);
        assertEq(_bal(wrapper, _user(500)), 150 * unitScale);
        assertEq(_bal(wrapper, _user(535)), 200 * unitScale);
        assertEq(_bal(wrapper, _user(563)), 0);
        assertEq(_bal(address(cUsd), _user(563)), uint64(1_500 ether / QUOTE_RATE));

        console2.log("FORK 64-WALLET 16-TIER OK: token=", token, "pool=", pool);
        console2.log("FORK 64-WALLET CLEARING: k*=", res.k, "priceWei=", l.clearingPriceWei());
        console2.log("FORK 64-WALLET WARM GAS MIN/MAX:", minWarmGas, maxWarmGas);
    }
}
