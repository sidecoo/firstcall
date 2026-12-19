// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {LauncherFactoryBase} from "./flap/LauncherFactoryBase.sol";
import {LauncherDataSchema, FieldDescriptor} from "./flap/IVaultSchemas.sol";
import {IPortal, IPortalTypes} from "./flap/IPortal.sol";
import {FirstcallLauncher} from "./FirstcallLauncher.sol";
import {FirstcallConfig} from "./FirstcallFlapLib.sol";

interface IConfQuoteCheck {
    function rate() external view returns (uint256);
    function underlying() external view returns (address);
}

/// @title FirstcallLauncherFactory
/// @notice Flap Pool Launch factory ("lf-v1") deploying immutable FirstcallLauncher clones.
/// @dev Each factory binds one immutable quote asset (`address(0)` for native BNB via cWBNB, or a
///      Portal-enabled 18-decimal ERC-20 via its confidential wrapper) inherited from `implementation`.
///      Launchers are intentionally non-upgradeable: an upgrade authority could grant itself FHE ACL
///      access and decrypt every historical encrypted subscription handle.
contract FirstcallLauncherFactory is LauncherFactoryBase {
    uint8 public constant LADDER_LEVELS = 32;
    uint64 public constant MAX_PRICE = (1 << 23) - 1;
    uint64 public constant MAX_SUPPLY_LOTS = (uint64(1) << 30) * 1024;
    uint64 public constant MIN_WINDOW = 60;
    uint64 public constant MAX_WINDOW = 45 days;
    uint64 public constant MIN_DEADLINE = 300;
    uint64 public constant MAX_DEADLINE = 7 days;
    uint16 public constant MIN_STEP_BPS = 100;
    uint16 public constant MAX_STEP_BPS = 2000;
    uint16 public constant MAX_TAX_BPS = 1000;
    uint256 public constant EXECUTION_BOND = 5e15;
    uint256 public constant QUOTE_RATE = 1e12;

    address public immutable hub;
    address public immutable guardian;
    address public immutable wbnb;
    address public immutable quote;
    address public immutable quoteUnderlying;
    address public immutable wrapperDeployer;
    address public immutable implementation;

    address[] public launchers;
    mapping(address => bool) public isLauncher;

    error ZeroAddress();
    error InvalidQuoteWrapper();
    error InvalidData();
    error EmptyField();
    error NameOrSymbolTooLong();
    error InvalidSupply();
    error InvalidPriceLadder();
    error InvalidWindow();
    error InvalidDeadline();
    error InvalidTax();
    error InvalidMarketingBps();
    error MinRaiseBelowPortalFloor();
    error ImmutableLauncher();

    event FirstcallLauncherCreated(
        address indexed launcher, address indexed creator, uint64 supplyLots, uint64 basePriceRaw, uint16 stepBps
    );

    constructor(
        address hub_,
        address guardian_,
        address wbnb_,
        address quote_,
        address wrapperDeployer_,
        address implementation_
    ) {
        if (
            hub_ == address(0) || guardian_ == address(0) || wbnb_ == address(0) || quote_ == address(0)
                || wrapperDeployer_ == address(0) || implementation_ == address(0)
        ) {
            revert ZeroAddress();
        }
        if (wrapperDeployer_.code.length == 0 || implementation_.code.length == 0 || quote_.code.length == 0) {
            revert ZeroAddress();
        }

        address underlyingQuote = FirstcallLauncher(payable(implementation_)).quoteUnderlying();
        address expectedWrapperUnderlying = underlyingQuote == address(0) ? wbnb_ : underlyingQuote;
        if (
            IConfQuoteCheck(quote_).rate() != QUOTE_RATE
                || IConfQuoteCheck(quote_).underlying() != expectedWrapperUnderlying
        ) {
            revert InvalidQuoteWrapper();
        }

        hub = hub_;
        guardian = guardian_;
        wbnb = wbnb_;
        quote = quote_;
        quoteUnderlying = underlyingQuote;
        wrapperDeployer = wrapperDeployer_;
        implementation = implementation_;
    }

    function _getHub() internal view override returns (address) {
        return hub;
    }

    function _getGuardian() internal view override returns (address) {
        return guardian;
    }

    /// @notice Reads live on-chain Portal.SALT_LOCK_FEE() plus the fixed execution bond.
    function quoteCreationFee() external view returns (uint256) {
        return IPortal(hub).SALT_LOCK_FEE() + EXECUTION_BOND;
    }

    /// @notice Always reverts: Launchers are immutable to protect historical FHE handles from post-hoc ACL decryption.
    function upgradeVaultImplementation(address) external pure override {
        revert ImmutableLauncher();
    }

    function launcherCount() external view returns (uint256) {
        return launchers.length;
    }

    /// @notice Builds a strictly increasing 32-tier price ladder from (basePriceRaw, stepBps).
    function buildLadder(uint64 basePriceRaw, uint16 stepBps) public pure returns (uint64[] memory grid) {
        if (basePriceRaw == 0 || stepBps < MIN_STEP_BPS || stepBps > MAX_STEP_BPS) revert InvalidPriceLadder();
        grid = new uint64[](LADDER_LEVELS);
        grid[0] = basePriceRaw;
        for (uint256 i = 1; i < LADDER_LEVELS; i++) {
            uint256 scaled = (uint256(grid[i - 1]) * (10000 + uint256(stepBps))) / 10000;
            uint256 next = scaled > uint256(grid[i - 1]) ? scaled : uint256(grid[i - 1]) + 1;
            if (next > MAX_PRICE) revert InvalidPriceLadder();
            grid[i] = uint64(next);
        }
    }

    function _newLauncher(address creator, bytes calldata data) internal override returns (address launcher) {
        FirstcallConfig memory c = abi.decode(data, (FirstcallConfig));
        if (keccak256(abi.encode(c)) != keccak256(data)) revert InvalidData();
        _validateConfig(c);

        uint64[] memory grid = buildLadder(c.basePriceRaw, c.stepBps);
        launcher = Clones.clone(implementation);
        _checkFloor(c, launcher);

        FirstcallLauncher(payable(launcher)).initialize{value: msg.value}(
            hub, guardian, wbnb, quote, wrapperDeployer, creator, c, grid
        );
        isLauncher[launcher] = true;
        launchers.push(launcher);
        emit FirstcallLauncherCreated(launcher, creator, c.supplyLots, c.basePriceRaw, c.stepBps);
    }

    function _validateConfig(FirstcallConfig memory c) private pure {
        if (bytes(c.name).length == 0 || bytes(c.symbol).length == 0) revert EmptyField();
        if (bytes(c.name).length > 64 || bytes(c.symbol).length > 16 || bytes(c.meta).length > 256) {
            revert NameOrSymbolTooLong();
        }
        if (c.supplyLots == 0 || c.supplyLots > MAX_SUPPLY_LOTS || c.tokensPerLot == 0) revert InvalidSupply();
        // F-03: ensure 50% reserved remainder pToken >= 2 ether (> Portal's 1 ether distribution threshold)
        // so initializeDistribution is always invoked and execution cannot deadlock on LaunchMismatch.
        uint256 halfWholeTokens = uint256(c.supplyLots) * uint256(c.tokensPerLot);
        if (halfWholeTokens < 2) revert InvalidSupply();
        // 50% reserved tokens wrapped at 10^12 rate => raw units = halfWholeTokens * 10^6 <= uint64.max
        uint256 maxWrappedRaw = halfWholeTokens * 1e6;
        if (maxWrappedRaw == 0 || maxWrappedRaw > type(uint64).max) revert InvalidSupply();
        if (c.window < MIN_WINDOW || c.window > MAX_WINDOW) revert InvalidWindow();
        if (c.deadline < MIN_DEADLINE || c.deadline > MAX_DEADLINE) revert InvalidDeadline();
        if (c.buyTaxRate > MAX_TAX_BPS || c.sellTaxRate > MAX_TAX_BPS) revert InvalidTax();
        if (c.marketingBps > 10000) revert InvalidMarketingBps();
    }

    function _checkFloor(FirstcallConfig memory c, address launcher) private view {
        (bool enabled, uint256 priceUsd) = IPortal(hub).launchQuoteConfig(0, quoteUnderlying);
        if (!enabled || priceUsd == 0) revert MinRaiseBelowPortalFloor();
        uint256 pToken = uint256(c.supplyLots) * uint256(c.tokensPerLot) * 1e18;
        uint256 minRaiseWei = uint256(c.supplyLots) * uint256(c.basePriceRaw) * QUOTE_RATE;
        IPortalTypes.GraduationFloorResult memory fr = IPortal(hub).graduationFloorV2ForLauncher(
            IPortalTypes.GraduationFloorParams({
                quoteToken: quoteUnderlying,
                quotePriceUsd: priceUsd,
                poolQuote: minRaiseWei,
                poolToken: pToken,
                totalSupply: pToken * 2,
                vaultFactory: address(0)
            }),
            launcher
        );
        if (!fr.meetsCreateFloor) revert MinRaiseBelowPortalFloor();
    }

    function launcherDataSchema() external pure override returns (LauncherDataSchema memory schema) {
        schema.description =
            "Firstcall FHE encrypted subscription launch: 32-tier uniform clearing price discovery in confidential quote units (cWBNB or confidential ERC-20). Exactly 50% of supply seeds the V2 pool at the clearing price and 50% is delivered confidentially as ERC-7984 tokens. Launchers are immutable.";
        FieldDescriptor[] memory f = new FieldDescriptor[](12);
        f[0] = FieldDescriptor("name", "string", "Token name (1-64 chars)", 0);
        f[1] = FieldDescriptor("symbol", "string", "Token symbol (1-16 chars)", 0);
        f[2] = FieldDescriptor("meta", "metadata", "Token metadata IPFS CID", 0);
        f[3] = FieldDescriptor("supplyLots", "uint64", "Subscriber lot count S (total supply U = 2S)", 0);
        f[4] = FieldDescriptor("tokensPerLot", "uint64", "Whole tokens per lot (18-dec scaled on-chain)", 0);
        f[5] = FieldDescriptor("basePriceRaw", "uint64", "Floor price p0 in confidential quote raw units (1 raw = 1e12 wei)", 0);
        f[6] = FieldDescriptor("stepBps", "select:uint16:100,200,300,500", "Price step per tier in bps", 0);
        f[7] = FieldDescriptor("window", "uint64", "Encrypted subscription window in seconds (60-3888000)", 0);
        f[8] = FieldDescriptor("deadline", "uint64", "Post-close settlement timeout in seconds (300-604800)", 0);
        f[9] = FieldDescriptor("buyTaxRate", "uint16", "Buy tax rate in bps (0-1000)", 0);
        f[10] = FieldDescriptor("sellTaxRate", "uint16", "Sell tax rate in bps (0-1000)", 0);
        f[11] = FieldDescriptor("marketingBps", "uint16", "Creator marketing tax share in bps (0-10000, rest burned)", 0);
        schema.fields = f;
    }
}
