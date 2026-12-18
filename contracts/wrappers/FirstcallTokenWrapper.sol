// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {
    ERC7984ERC20Wrapper
} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

/// @notice Per-launch OZ ERC7984ERC20Wrapper for newly launched Flap tax tokens.
/// @dev Measures actual received underlying balance before minting so even fee-on-transfer tokens
///      never over-mint confidential supply beyond backing balance.
contract FirstcallTokenWrapper is ZamaMultiChainConfig, ERC7984ERC20Wrapper {
    using SafeERC20 for IERC20;

    error DirectCallbackWrapDisabled();

    constructor(IERC20 underlying_, string memory name_, string memory symbol_)
        ERC7984(name_, symbol_, "")
        ERC7984ERC20Wrapper(underlying_)
    {}

    /// @dev F-08 defense-in-depth: disable unmeasured ERC-1363 callback minting; all wraps must go through measured paths.
    function onTransferReceived(address, address, uint256, bytes calldata) public pure override returns (bytes4) {
        revert DirectCallbackWrapDisabled();
    }

    function wrap(address to, uint256 amount) public virtual override returns (euint64) {
        (, euint64 minted) = _wrapMeasured(to, amount);
        return minted;
    }

    /// @notice Wraps `amount` of underlying and returns both the exact plaintext raw units minted (W) and handle.
    function wrapExactReceived(address to, uint256 amount) external returns (uint64 wrappedRaw, euint64 minted) {
        return _wrapMeasured(to, amount);
    }

    function _wrapMeasured(address to, uint256 amount) internal returns (uint64 wrappedRaw, euint64 minted) {
        uint256 r = rate();
        uint256 pullAmount = amount - (amount % r);
        IERC20 asset = IERC20(underlying());
        uint256 beforeBal = asset.balanceOf(address(this));
        asset.safeTransferFrom(msg.sender, address(this), pullAmount);
        uint256 received = asset.balanceOf(address(this)) - beforeBal;

        wrappedRaw = SafeCast.toUint64(received / r);
        minted = _mint(to, FHE.asEuint64(wrappedRaw));
        FHE.allowTransient(minted, msg.sender);
    }
}
