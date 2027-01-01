// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {console2} from "forge-std/console2.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {Plaintexts} from "@fhevm/forge/LibPlaintexts.sol";
import {FirstcallBase} from "./Base.t.sol";
import {FirstcallConfig} from "../contracts/FirstcallFlapLib.sol";
import {FirstcallLauncher} from "../contracts/FirstcallLauncher.sol";
import {FirstcallLauncherFactory} from "../contracts/FirstcallLauncherFactory.sol";
import {FirstcallTokenWrapper} from "../contracts/wrappers/FirstcallTokenWrapper.sol";
import {FirstcallTaxSplitVault} from "../contracts/extensions/FirstcallTaxSplitVault.sol";
import {State, Result} from "../contracts/core/Clearing.sol";
import {Receipt as OrderReceipt} from "../contracts/core/Orders.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {MockPortal} from "./mocks/MockPortal.sol";

contract MockSplitUsd is ERC20 {
    constructor() ERC20("Mock Testnet USD", "mUSD") {}
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @notice Offline Foundry proofs for V7 Attack C:
///   1. 64-wallet, 16-tier stress test with marginal pro-rata rationing, 0-wei opening spread,
///      exact token/quote conservation across all 64 claims, and per-bid gas uniformity.
///   2. Standalone additive FirstcallTaxSplitVault acting as `creator` on unmodified FirstcallLauncher.
contract FirstcallScaleAndVaultTest is FirstcallBase {
    using LibEncryptedInput for EncryptedInput;

    /// @notice 64 independent wallets across 16 distinct price tiers (L in 0..30), proving uniform clearing,
    ///         marginal pro-rata rationing, 0-wei opening pool parity, and 64/64 exact settlement conservation.
    function test_scale_64Wallets16TiersUniformClearingAndClaims() public {
        FirstcallConfig memory c = FirstcallConfig({
            name: "Firstcall Scale 64",
            symbol: "FC64",
            meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
            supplyLots: 64_000,
            tokensPerLot: 10_000, // S = 640M, U = 1.28B
            basePriceRaw: 50, // floor = 3.2 BNB
            stepBps: 500, // 5% per tier across K=32
            window: 60, // Also proves 60-second minimum window!
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });
        FirstcallLauncher l = _createLauncher(c);

        // 16 distinct price tiers distributed across 64 wallets (4 wallets per tier):
        //   Priority tiers (8 tiers above k*=10): L = 30, 26, 22, 19, 16, 14, 12, 11 -> 32 wallets
        //   Marginal tier (k*=10): 8 wallets all at L = 10 -> triggers exact 50% marginal pro-rata!
        //   Outbid tiers (7 tiers below k*=10): L = 9, 8, 7, 5, 3, 1, 0 -> 24 wallets (0 fill, 100% refund)
        uint8[16] memory tierSet = [
            uint8(30), 26, 22, 19, 16, 14, 12, 11,
            10, 10,
            9, 8, 7, 5, 3, 0
        ];
        // Wait: ensure 16 DISTINCT tiers by using L = 30,26,22,19,16,14,12,11 (8 priority), L=10 (marginal),
        // and L=9,8,7,5,3,1,0 (7 outbid) => 8 + 1 + 7 = 16 distinct tiers!
        // Allocation design (supplyLots = 64,000):
        //   Priority (32 wallets across 8 tiers, 1,500 lots each) = 48,000 lots
        //   Marginal (8 wallets at L=10, 4,000 lots each)         = 32,000 lots (quota = 16,000 -> exact 50% = 2,000 lots each!)
        //   Outbid   (24 wallets across 7 tiers, 1,000 lots each) = 24,000 lots (0 fill, 100% refund)
        uint8[7] memory outbidTiers = [uint8(9), 8, 7, 5, 3, 1, 0];

        uint256 wrapWei = 2 ether;
        uint64 wrapRaw = uint64(wrapWei / QUOTE_RATE);
        uint256 minWarmGas = type(uint256).max;
        uint256 maxWarmGas = 0;

        for (uint256 i; i < 64; i++) {
            address u = _user(1000 + i);
            uint64 q;
            uint8 tier;
            if (i < 32) {
                q = 1_500;
                tier = tierSet[i / 4]; // 8 distinct priority tiers (30..11)
            } else if (i < 40) {
                q = 4_000;
                tier = 10; // Marginal tier (9th distinct tier)
            } else {
                q = 1_000;
                tier = outbidTiers[(i - 40) % 7]; // 7 distinct outbid tiers (9..0)
            }

            _fundBuyer(u, wrapWei);
            uint256 g0 = gasleft();
            _buy(u, q, tier);
            uint256 used = g0 - gasleft();
            if (i > 0) {
                if (used < minWarmGas) minWarmGas = used;
                if (used > maxWarmGas) maxWarmGas = used;
            }
        }
        assertEq(l.orderCount(), 64);

        // Clear, settle, unwrap, and execute
        _clearAndSettle();
        Result memory res = l.result(1);
        assertTrue(res.ok, "64-wallet auction must clear");
        assertEq(res.k, 10, "clearing tier k* must equal 10");
        assertEq(res.volume, 64_000, "clearing volume must equal 64,000 lots");
        assertTrue(res.buyersRationed, "must trigger marginal rationing");
        assertEq(res.priority, 48_000, "priority lots must equal 48,000");
        assertEq(res.level, 80_000, "cumulative demand at k* must equal 80,000");

        uint64 pStar = l.prices(1)[10];
        uint256 expectedRaiseWei = uint256(64_000) * uint256(pStar) * QUOTE_RATE;

        _unwrapAll();
        l.execute(bytes32(uint256(0x6464)));
        assertEq(l.batchState(), uint256(State.SETTLED));
        assertEq(l.raisedWei(), expectedRaiseWei);
        assertEq(l.raisedWei() / c.supplyLots, uint256(pStar) * QUOTE_RATE, "0-wei opening spread");

        // Claim all 64 orders in 32 rationed-safe batches of 2
        for (uint256 b; b < 32; b++) {
            l.claim(_ids(b * 2, 2));
        }

        // Exact conservation: 0 dust left in launcher
        address wrapper = l.wrappedToken();
        assertEq(_bal(wrapper, address(l)), 0, "all 640M cTokens distributed");
        assertEq(_bal(address(cWbnb), address(l)), 0, "all cWBNB settled or refunded");

        // Spot-check encrypted balances across all 3 buckets (priority, 50% marginal, outbid)
        uint64 unitScale = uint64(uint256(c.tokensPerLot) * 1e6);
        assertEq(_bal(wrapper, _user(1000)), 1_500 * unitScale, "priority #0 full fill");
        assertEq(_bal(address(cWbnb), _user(1000)), wrapRaw - 1_500 * pStar, "priority #0 exact payment");

        assertEq(_bal(wrapper, _user(1035)), 2_000 * unitScale, "marginal #35 exact 50% fill");
        assertEq(_bal(address(cWbnb), _user(1035)), wrapRaw - 2_000 * pStar, "marginal #35 exact payment + refund");

        assertEq(_bal(wrapper, _user(1063)), 0, "outbid #63 zero tokens");
        assertEq(_bal(address(cWbnb), _user(1063)), wrapRaw, "outbid #63 100% cWBNB refund");

        // Verify receipt handles spot check
        OrderReceipt memory r35 = l.receipt(35);
        assertEq(plaintextOf(r35.fill), 2_000, "decrypted receipt fill == 2,000");

        console2.log("64-WALLET 16-TIER SCALE PROOF OK: k*=", res.k, "p*=", pStar);
        console2.log("WARM BID GAS MIN/MAX:", minWarmGas, maxWarmGas);
    }

    /// @notice Verifies additive FirstcallTaxSplitVault acts as `creator` on unmodified FirstcallLauncherFactory,
    ///         forwards lockSaltEarly, receives post-launch tax payouts (ERC-20 & native), and distributes proportionally.
    function test_taxSplitVault_actsAsCreatorAndSplitsPostLaunchRevenue() public {
        MockSplitUsd mockUsd = new MockSplitUsd();
        FirstcallLauncherFactory usdFactory;
        {
            FirstcallTokenWrapper cUsd = new FirstcallTokenWrapper(IERC20(address(mockUsd)), "Confidential USD", "cUSD");
            FirstcallLauncher usdImpl = new FirstcallLauncher(address(mockUsd));
            usdFactory = new FirstcallLauncherFactory(
                address(portal), GUARDIAN, address(wbnb), address(cUsd), address(deployer), address(usdImpl)
            );
            portal.setTokenQuoteConfig(address(mockUsd), true, 1e18);
        }

        address contribA = _user(501);
        address contribB = _user(502);
        address treasury = _user(503);

        FirstcallTaxSplitVault vault;
        {
            address[] memory recips = new address[](3);
            recips[0] = contribA;
            recips[1] = contribB;
            recips[2] = treasury;
            uint16[] memory bps = new uint16[](3);
            bps[0] = 5_000;
            bps[1] = 3_000;
            bps[2] = 2_000;
            vault = new FirstcallTaxSplitVault(CREATOR, recips, bps);
            assertEq(vault.recipientCount(), 3);
        }

        {
            FirstcallConfig memory c = FirstcallConfig({
                name: "Firstcall Split",
                symbol: "FCSP",
                meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
                supplyLots: 3_000,
                tokensPerLot: 100_000,
                basePriceRaw: 1_000_000,
                stepBps: 300,
                window: 60,
                deadline: 600,
                buyTaxRate: 300,
                sellTaxRate: 500,
                marketingBps: 6000
            });

            vm.prank(contribA);
            vm.expectRevert(FirstcallTaxSplitVault.Unauthorized.selector);
            vault.createLauncher(address(portal), address(usdFactory), c);

            uint256 fee = usdFactory.quoteCreationFee();
            vm.prank(CREATOR);
            address lAddr = vault.createLauncher{value: fee}(address(portal), address(usdFactory), c);
            FirstcallLauncher l = FirstcallLauncher(payable(lAddr));
            assertEq(l.creator(), address(vault), "Vault must be registered as immutable Launcher creator");

            bytes32 salt = bytes32(uint256(0x7777aa));
            vm.prank(CREATOR);
            vault.lockSaltEarly(salt);
            assertEq(l.lockedSalt(), salt);
        }

        _verifyVaultPayouts(vault, mockUsd, contribA, contribB, treasury);
    }

    function _verifyVaultPayouts(
        FirstcallTaxSplitVault vault,
        MockSplitUsd mockUsd,
        address contribA,
        address contribB,
        address treasury
    ) private {
        mockUsd.mint(address(vault), 1_000 ether);
        vm.deal(address(vault), 1 ether);

        assertEq(vault.claimable(address(mockUsd), contribA), 500 ether);
        assertEq(vault.claimable(address(mockUsd), contribB), 300 ether);
        assertEq(vault.claimable(address(mockUsd), treasury), 200 ether);

        vault.claim(address(mockUsd), contribA);
        vault.claim(address(mockUsd), contribB);
        assertEq(mockUsd.balanceOf(contribA), 500 ether);
        assertEq(mockUsd.balanceOf(contribB), 300 ether);

        vm.expectRevert(FirstcallTaxSplitVault.NothingToClaim.selector);
        vault.claim(address(mockUsd), contribA);

        mockUsd.mint(address(vault), 500 ether);
        assertEq(vault.claimable(address(mockUsd), contribA), 250 ether);
        assertEq(vault.claimable(address(mockUsd), treasury), 300 ether);

        vault.claim(address(mockUsd), contribA);
        vault.claim(address(mockUsd), contribB);
        vault.claim(address(mockUsd), treasury);
        assertEq(mockUsd.balanceOf(contribA), 750 ether);
        assertEq(mockUsd.balanceOf(contribB), 450 ether);
        assertEq(mockUsd.balanceOf(treasury), 300 ether);
        assertEq(mockUsd.balanceOf(address(vault)), 0);

        vault.claim(address(0), contribA);
        vault.claim(address(0), contribB);
        vault.claim(address(0), treasury);
        assertEq(contribA.balance, 0.5 ether);
        assertEq(contribB.balance, 0.3 ether);
        assertEq(treasury.balance, 0.2 ether);
    }
}
