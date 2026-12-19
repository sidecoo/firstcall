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
import {FirstcallConfig, FirstcallFlapLib} from "./FirstcallFlapLib.sol";

interface IConfidentialWrapper {
    function rate() external view returns (uint256);
    function underlying() external view returns (address);
    function unwrap(address from, address to, euint64 amount) external returns (bytes32);
}

/// @title FirstcallLauncher
/// @notice FHE encrypted 32-tier fixed-supply subscription Launcher for Flap Pool Launch.
/// @dev Immutable clone per launch. Supports native BNB (`quoteUnderlying == address(0)`) or any
///      Portal-enabled 18-decimal ERC-20 quote asset via dedicated per-quote implementations/factories.
///      Total supply U = 2S (50% pool, 50% encrypted subscribers); initial V2 pool price == clearing price p*.
contract FirstcallLauncher is FixedSupplyBook, LauncherBase, IStrategy {
    using SafeERC20 for IERC20;

    uint256 public constant QUOTE_RATE = 1e12;

    /// @notice address(0) for native BNB (wrapped as cWBNB), or a Portal-enabled 18-decimal ERC-20 quote token.
    address public immutable quoteUnderlying;

    bool private _locked;
    bool private _executing;
    bool private _receivedDistribution;

    address public hub;
    address public guardianAddr;
    address public wbnb;
    address public wrapperDeployer;
    address public creator;
    uint256 public saltFeeReserve;
    bytes32 public lockedSalt;

    FirstcallConfig internal _cfg;
    address public launchedToken;
    address public launchedPool;
    uint256 public receivedTokenWei;

    error AlreadyInitialized();
    error DirectEthNotAllowed();
    error NotExecuting();
    error InvalidDistribution();
    error InvalidSalt();
    error Unauthorized();
    error SaltAlreadyLocked();
    error LaunchMismatch();

    event SaltLockedEarly(bytes32 indexed salt);
    event Launched(
        address indexed token,
        address indexed pool,
        address indexed wrapper,
        uint256 poolQuoteWei,
        uint256 receivedTokenWei,
        uint64 wrappedBaseRaw
    );

    constructor(address quoteUnderlying_) {
        quoteUnderlying = quoteUnderlying_;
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
        address expectedUnderlying = quoteUnderlying == address(0) ? wbnb_ : quoteUnderlying;
        if (IConfidentialWrapper(quote_).underlying() != expectedUnderlying) revert InvalidConfig();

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

    /// @notice Allows the creator to pre-lock a vanity 0x7777 salt before execution (mitigates F-04 mempool front-running).
    /// @dev Spends `saltFeeReserve` immediately (zeroed before external call to prevent double-refund in `_releaseBond`).
    ///      Per Flap Portal rules, once locked on Portal the salt lock fee is non-refundable even if the launch aborts.
    function lockSaltEarly(bytes32 salt) external payable nonReentrant {
        if (msg.sender != creator) revert Unauthorized();
        if (salt == bytes32(0)) revert InvalidSalt();
        if (lockedSalt != bytes32(0)) revert SaltAlreadyLocked();
        State st = batches[1].state;
        if (st == State.NONE || st == State.SETTLED || st == State.ABORTING || st == State.REFUNDING) {
            revert WrongState();
        }

        uint256 lockFee = _consumeSaltFeeReserve();
        lockedSalt = salt;
        IPortal(hub).lockSalt{value: lockFee}(salt, 0);
        emit SaltLockedEarly(salt);
    }

    function _consumeSaltFeeReserve() private returns (uint256 lockFee) {
        lockFee = IPortal(hub).SALT_LOCK_FEE();
        uint256 reserve = saltFeeReserve;
        saltFeeReserve = 0;
        if (lockFee <= reserve) {
            if (msg.value != 0) revert InvalidFee();
            if (reserve > lockFee) _reward(sponsor, reserve - lockFee);
        } else {
            if (msg.value != lockFee - reserve) revert InvalidFee();
        }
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
        return FirstcallFlapLib.descriptionJson(_cfg, quoteUnderlying);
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
        return FirstcallFlapLib.canLaunch(hub, _cfg, quoteUnderlying, lots, price);
    }

    function _requestUnwrap(uint64 amount) internal override returns (bytes32) {
        euint64 x = FHE.asEuint64(amount);
        FHE.allowTransient(x, address(quote));
        return IConfidentialWrapper(address(quote)).unwrap(address(this), address(this), x);
    }

    function _finalizeUnwrap(bytes32 request, uint64 amount, bytes calldata proof) internal override {
        FirstcallFlapLib.finalizeQuoteUnwrap(address(quote), quoteUnderlying, wbnb, request, amount, proof);
    }

    function _rewrap(uint64 amount) internal override {
        FirstcallFlapLib.rewrapQuote(address(quote), quoteUnderlying, wbnb, amount);
    }

    function _execute(uint64 lots, uint64 amount, bytes32 salt) internal override {
        if (lots != _cfg.supplyLots) revert LaunchMismatch();

        bytes32 effectiveSalt = lockedSalt;
        bool alreadyLocked = effectiveSalt != bytes32(0);
        uint256 lockFee;

        if (alreadyLocked) {
            if (salt != bytes32(0) && salt != effectiveSalt) revert InvalidSalt();
            if (msg.value != 0) revert InvalidFee();
        } else {
            if (salt == bytes32(0)) revert InvalidSalt();
            effectiveSalt = salt;
            lockFee = _consumeSaltFeeReserve();
        }

        // Atomic step 1+2: (optional lockSalt) + launchTaxTokenV2 (Portal calls back initializeDistribution)
        uint256 poolQuoteWei = uint256(amount) * QUOTE_RATE;
        _executing = true;
        _receivedDistribution = false;
        (address t, address po) = FirstcallFlapLib.launchOnPortal(
            hub, _cfg, quoteUnderlying, creator, effectiveSalt, alreadyLocked, lockFee, poolQuoteWei
        );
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
