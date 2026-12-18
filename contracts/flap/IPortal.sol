// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Distribution} from "./Distribution.sol";
import {LauncherRecord} from "./ILauncher.sol";

interface IPortalTypes {
    enum LaunchKind {
        DIRECT_V2_POOL_TAX
    }

    struct Extension {
        bytes32 extensionId;
        bytes extensionData;
    }

    enum FeeSlotType {
        NONE,
        DEFLATION,
        LP_BPS,
        MARKETING,
        VAULT,
        DIVIDEND
    }

    struct FeeConfig {
        FeeSlotType feeType;
        uint16 bps;
        bytes configData;
    }

    struct FeeConfigMarket {
        address marketingAddress;
    }

    struct CreateTaxTokenParams {
        string name;
        string symbol;
        string meta;
        uint256 totalSupply;
        bytes32 salt;
        address quoteToken;
        uint8 dexId;
        uint256 poolQuote;
        uint256 poolToken;
        uint16 buyTaxRate;
        uint16 sellTaxRate;
        uint32 taxDuration;
        uint32 antiFarmerDuration;
        FeeConfig[] feeConfigs;
        uint8 antiSniperMode;
        uint32 exemptWindow;
        address[] exemptAddrs;
        uint256 creatorBuyQuote;
        bytes32 extensionID;
        bytes extensionData;
        address commissionReceiver;
    }

    struct CreatorBuyParams {
        uint256 minOutputAmount;
        bytes permitData;
    }

    struct GraduationFloorParams {
        address quoteToken;
        uint256 quotePriceUsd;
        uint256 poolQuote;
        uint256 poolToken;
        uint256 totalSupply;
        address vaultFactory;
    }

    struct GraduationFloorResult {
        bool meetsFloor;
        uint256 floorUsdWad;
        uint256 quoteUsdWad;
        uint16 multiplierBps;
        bool meetsCreateFloor;
        uint256 createFloorUsdWad;
    }
}

interface IPortal {
    function SALT_LOCK_FEE() external view returns (uint256);

    function lockSalt(bytes32 salt, uint8 kind) external payable;

    function launchTaxTokenV2(
        IPortalTypes.CreateTaxTokenParams calldata p,
        Distribution calldata distribution,
        IPortalTypes.CreatorBuyParams calldata creatorBuy
    ) external payable returns (address token, address pool);

    function newLauncher(address launcherFactory, bytes calldata data) external payable returns (address launcher);

    function getLauncher(address launcher) external view returns (LauncherRecord memory record);

    function launchQuoteConfig(uint8 kind, address quote) external view returns (bool enabled, uint256 priceUsd);

    function graduationFloorV2ForLauncher(IPortalTypes.GraduationFloorParams calldata p, address launcher)
        external
        view
        returns (IPortalTypes.GraduationFloorResult memory);

    function getSaltLock(bytes32 salt) external view returns (address locker, uint8 kind, bool used);

    function getLaunchAllocation(address token)
        external
        view
        returns (uint256 totalSupply, uint256 poolToken, uint256 poolQuote);

    function launcherFactoryMultiplier(address factory) external view returns (bool enabled, uint16 multiplierBps);
}
