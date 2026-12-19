// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IPortal, IPortalTypes} from "./flap/IPortal.sol";
import {Distribution, DistributionTarget} from "./flap/Distribution.sol";
import {LauncherDescription, LauncherHelper} from "./flap/LauncherHelper.sol";
import {LaunchExtensionHelper} from "./flap/LaunchExtensionHelper.sol";
import {IWBNB} from "./wrappers/ConfidentialWBNB.sol";
import {IFirstcallWrapperDeployer} from "./wrappers/FirstcallWrapperDeployer.sol";

interface ITokenWrapExact {
    function wrapExactReceived(address to, uint256 amount) external returns (uint64 wrappedRaw, bytes32 minted);
}

interface IQuoteConfWrapper {
    function unwrapRequester(bytes32 requestId) external view returns (address);
    function finalizeUnwrap(bytes32 requestId, uint64 cleartext, bytes calldata proof) external;
    function wrap(address to, uint256 amount) external returns (bytes32);
}

/// @notice Launch configuration decoded from Flap Pool Launch `Portal.newLauncher(factory, data)`.
struct FirstcallConfig {
    string name;
    string symbol;
    string meta;
    uint64 supplyLots;
    uint64 tokensPerLot;
    uint64 basePriceRaw;
    uint16 stepBps;
    uint64 window;
    uint64 deadline;
    uint16 buyTaxRate;
    uint16 sellTaxRate;
    uint16 marketingBps;
}

