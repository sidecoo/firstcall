// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {FixedSupplyBook} from "./core/FixedSupplyBook.sol";
import {Batch, State} from "./core/Clearing.sol";
import {IPortal} from "./flap/IPortal.sol";
import {IStrategy} from "./flap/IStrategy.sol";
import {LauncherBase} from "./flap/LauncherBase.sol";
import {LauncherDescription} from "./flap/LauncherHelper.sol";
import {IWBNB} from "./wrappers/ConfidentialWBNB.sol";
import {FirstcallConfig, FirstcallFlapLib} from "./FirstcallFlapLib.sol";

interface IConfidentialWrapper {
    function rate() external view returns (uint256);
    function unwrap(address from, address to, euint64 amount) external returns (bytes32);
    function unwrapRequester(bytes32 requestId) external view returns (address);
    function finalizeUnwrap(bytes32 requestId, uint64 cleartext, bytes calldata proof) external;
    function wrap(address to, uint256 amount) external returns (euint64);
    function wrapExactReceived(address to, uint256 amount) external returns (uint64 wrappedRaw, euint64 minted);
}

/// @title FirstcallLauncher
/// @notice FHE encrypted 32-tier fixed-supply subscription Launcher for Flap Pool Launch.
/// @dev Immutable clone per launch. Total supply U = 2S (50% pool, 50% encrypted subscribers).
///      Initial V2 pool price equals the uniform encrypted clearing price p*.
contract FirstcallLauncher is FixedSupplyBook, LauncherBase, IStrategy {
    using SafeERC20 for IERC20;

    uint256 public constant QUOTE_RATE = 1e12;

    bool private _locked;
    bool private _executing;
    bool private _receivedDistribution;

    address public hub;
    address public guardianAddr;
    address public wbnb;
    address public wrapperDeployer;
    address public creator;
    uint256 public saltFeeReserve;

    FirstcallConfig internal _cfg;
    address public launchedToken;
    address public launchedPool;
    uint256 public receivedTokenWei;

    error AlreadyInitialized();
    error DirectEthNotAllowed();
    error NotExecuting();
    error InvalidDistribution();
    error InvalidSalt();
    error InsufficientUnwrapBalance();
    error LaunchMismatch();

    event Launched(
        address indexed token,
        address indexed pool,
        address indexed wrapper,
        uint256 poolQuoteWei,
        uint256 receivedTokenWei,
        uint64 wrappedBaseRaw
    );

    constructor() {
        _locked = true;
    }

    function initialize(
        address hub_,
        address guardian_,
        address wbnb_,
        address quote_,
        address wrapperDeployer_,
        address creator_,
        FirstcallConfig calldata c,
        uint64[] calldata grid
    ) external payable nonReentrant {
        if (_locked || current != 0) revert AlreadyInitialized();
        if (
            hub_ == address(0) || guardian_ == address(0) || wbnb_ == address(0) || wrapperDeployer_ == address(0)
                || creator_ == address(0)
        ) {
            revert InvalidConfig();
        }
        _locked = true;

        uint256 lockFee = IPortal(hub_).SALT_LOCK_FEE();
        if (msg.value != lockFee + BOND) revert InvalidFee();
        if (IConfidentialWrapper(quote_).rate() != QUOTE_RATE) revert InvalidConfig();

        hub = hub_;
        guardianAddr = guardian_;
        wbnb = wbnb_;
        wrapperDeployer = wrapperDeployer_;
        creator = creator_;
        _cfg = c;
        saltFeeReserve = lockFee;

        uint64[] memory gridMem = new uint64[](grid.length);
        for (uint256 i; i < grid.length; i++) {
            gridMem[i] = grid[i];
        }

        _fixed(
            Launch({quote: quote_, base: address(0), prices: gridMem, window: c.window, deadline: c.deadline}),
            c.supplyLots,
            creator_,
            BOND
        );
    }

    receive() external payable {
        if (msg.sender != wbnb) revert DirectEthNotAllowed();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // LauncherBase / Flap display & read-only widget getters
    // ─────────────────────────────────────────────────────────────────────────

    function _getHub() internal view override returns (address) {
        return hub;
    }

    function _getGuardian() internal view override returns (address) {
        return guardianAddr;
    }

    function description() external view override returns (string memory) {
        return FirstcallFlapLib.descriptionJson(_cfg);
    }

    function _description() internal pure override returns (LauncherDescription memory d) {
        return d;
    }

    function config() external view returns (FirstcallConfig memory) {
        return _cfg;
    }

    /// @notice Read-only getters for Flap `launcher-detail/v1` (up to 8 zero-arg getters).
    function batchState() external view returns (uint256) {
        return uint256(uint8(batches[1].state));
    }

    function orderCount() external view returns (uint256) {
        return uint256(batches[1].bids.count);
    }

    function closeAt() external view returns (uint256) {
        return uint256(batches[1].closeAt);
    }

    function clearingPriceWei() external view returns (uint256) {
        Batch storage s = batches[1];
        if (!s.result.ok || s.state == State.ABORTING || s.state == State.REFUNDING) return 0;
        return uint256(s.prices[s.result.k]) * QUOTE_RATE;
    }

    function raisedWei() external view returns (uint256) {
        Batch storage s = batches[1];
        if (!s.result.ok || s.state == State.ABORTING || s.state == State.REFUNDING) return 0;
        return uint256(s.result.volume) * uint256(s.prices[s.result.k]) * QUOTE_RATE;
    }

    function wrappedToken() external view returns (address) {
        return address(base);
    }

    function poolTokenWei() public view returns (uint256) {
        return uint256(_cfg.supplyLots) * uint256(_cfg.tokensPerLot) * 1e18;
    }

    function totalSupplyWei() public view returns (uint256) {
        return poolTokenWei() * 2;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // IStrategy callback (Portal -> Launcher during EXECUTING only)
    // ─────────────────────────────────────────────────────────────────────────

    function initializeDistribution(address token_, uint256 amount, bytes calldata, bytes32)
        external
        override
        onlyHub
    {
        if (!_executing || _receivedDistribution) revert NotExecuting();
        if (token_ == address(0) || amount == 0) revert InvalidDistribution();
        _receivedDistribution = true;

        uint256 beforeBal = IERC20(token_).balanceOf(address(this));
        IERC20(token_).safeTransferFrom(msg.sender, address(this), amount);
        uint256 got = IERC20(token_).balanceOf(address(this)) - beforeBal;
        if (got == 0) revert InvalidDistribution();

        launchedToken = token_;
        receivedTokenWei = got;
        emit FlapDistributionInitialized(token_, got);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // LaunchBook settlement hooks
    // ─────────────────────────────────────────────────────────────────────────

    function _canLaunch(uint64 lots, uint64 price) internal view override returns (bool) {
        return FirstcallFlapLib.canLaunch(hub, _cfg, lots, price);
    }

    function _requestUnwrap(uint64 amount) internal override returns (bytes32) {
        euint64 x = FHE.asEuint64(amount);
        FHE.allowTransient(x, address(quote));
        return IConfidentialWrapper(address(quote)).unwrap(address(this), address(this), x);
    }

    function _finalizeUnwrap(bytes32 request, uint64 amount, bytes calldata proof) internal override {
        IConfidentialWrapper cQuote = IConfidentialWrapper(address(quote));
        if (cQuote.unwrapRequester(request) != address(0)) {
            cQuote.finalizeUnwrap(request, amount, proof);
        }
        uint256 expectedWei = uint256(amount) * QUOTE_RATE;
        if (IERC20(wbnb).balanceOf(address(this)) < expectedWei) revert InsufficientUnwrapBalance();
        IWBNB(wbnb).withdraw(expectedWei);
    }

    function _rewrap(uint64 amount) internal override {
        uint256 expectedWei = uint256(amount) * QUOTE_RATE;
        IWBNB(wbnb).deposit{value: expectedWei}();
        IERC20(wbnb).forceApprove(address(quote), expectedWei);
        IConfidentialWrapper(address(quote)).wrap(address(this), expectedWei);
    }

    function _execute(uint64 lots, uint64 amount, bytes32 salt) internal override {
        if (salt == bytes32(0)) revert InvalidSalt();
        if (lots != _cfg.supplyLots) revert LaunchMismatch();

        uint256 lockFee = IPortal(hub).SALT_LOCK_FEE();
        uint256 reserve = saltFeeReserve;
        saltFeeReserve = 0;
        if (lockFee <= reserve) {
            if (msg.value != 0) revert InvalidFee();
            if (reserve > lockFee) _reward(sponsor, reserve - lockFee);
        } else {
            if (msg.value != lockFee - reserve) revert InvalidFee();
        }

        // Atomic step 1+2: lockSalt + launchTaxTokenV2 (Portal calls back initializeDistribution)
        uint256 poolQuoteWei = uint256(amount) * QUOTE_RATE;
        _executing = true;
        _receivedDistribution = false;
        (address t, address po) = FirstcallFlapLib.launchOnPortal(hub, _cfg, creator, salt, lockFee, poolQuoteWei);
        _executing = false;

        if (!_receivedDistribution || launchedToken != t || receivedTokenWei == 0) revert LaunchMismatch();
        launchedPool = po;

        // Atomic step 3: deploy per-token OZ ERC7984ERC20Wrapper and wrap exact received tokens -> W
        (address wrapper, uint64 wrappedRaw) =
            FirstcallFlapLib.deployAndWrap(wrapperDeployer, _cfg, t, receivedTokenWei);

        _setBase(wrapper, wrappedRaw);
        emit Launched(t, po, wrapper, poolQuoteWei, receivedTokenWei, wrappedRaw);
    }

    function _releaseBond() internal override {
        super._releaseBond();
        if (launchedToken == address(0) && saltFeeReserve > 0) {
            uint256 feeBack = saltFeeReserve;
            saltFeeReserve = 0;
            _reward(sponsor, feeBack);
        }
    }
}
