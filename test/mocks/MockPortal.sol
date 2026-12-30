// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {IPortal, IPortalTypes} from "../../contracts/flap/IPortal.sol";
import {Distribution, DistributionTarget} from "../../contracts/flap/Distribution.sol";
import {IStrategy} from "../../contracts/flap/IStrategy.sol";
import {ILauncherFactory, ILauncherDescription, LauncherRecord} from "../../contracts/flap/ILauncher.sol";
import {LaunchExtensionHelper} from "../../contracts/flap/LaunchExtensionHelper.sol";

contract MockTaxToken is ERC20 {
    uint16 public transferTaxBps;
    address public taxExemptFrom;

    constructor(string memory n, string memory s, uint256 totalSupply_, address holder, uint16 taxBps_) ERC20(n, s) {
        transferTaxBps = taxBps_;
        taxExemptFrom = holder;
        _mint(holder, totalSupply_);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (transferTaxBps > 0 && from != address(0) && to != address(0) && from != taxExemptFrom) {
            uint256 fee = (value * transferTaxBps) / 10007;
            super._update(from, address(0xdead), fee);
            super._update(from, to, value - fee);
        } else {
            super._update(from, to, value);
        }
    }
}

contract MockV2Pool {
    address public token;
    uint256 public reserveToken;
    uint256 public reserveQuote;

    constructor(address token_, uint256 reserveToken_, uint256 reserveQuote_) payable {
        token = token_;
        reserveToken = reserveToken_;
        reserveQuote = reserveQuote_;
    }
}

