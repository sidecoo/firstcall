// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {LauncherDataSchema} from "./IVaultSchemas.sol";

struct LauncherRecord {
    address launcherFactory;
}

interface ILauncherFactory {
    function newLauncher(address creator, bytes calldata data) external payable returns (address launcher);
    function factorySpecVersion() external pure returns (string memory);
    function launcherDataSchema() external pure returns (LauncherDataSchema memory);
    function upgradeVaultImplementation(address newImplementation) external;
}

interface ILauncherDescription {
    function description() external view returns (string memory);
}
