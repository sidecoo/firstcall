// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {Plaintexts} from "@fhevm/forge/LibPlaintexts.sol";
import {euint64} from "encrypted-types/EncryptedTypes.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {FirstcallLauncher} from "../contracts/FirstcallLauncher.sol";
import {FirstcallLauncherFactory} from "../contracts/FirstcallLauncherFactory.sol";
import {FirstcallConfig} from "../contracts/FirstcallFlapLib.sol";
import {ConfidentialWBNB} from "../contracts/wrappers/ConfidentialWBNB.sol";
import {FirstcallWrapperDeployer} from "../contracts/wrappers/FirstcallWrapperDeployer.sol";
import {State, Result} from "../contracts/core/Clearing.sol";
import {MockWBNB} from "./mocks/MockWBNB.sol";
import {MockPortal} from "./mocks/MockPortal.sol";

abstract contract FirstcallBase is TestFhevm {
    using LibEncryptedInput for EncryptedInput;

    uint256 internal constant FEE = 1e14;
    uint256 internal constant QUOTE_RATE = 1e12;
    address internal constant GUARDIAN = address(uint160(0x00004d58290854c5E9880F4b5B1993c6Ad8b0000));
    address internal constant CREATOR = address(uint160(0xC0DE0001));

    MockWBNB internal wbnb;
    ConfidentialWBNB internal cWbnb;
    MockPortal internal portal;
    FirstcallWrapperDeployer internal deployer;
    FirstcallLauncher internal impl;
    FirstcallLauncherFactory internal factory;
    FirstcallLauncher internal launcher;

    function setUp() public virtual override {
        super.setUp();
        disableHCULimits();
        wbnb = new MockWBNB();
        cWbnb = new ConfidentialWBNB(IERC20(address(wbnb)));
        portal = new MockPortal();
        deployer = new FirstcallWrapperDeployer();
        impl = new FirstcallLauncher(address(0));
        factory = new FirstcallLauncherFactory(
            address(portal), GUARDIAN, address(wbnb), address(cWbnb), address(deployer), address(impl)
        );
        vm.deal(CREATOR, 100 ether);
    }

    function _defaultConfig() internal pure returns (FirstcallConfig memory c) {
        c = FirstcallConfig({
            name: "Firstcall Demo",
            symbol: "FCALL",
            meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
            supplyLots: 50_000,
            tokensPerLot: 10_000,
            basePriceRaw: 50, // 50_000 * 50 * 1e12 = 2.5 BNB floor
            stepBps: 500, // 5% per tier across K=32 tiers
            window: 120,
            deadline: 600,
            buyTaxRate: 300,
            sellTaxRate: 500,
            marketingBps: 5000
        });
    }

    function _createLauncher(FirstcallConfig memory c) internal returns (FirstcallLauncher l) {
        uint256 fee = factory.quoteCreationFee();
        vm.prank(CREATOR);
        address addr = portal.newLauncher{value: fee}(address(factory), abi.encode(c));
        l = FirstcallLauncher(payable(addr));
        launcher = l;
    }

    function _user(uint256 i) internal pure returns (address) {
        return address(uint160(0xA11CE0000 + i));
    }

    function _fundBuyer(address u, uint256 bnbToWrap) internal {
        vm.deal(u, bnbToWrap + 1 ether);
        vm.startPrank(u);
        cWbnb.wrapNative{value: bnbToWrap}(u);
        cWbnb.setOperator(address(launcher), uint48(block.timestamp + 2 days));
        vm.stopPrank();
    }

    function _buy(address u, uint64 q, uint8 L) internal returns (uint256 id) {
        EncryptedInput memory e = encryptValues(tvUint64(q), tvUint8(L), address(launcher), u);
        (,,, bytes32 ladder,,) = launcher.info(1);
        vm.prank(u);
        id = launcher.submitBuy{value: FEE}(
            ladder, type(uint64).max, e.externalEuint64At(0), e.externalEuint8At(1), e.inputProof()
        );
    }

    function _clearAndSettle() internal {
        (, uint64 closeAt,,,,) = launcher.info(1);
        if (block.timestamp <= closeAt) vm.warp(closeAt + 1);
        for (uint256 i; i < 6; i++) {
            launcher.clearStep(1);
        }
        (State st,,,,,) = launcher.info(1);
        assertEq(uint8(st), uint8(State.DECRYPTING));
        (Plaintexts memory p, bytes memory proof) = decryptPublicWithSignatures(launcher.handles(1));
        launcher.settle(1, p.abiEncoded(), proof);
    }

    function _unwrapProof() internal returns (bytes memory proof) {
        bytes32[] memory hs = new bytes32[](1);
        hs[0] = launcher.requestId();
        (, proof) = decryptPublicWithSignatures(hs);
    }

    function _unwrapAll() internal {
        launcher.requestUnwrap();
        launcher.finalizeUnwrap(_unwrapProof());
    }

    function _bal(address confToken, address u) internal returns (uint64) {
        euint64 h = ERC7984(confToken).confidentialBalanceOf(u);
        if (euint64.unwrap(h) == bytes32(0)) return 0;
        return plaintextOf(h);
    }

    function _ids(uint256 start, uint256 count) internal pure returns (uint256[] memory out) {
        out = new uint256[](count);
        for (uint256 i; i < count; i++) {
            out[i] = start + i;
        }
    }
}
