// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {LaunchVaultAddresses} from "../contracts/flap/LaunchVaultAddresses.sol";
import {ConfidentialWBNB} from "../contracts/wrappers/ConfidentialWBNB.sol";
import {FirstcallTokenWrapper} from "../contracts/wrappers/FirstcallTokenWrapper.sol";
import {FirstcallWrapperDeployer} from "../contracts/wrappers/FirstcallWrapperDeployer.sol";
import {FirstcallLauncher} from "../contracts/FirstcallLauncher.sol";
import {FirstcallLauncherFactory} from "../contracts/FirstcallLauncherFactory.sol";

/// @notice Deploys the Firstcall v2 dual-quote stack (Native BNB + ERC-20 USD) on BSC Testnet (chain 97) or Mainnet (chain 56).
/// @dev Reuses existing cWBNB and FirstcallWrapperDeployer if env vars are supplied, saving testnet gas.
contract DeployFirstcall is Script {
    address internal constant BSC_TESTNET_FLAP_USD = 0x190C989D5665a0e404B444b53CAE9AbCfb600157;

    struct Deployed {
        address cWbnb;
        address cUsd;
        address wrapperDeployer;
        address bnbImplementation;
        address bnbFactory;
        address usdImplementation;
        address usdFactory;
    }

    function run() external returns (Deployed memory d) {
        require(block.chainid == 97 || block.chainid == 56, "DeployFirstcall: unsupported chain");
        address hub = LaunchVaultAddresses.hub();
        address guardian = LaunchVaultAddresses.guardian();
        address wbnb = LaunchVaultAddresses.wbnb();

        address existingCWbnb = vm.envOr("CWBNB_ADDRESS", address(0));
        address existingDeployer = vm.envOr("WRAPPER_DEPLOYER_ADDRESS", address(0));
        address existingCUsd = vm.envOr("CUSD_ADDRESS", address(0));
        address usdUnderlying =
            vm.envOr("USD_QUOTE_ADDRESS", block.chainid == 97 ? BSC_TESTNET_FLAP_USD : address(0));

        vm.startBroadcast();
        d.cWbnb = existingCWbnb == address(0) ? address(new ConfidentialWBNB(IERC20(wbnb))) : existingCWbnb;
        d.wrapperDeployer =
            existingDeployer == address(0) ? address(new FirstcallWrapperDeployer()) : existingDeployer;

        d.bnbImplementation = address(new FirstcallLauncher(address(0)));
        d.bnbFactory = address(
            new FirstcallLauncherFactory(hub, guardian, wbnb, d.cWbnb, d.wrapperDeployer, d.bnbImplementation)
        );

        if (usdUnderlying != address(0)) {
            d.cUsd = existingCUsd == address(0)
                ? address(new FirstcallTokenWrapper(IERC20(usdUnderlying), "Confidential Testnet USD", "cUSD"))
                : existingCUsd;
            d.usdImplementation = address(new FirstcallLauncher(usdUnderlying));
            d.usdFactory = address(
                new FirstcallLauncherFactory(hub, guardian, wbnb, d.cUsd, d.wrapperDeployer, d.usdImplementation)
            );
        }
        vm.stopBroadcast();

        console2.log("Chain ID:", block.chainid);
        console2.log("Portal (hub):", hub);
        console2.log("Guardian:", guardian);
        console2.log("WBNB:", wbnb);
        console2.log("ConfidentialWBNB:", d.cWbnb);
        console2.log("FirstcallWrapperDeployer:", d.wrapperDeployer);
        console2.log("BNB FirstcallLauncher impl:", d.bnbImplementation);
        console2.log("BNB FirstcallLauncherFactory:", d.bnbFactory);
        console2.log("BNB Factory spec:", FirstcallLauncherFactory(d.bnbFactory).factorySpecVersion());
        console2.log("BNB quoteCreationFee (wei):", FirstcallLauncherFactory(d.bnbFactory).quoteCreationFee());
        if (d.usdFactory != address(0)) {
            console2.log("USD underlying:", usdUnderlying);
            console2.log("ConfidentialUSD (cUSD):", d.cUsd);
            console2.log("USD FirstcallLauncher impl:", d.usdImplementation);
            console2.log("USD FirstcallLauncherFactory:", d.usdFactory);
            console2.log("USD Factory spec:", FirstcallLauncherFactory(d.usdFactory).factorySpecVersion());
        }
    }
}