/// @notice Linked Flap formatting, floor-check, unwrap/rewrap, and Portal launch library for FirstcallLauncher.
library FirstcallFlapLib {
    using SafeERC20 for IERC20;

    uint256 internal constant QUOTE_RATE = 1e12;
    uint32 internal constant TAX_DURATION = 30 days;
    uint32 internal constant ANTI_FARMER_DURATION = 1 days;

    error InsufficientUnwrapBalance();

    function descriptionJson(FirstcallConfig storage cfg, address quoteUnderlying)
        external
        view
        returns (string memory)
    {
        LauncherDescription memory d;
        d.name = cfg.name;
        d.symbol = cfg.symbol;
        d.quoteToken = quoteUnderlying;
        d.targetRaise = uint256(cfg.supplyLots) * uint256(cfg.basePriceRaw) * QUOTE_RATE;
        d.poolTokenRatio = 5e17;
        d.titleZh = unicode"Firstcall 加密認購";
        d.titleEn = "Firstcall Encrypted Subscription";
        d.summaryZh = unicode"32 檔 FHE 加密價格發現，五成入池且初始池價等於統一清算價";
        d.summaryEn = "32-tier FHE encrypted price discovery; 50% pooled at exact clearing price";
        return LauncherHelper.toJson(d);
    }

    function canLaunch(
        address hub,
        FirstcallConfig storage cfg,
        address quoteUnderlying,
        uint64 lots,
        uint64 price
    ) external view returns (bool) {
        (bool enabled, uint256 priceUsd) = IPortal(hub).launchQuoteConfig(0, quoteUnderlying);
        if (!enabled || priceUsd == 0) return false;

        uint256 pToken = uint256(cfg.supplyLots) * uint256(cfg.tokensPerLot) * 1e18;
        IPortalTypes.GraduationFloorParams memory fp = IPortalTypes.GraduationFloorParams({
            quoteToken: quoteUnderlying,
            quotePriceUsd: priceUsd,
            poolQuote: uint256(lots) * uint256(price) * QUOTE_RATE,
            poolToken: pToken,
            totalSupply: pToken * 2,
            vaultFactory: address(0)
        });
        IPortalTypes.GraduationFloorResult memory fr = IPortal(hub).graduationFloorV2ForLauncher(fp, address(this));
        return fr.meetsCreateFloor;
    }

    function finalizeQuoteUnwrap(
        address quote,
        address quoteUnderlying,
        address wbnb,
        bytes32 request,
        uint64 amount,
        bytes calldata proof
    ) external {
        IQuoteConfWrapper cQuote = IQuoteConfWrapper(quote);
        if (cQuote.unwrapRequester(request) != address(0)) {
            cQuote.finalizeUnwrap(request, amount, proof);
        }
        uint256 expectedWei = uint256(amount) * QUOTE_RATE;
        address asset = quoteUnderlying == address(0) ? wbnb : quoteUnderlying;
        if (IERC20(asset).balanceOf(address(this)) < expectedWei) revert InsufficientUnwrapBalance();
        if (quoteUnderlying == address(0)) {
            IWBNB(wbnb).withdraw(expectedWei);
        }
    }

    function rewrapQuote(address quote, address quoteUnderlying, address wbnb, uint64 amount) external {
        uint256 expectedWei = uint256(amount) * QUOTE_RATE;
        address asset = quoteUnderlying == address(0) ? wbnb : quoteUnderlying;
        if (quoteUnderlying == address(0)) {
            IWBNB(wbnb).deposit{value: expectedWei}();
        }
        IERC20(asset).forceApprove(quote, expectedWei);
        IQuoteConfWrapper(quote).wrap(address(this), expectedWei);
    }

    function launchOnPortal(
        address hub,
        FirstcallConfig storage cfg,
        address quoteUnderlying,
        address creator,
        bytes32 salt,
        bool saltAlreadyLocked,
        uint256 lockFee,
        uint256 poolQuoteWei
    ) external returns (address token, address pool) {
        if (!saltAlreadyLocked) {
            IPortal(hub).lockSalt{value: lockFee}(salt, 0);
        }

        uint256 pToken = uint256(cfg.supplyLots) * uint256(cfg.tokensPerLot) * 1e18;
        IPortalTypes.CreateTaxTokenParams memory p =
            _buildLaunchParams(cfg, quoteUnderlying, creator, salt, poolQuoteWei, pToken);
        Distribution memory dist = Distribution({
            target: DistributionTarget.EXPLICIT,
            strategy: address(this),
            amount: uint128(pToken),
            configData: ""
        });
        IPortalTypes.CreatorBuyParams memory cb;

        if (quoteUnderlying == address(0)) {
            return IPortal(hub).launchTaxTokenV2{value: poolQuoteWei}(p, dist, cb);
        }

        IERC20(quoteUnderlying).forceApprove(hub, poolQuoteWei);
        (token, pool) = IPortal(hub).launchTaxTokenV2{value: 0}(p, dist, cb);
        IERC20(quoteUnderlying).forceApprove(hub, 0);
    }

    function deployAndWrap(address wrapperDeployer, FirstcallConfig storage cfg, address token, uint256 receivedWei)
        external
        returns (address wrapper, uint64 wrappedRaw)
    {
        wrapper = IFirstcallWrapperDeployer(wrapperDeployer).deployWrapper(
            token, string.concat("Confidential ", cfg.name), string.concat("c", cfg.symbol)
        );
        IERC20(token).forceApprove(wrapper, receivedWei);
        (wrappedRaw,) = ITokenWrapExact(wrapper).wrapExactReceived(address(this), receivedWei);
    }

    function _buildLaunchParams(
        FirstcallConfig storage cfg,
        address quoteUnderlying,
        address creator,
        bytes32 salt,
        uint256 poolQuoteWei,
        uint256 pToken
    ) private view returns (IPortalTypes.CreateTaxTokenParams memory p) {
        p.name = cfg.name;
        p.symbol = cfg.symbol;
        p.meta = cfg.meta;
        p.totalSupply = pToken * 2;
        p.salt = salt;
        p.quoteToken = quoteUnderlying;
        p.dexId = 0;
        p.poolQuote = poolQuoteWei;
        p.poolToken = pToken;
        p.buyTaxRate = cfg.buyTaxRate;
        p.sellTaxRate = cfg.sellTaxRate;
        p.taxDuration = TAX_DURATION;
        p.antiFarmerDuration = ANTI_FARMER_DURATION;
        p.feeConfigs = _buildFeeConfigs(cfg.marketingBps, creator);
        p.antiSniperMode = 0;
        p.exemptWindow = 0;
        p.exemptAddrs = new address[](0);
        p.creatorBuyQuote = 0;
        (p.extensionID, p.extensionData) = LaunchExtensionHelper.encodeCreator(creator);
        p.commissionReceiver = address(0);
    }

    function _buildFeeConfigs(uint16 mBps, address creator) private pure returns (IPortalTypes.FeeConfig[] memory f) {
        if (mBps == 0) {
            f = new IPortalTypes.FeeConfig[](1);
            f[0] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: 10000, configData: ""});
        } else if (mBps == 10000) {
            f = new IPortalTypes.FeeConfig[](1);
            f[0] = IPortalTypes.FeeConfig({
                feeType: IPortalTypes.FeeSlotType.MARKETING,
                bps: 10000,
                configData: abi.encode(IPortalTypes.FeeConfigMarket({marketingAddress: creator}))
            });
        } else {
            f = new IPortalTypes.FeeConfig[](2);
            f[0] = IPortalTypes.FeeConfig({
                feeType: IPortalTypes.FeeSlotType.MARKETING,
                bps: mBps,
                configData: abi.encode(IPortalTypes.FeeConfigMarket({marketingAddress: creator}))
            });
            f[1] = IPortalTypes.FeeConfig({
                feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: uint16(10000 - mBps), configData: ""
            });
        }
    }
}
