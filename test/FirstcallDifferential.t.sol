// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FirstcallBase} from "./Base.t.sol";
import {FirstcallConfig} from "../contracts/FirstcallFlapLib.sol";
import {State, Result} from "../contracts/core/Clearing.sol";

/// @notice >= 256-run differential fuzz suite comparing encrypted 32-tier Firstcall against a plaintext brute-force oracle.
contract FirstcallDifferentialTest is FirstcallBase {
    uint64[32] internal demand;
    uint64[6] internal qty;
    uint8[6] internal limits;
    bool[6] internal isFundedOrder;
    uint64[6] internal expFill;
    uint64[6] internal expDelivered;
    uint64[6] internal expPayment;

    function testFuzz_fixedSupply32TierDifferential(uint256 seed) public {
        _resetArrays();

        uint64 supplyLots = uint64(5_000 + (seed % 45_000));
        uint64 basePriceRaw = uint64(500 + ((seed >> 24) % 200)); // >= 2.5 BNB even at S=5_000
        uint16 taxBps = uint16(((seed >> 40) % 4) == 0 ? 317 : 0); // 25% of runs test non-divisible W % S != 0

        FirstcallConfig memory c = FirstcallConfig({
            name: "DiffToken",
            symbol: "DIFF",
            meta: "bafkreidiff",
            supplyLots: supplyLots,
            tokensPerLot: 1_000,
            basePriceRaw: basePriceRaw,
            stepBps: 300,
            window: 120,
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });
        _createLauncher(c);

        uint64[] memory grid = launcher.prices(1);
        uint256 fundedCount;
        uint64[6] memory initialQuoteRaw;

        for (uint8 i; i < 6; i++) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            uint64 q = uint64(r % (supplyLots / 2 + 10));
            uint8 L = uint8((r >> 32) % 32);
            bool makeUnfunded = ((r >> 48) % 16) == 0;

            uint256 neededWei = uint256(q) * uint256(grid[L]) * QUOTE_RATE;
            uint256 wrapWei = makeUnfunded && neededWei > QUOTE_RATE ? (neededWei / 2) : (neededWei + 1 ether);
            wrapWei -= wrapWei % QUOTE_RATE;
            if (wrapWei == 0) wrapWei = QUOTE_RATE;

            _fundBuyer(_user(i), wrapWei);
            initialQuoteRaw[i] = uint64(wrapWei / QUOTE_RATE);
            _buy(_user(i), q, L);

            bool funded = (q > 0) && (uint256(q) * uint256(grid[L]) <= initialQuoteRaw[i]);
            qty[i] = funded ? q : 0;
            limits[i] = L;
            isFundedOrder[i] = funded;
            if (funded) {
                fundedCount++;
                for (uint8 k; k <= L; k++) {
                    demand[k] += q;
                }
            }
        }

        // Plaintext brute-force oracle for fixed supply S
        uint8 split;
        for (uint8 k; k < 32; k++) {
            if (demand[k] >= supplyLots) split++;
        }

        _clearAndSettle();
        Result memory res = launcher.result(1);

        if (fundedCount < 3 || split == 0) {
            // I6: failed batch masks all quantities and refunds 100%
            assertEq(abi.encode(res), abi.encode(Result(false, 0, 0, false, 0, 0)));
            assertEq(launcher.batchState(), uint256(State.REFUNDING));
            for (uint256 i; i < 6; i++) {
                launcher.claimRefund(i);
                assertEq(_bal(address(cWbnb), _user(i)), initialQuoteRaw[i]);
            }
            assertEq(_bal(address(cWbnb), address(launcher)), 0);
            return;
        }

        uint8 kStar = split - 1;
        uint64 priority = kStar < 31 ? demand[kStar + 1] : 0;
        uint64 level = demand[kStar];

        assertTrue(res.ok);
        assertEq(res.k, kStar);
        assertEq(res.volume, supplyLots);
        assertTrue(res.buyersRationed);
        assertEq(res.priority, priority);
        assertEq(res.level, level);

        _unwrapAll();
        portal.setNextTokenTransferTaxBps(taxBps);
        launcher.execute(keccak256(abi.encode("diff-salt", seed)));
        assertEq(launcher.batchState(), uint256(State.SETTLED));

        uint64 W = launcher.wrappedBase();
        _computeOracleAllocations(res, W, grid);

        bool needPrep = (W % supplyLots != 0) && (supplyLots < level);
        // Claim in reversed order to verify order-independence
        for (uint256 rev = 6; rev > 0; rev--) {
            uint256 idx = rev - 1;
            if (needPrep) launcher.prepareClaim(idx);
            launcher.claim(_ids(idx, 1));
            assertEq(_bal(launcher.wrappedToken(), _user(idx)), expDelivered[idx]);
            assertEq(_bal(address(cWbnb), _user(idx)), initialQuoteRaw[idx] - expPayment[idx]);
        }

        // I1 / I7 / I13: exact solvency & zero residual balances
        assertEq(_bal(launcher.wrappedToken(), address(launcher)), 0);
        assertEq(_bal(address(cWbnb), address(launcher)), 0);
    }

    struct OracleAcc {
        uint64 marginal;
        uint64 priorSeen;
        uint64 totalFill;
        uint64 totalDelivered;
        uint64 totalPaid;
    }

    function _computeOracleAllocations(Result memory r, uint64 W, uint64[] memory grid) private {
        uint64 S = r.volume;
        uint64 pStar = grid[r.k];
        uint64 quota = S - r.priority;
        uint64 denom = r.level - r.priority;
        OracleAcc memory a;

        for (uint256 i; i < 6; i++) {
            uint64 startX;
            uint64 endX;
            if (S == r.level) {
                startX = a.priorSeen;
                uint64 fill = limits[i] >= r.k ? qty[i] : 0;
                a.priorSeen += fill;
                endX = a.priorSeen;
            } else {
                uint64 curCumBefore = denom == 0 ? 0 : uint64((uint128(a.marginal) * uint128(quota)) / uint128(denom));
                startX = a.priorSeen + curCumBefore;

                if (limits[i] > r.k) a.priorSeen += qty[i];
                if (limits[i] == r.k) a.marginal += qty[i];
                uint64 curCumAfter = denom == 0 ? 0 : uint64((uint128(a.marginal) * uint128(quota)) / uint128(denom));
                endX = a.priorSeen + curCumAfter;
            }

            uint64 fillI = endX - startX;
            uint64 delivI = uint64((uint128(W) * uint128(endX)) / uint128(S))
                - uint64((uint128(W) * uint128(startX)) / uint128(S));
            uint64 payI = fillI * pStar;

            // I3 limit price & I4 no overfill
            assertLe(fillI, qty[i]);
            if (fillI > 0) assertGe(limits[i], r.k);
            assertLe(payI, qty[i] * grid[limits[i]]);

            expFill[i] = fillI;
            expDelivered[i] = delivI;
            expPayment[i] = payI;

            a.totalFill += fillI;
            a.totalDelivered += delivI;
            a.totalPaid += payI;
        }

        // I1 & I2 exact conservation
        assertEq(a.totalFill, S);
        assertEq(a.totalDelivered, W);
        assertEq(a.totalPaid, S * pStar);
    }

    function _resetArrays() private {
        for (uint256 k; k < 32; k++) {
            demand[k] = 0;
        }
        for (uint256 i; i < 6; i++) {
            qty[i] = 0;
            limits[i] = 0;
            isFundedOrder[i] = false;
            expFill[i] = 0;
            expDelivered[i] = 0;
            expPayment[i] = 0;
        }
    }
}
