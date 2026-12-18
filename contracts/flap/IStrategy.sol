// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

interface IStrategy {
    event FlapDistributionInitialized(address token, uint256 amount);

    function initializeDistribution(address token, uint256 amount, bytes calldata configData, bytes32 salt) external;
}