/// @notice Local Flap Portal v1.3.0 simulator matching verified chain-97 rules.
contract MockPortal is IPortal {
    uint256 public override SALT_LOCK_FEE = 0.005 ether;
    bool public quoteEnabled = true;
    uint256 public quotePriceUsd = 600e18;
    mapping(address => bool) public customQuoteSet;
    mapping(address => bool) public customQuoteEnabled;
    mapping(address => uint256) public customQuotePriceUsd;
    uint16 public nextTokenTransferTaxBps;
    bool public reenterDistribution;

    struct Lock {
        address locker;
        uint8 kind;
        bool used;
    }

    mapping(bytes32 => Lock) public locks;
    mapping(bytes32 => bool) public invalidVanitySalt;
    mapping(address => LauncherRecord) public records;
    mapping(address => bool) public launched;
    mapping(address => uint256[3]) public allocations;
    mapping(address => address) public declaredCreator;

    error SaltLockFeeMismatch(uint256 required, uint256 sent);
    error SaltAlreadyLockedByAnotherUser(bytes32 salt, address locker);
    error FlapSaltLockedByAnotherUser(bytes32 salt, address locker);
    error IncorrectNativeValue(uint256 sent, uint256 required);
    error LaunchLiquidityTooLow(uint256 quoteUsdWad, uint256 createFloorUsdWad);
    error LauncherAlreadyLaunched(address launcher);
    error AntiSniperDisabled();
    error InvalidTaxBps(uint256 bps);
    error ExcessiveRemainder(address token, uint256 remainder);
    error InvalidVanitySalt(bytes32 salt);

    event FlapNewLauncherCreated(address launcher, address factory, address creator, string description);
    event FlapDirectLaunched(address token, address pool, address creator, uint256 poolQuote, uint256 poolToken);

    function setSaltLockFee(uint256 fee) external {
        SALT_LOCK_FEE = fee;
    }

    function setQuoteConfig(bool enabled, uint256 priceUsd) external {
        quoteEnabled = enabled;
        quotePriceUsd = priceUsd;
    }

    function setTokenQuoteConfig(address quoteToken, bool enabled, uint256 priceUsd) external {
        customQuoteSet[quoteToken] = true;
        customQuoteEnabled[quoteToken] = enabled;
        customQuotePriceUsd[quoteToken] = priceUsd;
    }

    function setNextTokenTransferTaxBps(uint16 bps) external {
        nextTokenTransferTaxBps = bps;
    }

    function setReenterDistribution(bool v) external {
        reenterDistribution = v;
    }

    function setInvalidVanitySalt(bytes32 salt, bool invalid) external {
        invalidVanitySalt[salt] = invalid;
    }

    function newLauncher(address launcherFactory, bytes calldata data) external payable override returns (address l) {
        l = ILauncherFactory(launcherFactory).newLauncher{value: msg.value}(msg.sender, data);
        records[l] = LauncherRecord({launcherFactory: launcherFactory});
        string memory desc = "";
        try ILauncherDescription(l).description() returns (string memory d) {
            if (bytes(d).length <= 4096) desc = d;
        } catch {}
        emit FlapNewLauncherCreated(l, launcherFactory, msg.sender, desc);
    }

    function getLauncher(address l) external view override returns (LauncherRecord memory) {
        return records[l];
    }

    function launchQuoteConfig(uint8, address quoteToken) external view override returns (bool enabled, uint256 priceUsd) {
        if (customQuoteSet[quoteToken]) {
            return (customQuoteEnabled[quoteToken], customQuotePriceUsd[quoteToken]);
        }
        return (quoteEnabled, quotePriceUsd);
    }

    function graduationFloorV2ForLauncher(IPortalTypes.GraduationFloorParams calldata p, address)
        external
        pure
        override
        returns (IPortalTypes.GraduationFloorResult memory fr)
    {
        uint256 createFloor = (750e18 * p.totalSupply) / p.poolToken;
        uint256 gradFloor = createFloor * 2;
        uint256 qUsd = (p.poolQuote * p.quotePriceUsd) / 1e18;
        fr = IPortalTypes.GraduationFloorResult({
            meetsFloor: qUsd >= gradFloor,
            floorUsdWad: gradFloor,
            quoteUsdWad: qUsd,
            multiplierBps: 10000,
            meetsCreateFloor: qUsd >= createFloor,
            createFloorUsdWad: createFloor
        });
    }

    function lockSalt(bytes32 salt, uint8 kind) external payable override {
        if (msg.value < SALT_LOCK_FEE) revert SaltLockFeeMismatch(SALT_LOCK_FEE, msg.value);
        Lock storage lk = locks[salt];
        if (lk.locker != address(0) && lk.locker != msg.sender) {
            revert SaltAlreadyLockedByAnotherUser(salt, lk.locker);
        }
        lk.locker = msg.sender;
        lk.kind = kind;
    }

    function getSaltLock(bytes32 salt) external view override returns (address locker, uint8 kind, bool used) {
        Lock storage lk = locks[salt];
        return (lk.locker, lk.kind, lk.used);
    }

    function launchTaxTokenV2(
        IPortalTypes.CreateTaxTokenParams calldata p,
        Distribution calldata distribution,
        IPortalTypes.CreatorBuyParams calldata
    ) external payable override returns (address token, address pool) {
        _validateLaunch(p);

        MockTaxToken t = new MockTaxToken(p.name, p.symbol, p.totalSupply, address(this), nextTokenTransferTaxBps);
        token = address(t);
        MockV2Pool po;
        if (p.quoteToken == address(0)) {
            po = new MockV2Pool{value: p.poolQuote}(token, p.poolToken, p.poolQuote);
        } else {
            po = new MockV2Pool(token, p.poolToken, p.poolQuote);
            require(IERC20(p.quoteToken).transferFrom(msg.sender, address(po), p.poolQuote), "quote pull failed");
        }
        pool = address(po);
        t.transfer(pool, p.poolToken);

        uint256 rem = p.totalSupply - p.poolToken;
        if (rem > 1 ether) {
            _distribute(t, rem, distribution, p.salt);
        }

        _recordLaunch(token, pool, p);
    }

    function _validateLaunch(IPortalTypes.CreateTaxTokenParams calldata p) private {
        if (launched[msg.sender]) revert LauncherAlreadyLaunched(msg.sender);
        if (p.antiSniperMode != 0) revert AntiSniperDisabled();
        if (p.buyTaxRate > 1000) revert InvalidTaxBps(p.buyTaxRate);
        if (p.sellTaxRate > 1000) revert InvalidTaxBps(p.sellTaxRate);
        if (p.quoteToken == address(0)) {
            if (msg.value != p.poolQuote + p.creatorBuyQuote) {
                revert IncorrectNativeValue(msg.value, p.poolQuote + p.creatorBuyQuote);
            }
        } else {
            if (msg.value != 0) revert IncorrectNativeValue(msg.value, 0);
        }
        Lock storage lk = locks[p.salt];
        if (lk.locker != msg.sender || lk.used) revert FlapSaltLockedByAnotherUser(p.salt, lk.locker);
        if (invalidVanitySalt[p.salt]) revert InvalidVanitySalt(p.salt);

        bool enabled = customQuoteSet[p.quoteToken] ? customQuoteEnabled[p.quoteToken] : quoteEnabled;
        uint256 priceUsd = customQuoteSet[p.quoteToken] ? customQuotePriceUsd[p.quoteToken] : quotePriceUsd;
        uint256 createFloor = (750e18 * p.totalSupply) / p.poolToken;
        uint256 qUsd = (p.poolQuote * priceUsd) / 1e18;
        if (!enabled || qUsd < createFloor) revert LaunchLiquidityTooLow(qUsd, createFloor);

        lk.used = true;
        launched[msg.sender] = true;
    }

    function _recordLaunch(address token, address pool, IPortalTypes.CreateTaxTokenParams calldata p) private {
        (bool found, address declared) = LaunchExtensionHelper.decodeCreator(p.extensionID, p.extensionData);
        address decl = found ? declared : msg.sender;
        declaredCreator[token] = decl;
        allocations[token] = [p.totalSupply, p.poolToken, p.poolQuote];
        emit FlapDirectLaunched(token, pool, decl, p.poolQuote, p.poolToken);
    }

    function _distribute(MockTaxToken t, uint256 rem, Distribution calldata distribution, bytes32 salt) private {
        if (distribution.target != DistributionTarget.EXPLICIT || distribution.amount != rem) {
            revert ExcessiveRemainder(address(t), rem);
        }
        t.approve(distribution.strategy, rem);
        IStrategy(distribution.strategy).initializeDistribution(address(t), rem, distribution.configData, salt);
        if (reenterDistribution) {
            IStrategy(distribution.strategy).initializeDistribution(address(t), rem, distribution.configData, salt);
        }
    }

    /// @notice Test helper to simulate a rogue hub calling initializeDistribution outside EXECUTING.
    function forceCallback(address strategy, address token, uint256 amount) external {
        IStrategy(strategy).initializeDistribution(token, amount, "", bytes32(0));
    }

    function getLaunchAllocation(address token)
        external
        view
        override
        returns (uint256 totalSupply, uint256 poolToken, uint256 poolQuote)
    {
        uint256[3] storage a = allocations[token];
        return (a[0], a[1], a[2]);
    }

    function launcherFactoryMultiplier(address) external pure override returns (bool enabled, uint16 multiplierBps) {
        return (false, 10000);
    }
}
