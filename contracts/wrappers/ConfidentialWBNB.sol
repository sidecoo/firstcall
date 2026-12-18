// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {
    ERC7984ERC20Wrapper
} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

interface IWBNB is IERC20 {
    function deposit() external payable;
    function withdraw(uint256 wad) external;
}

/// @notice Confidential WBNB wrapper (ERC-7984, 6 decimals, 1 raw = 10^12 wei).
contract ConfidentialWBNB is ZamaMultiChainConfig, ERC7984ERC20Wrapper {
    error ZeroWrapAmount();
    error DustRefundFailed();

    constructor(IERC20 wbnb_) ERC7984("Confidential WBNB", "cWBNB", "") ERC7984ERC20Wrapper(wbnb_) {}

    /// @notice Deposit native BNB into WBNB and mint cWBNB to `to`. Sub-rate dust (< 10^12 wei) is refunded.
    function wrapNative(address to) external payable returns (euint64 minted) {
        uint256 r = rate();
        uint256 dust = msg.value % r;
        uint256 usable = msg.value - dust;
        if (usable == 0) revert ZeroWrapAmount();

        IWBNB(underlying()).deposit{value: usable}();
        minted = _mint(to, FHE.asEuint64(SafeCast.toUint64(usable / r)));
        FHE.allowTransient(minted, msg.sender);

        if (dust > 0) {
            (bool ok,) = msg.sender.call{value: dust}("");
            if (!ok) revert DustRefundFailed();
        }
    }
}
