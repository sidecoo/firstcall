// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {FirstcallTokenWrapper} from "./FirstcallTokenWrapper.sol";

interface IFirstcallWrapperDeployer {
    function deployWrapper(address underlying, string calldata name, string calldata symbol)
        external
        returns (address wrapper);
}

/// @notice Dedicated deployer for per-launch OZ ERC7984ERC20Wrapper contracts to keep FirstcallLauncher well under EIP-170.
contract FirstcallWrapperDeployer is IFirstcallWrapperDeployer {
    function deployWrapper(address underlying, string calldata name, string calldata symbol)
        external
        override
        returns (address wrapper)
    {
        wrapper = address(new FirstcallTokenWrapper(IERC20(underlying), name, symbol));
    }
}
