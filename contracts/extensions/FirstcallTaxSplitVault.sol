// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {IPortal} from "../flap/IPortal.sol";
import {FirstcallConfig} from "../FirstcallFlapLib.sol";

interface IFirstcallLauncherCreatorHooks {
    function lockSaltEarly(bytes32 salt) external payable;
    function withdraw(address payable to) external;
}

/// @title FirstcallTaxSplitVault
/// @notice Standalone, immutable post-launch tax-revenue splitter that acts as `creator` on unmodified
///         `FirstcallLauncher` clones so Flap's `TaxProcessor` routes `MARKETING` fees directly into this vault
///         and contributors pull exact proportional shares (native BNB or ERC-20 quote tokens) with zero admin drain.
/// @dev Additive extension — requires ZERO changes to frozen deployed Firstcall v2 contracts.
contract FirstcallTaxSplitVault is ReentrancyGuardTransient {
    using SafeERC20 for IERC20;

    uint16 public constant TOTAL_BPS = 10_000;
    uint256 public constant MAX_RECIPIENTS = 64;

    address public immutable admin;
    address public launcher;

    address[] private _recipients;
    mapping(address => uint16) public shareBps;

    // Cumulative pull-based accounting per token (address(0) == native BNB)
    mapping(address => uint256) public totalReleased;
    mapping(address => mapping(address => uint256)) public released;

    error Unauthorized();
    error InvalidSplit();
    error DuplicateRecipient();
    error ZeroAddress();
    error LauncherAlreadyBound();
    error LauncherNotBound();
    error NothingToClaim();
    error NativeTransferFailed();

    event LauncherBound(address indexed launcher, address indexed portal, address indexed factory);
    event RevenueClaimed(address indexed token, address indexed account, uint256 amount);
    event LauncherCreditsForwarded(address indexed launcher, address indexed to, uint256 amount);

    constructor(address admin_, address[] memory recipients_, uint16[] memory bps_) {
        if (admin_ == address(0)) revert ZeroAddress();
        if (recipients_.length == 0 || recipients_.length > MAX_RECIPIENTS || recipients_.length != bps_.length) {
            revert InvalidSplit();
        }
        admin = admin_;

        uint256 sum;
        for (uint256 i; i < recipients_.length; i++) {
            address r = recipients_[i];
            uint16 b = bps_[i];
            if (r == address(0)) revert ZeroAddress();
            if (b == 0) revert InvalidSplit();
            if (shareBps[r] != 0) revert DuplicateRecipient();
            shareBps[r] = b;
            _recipients.push(r);
            sum += b;
        }
        if (sum != TOTAL_BPS) revert InvalidSplit();
    }

    receive() external payable {}

    modifier onlyAdmin() {
        if (msg.sender != admin) revert Unauthorized();
        _;
    }

    function recipientCount() external view returns (uint256) {
        return _recipients.length;
    }

    function recipientAt(uint256 index) external view returns (address) {
        return _recipients[index];
    }

    /// @notice Deploys an immutable FirstcallLauncher via Flap Portal with this Vault set as `creator`,
    ///         routing post-launch `MARKETING` tax payouts directly to this Vault's proportional split.
    function createLauncher(address portal, address factory, FirstcallConfig calldata cfg)
        external
        payable
        nonReentrant
        onlyAdmin
        returns (address deployed)
    {
        if (launcher != address(0)) revert LauncherAlreadyBound();
        if (portal == address(0) || factory == address(0)) revert ZeroAddress();
        deployed = IPortal(portal).newLauncher{value: msg.value}(factory, abi.encode(cfg));
        launcher = deployed;
        emit LauncherBound(deployed, portal, factory);
    }

    /// @notice Forwards creator-only `lockSaltEarly(salt)` to the bound FirstcallLauncher (mitigates F-04).
    function lockSaltEarly(bytes32 salt) external payable nonReentrant onlyAdmin {
        address l = launcher;
        if (l == address(0)) revert LauncherNotBound();
        IFirstcallLauncherCreatorHooks(l).lockSaltEarly{value: msg.value}(salt);
    }

    /// @notice Withdraws refunded launcher execution bond / keeper credits (never touches Vault tax balances)
    ///         directly to `to`.
    function withdrawLauncherCredits(address payable to) external nonReentrant onlyAdmin {
        address l = launcher;
        if (l == address(0)) revert LauncherNotBound();
        if (to == address(0)) revert ZeroAddress();
        uint256 beforeBal = to.balance;
        IFirstcallLauncherCreatorHooks(l).withdraw(to);
        emit LauncherCreditsForwarded(l, to, to.balance - beforeBal);
    }

    /// @notice Computes the currently claimable revenue for `account` in `token` (`address(0)` for native BNB).
    function claimable(address token, address account) public view returns (uint256) {
        uint16 bps = shareBps[account];
        if (bps == 0) return 0;
        uint256 bal = token == address(0) ? address(this).balance : IERC20(token).balanceOf(address(this));
        uint256 totalReceived = bal + totalReleased[token];
        uint256 entitled = (totalReceived * uint256(bps)) / TOTAL_BPS;
        uint256 already = released[token][account];
        return entitled > already ? entitled - already : 0;
    }

    /// @notice Permissionlessly pushes or lets any recipient pull their proportional tax share.
    function claim(address token, address account) external nonReentrant returns (uint256 amount) {
        if (account == address(0)) revert ZeroAddress();
        amount = claimable(token, account);
        if (amount == 0) revert NothingToClaim();

        released[token][account] += amount;
        totalReleased[token] += amount;
        emit RevenueClaimed(token, account, amount);

        if (token == address(0)) {
            (bool ok,) = payable(account).call{value: amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            IERC20(token).safeTransfer(account, amount);
        }
    }
}
