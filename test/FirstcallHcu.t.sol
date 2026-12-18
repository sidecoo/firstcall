// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {console2} from "forge-std/console2.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {Plaintexts} from "@fhevm/forge/LibPlaintexts.sol";
import {FirstcallBase} from "./Base.t.sol";
import {FirstcallConfig} from "../contracts/FirstcallFlapLib.sol";

/// @notice Measures exact HCU, critical-path depth, and local gas for every Firstcall operation at K=32.
contract FirstcallHcuTest is FirstcallBase {
    using LibEncryptedInput for EncryptedInput;

    uint256 internal constant HCU_TX_LIMIT = 20_000_000;
    uint256 internal constant HCU_SAFE_LINE = 15_000_000;
    uint256 internal constant HCU_DEPTH_LIMIT = 4_000_000;

    function _start() private returns (uint256) {
        resetHCU();
        return gasleft();
    }

    function _record(string memory label, uint256 gasBefore, uint256 maxTxHcu) private {
        uint256 gasUsed = gasBefore - gasleft();
        FhevmHCUMeter memory m = lastHCU();
        console2.log(
            string.concat(
                "HCU_ROW|",
                label,
                "|",
                vm.toString(m.transaction),
                "|",
                vm.toString(m.maxHandle),
                "|",
                vm.toString(gasUsed)
            )
        );
        assertLe(m.transaction, maxTxHcu, label);
        assertLe(m.maxHandle, HCU_DEPTH_LIMIT, label);
    }

    function test_hcu_rationedLaunchLifecycle() public {
        FirstcallConfig memory c = _defaultConfig();
        uint256 g = _start();
        _createLauncher(c);
        _record("newLauncher (K=32)", g, HCU_SAFE_LINE);

        for (uint256 i; i < 4; i++) {
            _fundBuyer(_user(i), 10 ether);
        }

        // First & subsequent buy orders (worst-case 32-tier mux + 32-tier totals)
        {
            EncryptedInput memory e0 = encryptValues(tvUint64(20_000), tvUint8(31), address(launcher), _user(0));
            (,,, bytes32 ladder,,) = launcher.info(1);
            g = _start();
            vm.prank(_user(0));
            launcher.submitBuy{value: FEE}(ladder, 1, e0.externalEuint64At(0), e0.externalEuint8At(1), e0.inputProof());
            _record("submitBuy first (K=32)", g, HCU_SAFE_LINE);
        }
        {
            EncryptedInput memory e1 = encryptValues(tvUint64(20_000), tvUint8(12), address(launcher), _user(1));
            (,,, bytes32 ladder,,) = launcher.info(1);
            g = _start();
            vm.prank(_user(1));
            launcher.submitBuy{value: FEE}(ladder, 1, e1.externalEuint64At(0), e1.externalEuint8At(1), e1.inputProof());
            _record("submitBuy subsequent (K=32)", g, HCU_SAFE_LINE);
        }
        _buy(_user(2), 20_000, 12);
        _buy(_user(3), 20_000, 12);

        // Disclose to 3 viewers before claim (worst-case ACL fanout)
        for (uint256 j; j < 3; j++) {
            g = _start();
            vm.prank(_user(0));
            launcher.disclose(0, _user(50 + j));
            if (j == 2) _record("disclose (3rd viewer)", g, HCU_SAFE_LINE);
            vm.prank(_user(1));
            launcher.disclose(1, _user(50 + j));
            vm.prank(_user(2));
            launcher.disclose(2, _user(50 + j));
        }

        (, uint64 closeAt,,,,) = launcher.info(1);
        vm.warp(closeAt + 1);
        for (uint256 s; s < 6; s++) {
            g = _start();
            launcher.clearStep(1);
            _record(string.concat("clearStep ", vm.toString(s)), g, HCU_SAFE_LINE);
        }

        (Plaintexts memory p, bytes memory proof) = decryptPublicWithSignatures(launcher.handles(1));
        g = _start();
        launcher.settle(1, p.abiEncoded(), proof);
        _record("settle (5 handles)", g, HCU_SAFE_LINE);

        g = _start();
        launcher.requestUnwrap();
        _record("requestUnwrap", g, HCU_SAFE_LINE);

        bytes memory uProof = _unwrapProof();
        g = _start();
        launcher.finalizeUnwrap(uProof);
        _record("finalizeUnwrap", g, HCU_SAFE_LINE);

        g = _start();
        launcher.execute(keccak256("hcu-salt-1"));
        _record("execute (lock+launch+wrap)", g, HCU_SAFE_LINE);

        g = _start();
        launcher.claim(_ids(0, 1));
        _record("claim rationed x1 (W%S==0)", g, HCU_SAFE_LINE);

        g = _start();
        launcher.claim(_ids(1, 2));
        _record("claim rationed x2 (W%S==0)", g, HCU_SAFE_LINE);

        g = _start();
        launcher.claimShortfall(0);
        _record("claimShortfall", g, HCU_SAFE_LINE);
    }

    function test_hcu_fullClaimBatch6Under15M() public {
        FirstcallConfig memory c = _defaultConfig();
        c.supplyLots = 50_000;
        _createLauncher(c);

        // 8 orders x 6_250 = 50_000 exact -> NOT rationed (full-fill path)
        for (uint256 i; i < 8; i++) {
            _fundBuyer(_user(i), 2 ether);
            _buy(_user(i), 6_250, 4);
        }
        _clearAndSettle();
        _unwrapAll();
        launcher.execute(keccak256("hcu-full-salt"));

        uint256 g = _start();
        launcher.claim(_ids(0, 1));
        _record("claim full x1 (W%S==0)", g, HCU_SAFE_LINE);

        g = _start();
        launcher.claim(_ids(1, 6));
        // Enforces the <= 15M HCU safety bound for max 6 full-fill claims per tx
        _record("claim full x6 (W%S==0)", g, HCU_SAFE_LINE);
    }

    function test_hcu_nonDivisibleScaledClaimAndRewrapRecovery() public {
        // Part A: Non-divisible W (3.17% tax on wrap) -> prepareClaim + scaled claim
        FirstcallConfig memory c = _defaultConfig();
        c.supplyLots = 50_003;
        c.tokensPerLot = 7;
        _createLauncher(c);
        for (uint256 i; i < 4; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, i == 0 ? 10 : 5);
        }
        _clearAndSettle();
        _unwrapAll();
        portal.setNextTokenTransferTaxBps(317);
        launcher.execute(keccak256("hcu-scaled-salt"));

        uint256 g = _start();
        launcher.prepareClaim(1);
        _record("prepareClaim (W%S!=0)", g, HCU_SAFE_LINE);

        g = _start();
        launcher.claim(_ids(1, 1));
        _record("claim scaled x1 (W%S!=0)", g, HCU_SAFE_LINE);

        // Part B: Timeout abort + rewrap + refund
        FirstcallConfig memory c2 = _defaultConfig();
        _createLauncher(c2);
        for (uint256 i; i < 3; i++) {
            _fundBuyer(_user(i), 5 ether);
            _buy(_user(i), 20_000, 4);
        }
        _clearAndSettle();
        _unwrapAll();
        (, uint64 closeAt,,,,) = launcher.info(1);
        vm.warp(uint256(closeAt) + c2.deadline + 1);

        g = _start();
        launcher.abort(1);
        _record("abort + rewrap (UNWRAPPED)", g, HCU_SAFE_LINE);

        g = _start();
        launcher.claimRefund(0);
        _record("claimRefund x1", g, HCU_SAFE_LINE);
    }
}
