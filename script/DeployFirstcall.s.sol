// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {LaunchVaultAddresses} from "../contracts/flap/LaunchVaultAddresses.sol";
import {ConfidentialWBNB} from "../contracts/wrappers/ConfidentialWBNB.sol";
import {FirstcallWrapperDeployer} from "../contracts/wrappers/FirstcallWrapperDeployer.sol";
import {FirstcallLauncher} from "../contracts/FirstcallLauncher.sol";
import {FirstcallLauncherFactory} from "../contracts/FirstcallLauncherFactory.sol";

/// @notice Deploys the Firstcall stack on BSC Testnet (chain 97) or a chain-97 fork.
/// @dev Dry-run on fork without broadcast:
///      forge script script/DeployFirstcall.s.sol --fork-url $BSC_TESTNET_RPC_URL
contract DeployFirstcall is Script {
    struct Deployed {
        address cWbnb;
        address wrapperDeployer;
        address implementation;
        address factory;
    }

    function run() external returns (Deployed memory d) {
        require(block.chainid == 97 || block.chainid == 56, "DeployFirstcall: unsupported chain");
        address hub = LaunchVaultAddresses.hub();
        address guardian = LaunchVaultAddresses.guardian();
        address wbnb = LaunchVaultAddresses.wbnb();

        address existingCWbnb = vm.envOr("CWBNB_ADDRESS", address(0));

        vm.startBroadcast();
        if (existingCWbnb == address(0)) {
            d.cWbnb = address(new ConfidentialWBNB(IERC20(wbnb)));
        } else {
            d.cWbnb = existingCWbnb;
        }
        d.wrapperDeployer = address(new FirstcallWrapperDeployer());
        d.implementation = address(new FirstcallLauncher());
        d.factory = address(
            new FirstcallLauncherFactory(hub, guardian, wbnb, d.cWbnb, d.wrapperDeployer, d.implementation)
        );
        vm.stopBroadcast();

        console2.log("Chain ID:", block.chainid);
        console2.log("Portal (hub):", hub);
        console2.log("Guardian:", guardian);
        console2.log("WBNB:", wbnb);
        console2.log("ConfidentialWBNB:", d.cWbnb);
        console2.log("FirstcallWrapperDeployer:", d.wrapperDeployer);
        console2.log("FirstcallLauncher impl:", d.implementation);
        console2.log("FirstcallLauncherFactory:", d.factory);
        console2.log("Factory spec version:", FirstcallLauncherFactory(d.factory).factorySpecVersion());
        console2.log("Live quoteCreationFee (wei):", FirstcallLauncherFactory(d.factory).quoteCreationFee());
    }
}
