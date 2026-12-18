// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IPortalTypes, IPortal} from "./IPortal.sol";
import {Distribution} from "./Distribution.sol";
import {LaunchVaultAddresses} from "./LaunchVaultAddresses.sol";
import {ILauncherDescription} from "./ILauncher.sol";
import {LauncherDescription, LauncherHelper} from "./LauncherHelper.sol";

abstract contract LauncherBase is ILauncherDescription {
    error NotHub(address caller);
    error NotGuardian(address caller);

    modifier onlyHub() {
        if (msg.sender != _getHub()) revert NotHub(msg.sender);
        _;
    }

    modifier onlyGuardian() {
        if (msg.sender != _getGuardian()) revert NotGuardian(msg.sender);
        _;
    }

    function description() external view virtual override returns (string memory) {
        return LauncherHelper.toJson(_description());
    }

    function _description() internal view virtual returns (LauncherDescription memory);

    function _getHub() internal view virtual returns (address);

    function _getGuardian() internal view virtual returns (address) {
        return LaunchVaultAddresses.guardian();
    }

    function _launchOnHub(
        IPortalTypes.CreateTaxTokenParams memory p,
        Distribution memory distribution,
        IPortalTypes.CreatorBuyParams memory creatorBuy,
        uint256 value
    ) internal returns (address token, address pool) {
        return IPortal(_getHub()).launchTaxTokenV2{value: value}(p, distribution, creatorBuy);
    }
}
