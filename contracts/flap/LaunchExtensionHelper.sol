// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

library LaunchExtensionHelper {
    struct Extension {
        bytes32 extensionId;
        bytes extensionData;
    }

    bytes32 internal constant CREATOR_EXTENSION_ID = keccak256("flap.extension.creator.v1");
    bytes32 internal constant EXTENSION_ARRAY_ID = keccak256("flap.extensions.v1");

    function creatorExtensionId() internal pure returns (bytes32) {
        return CREATOR_EXTENSION_ID;
    }

    function extensionArrayId() internal pure returns (bytes32) {
        return EXTENSION_ARRAY_ID;
    }

    function encodeCreator(address creator) internal pure returns (bytes32 extensionID, bytes memory extensionData) {
        return (CREATOR_EXTENSION_ID, abi.encode(creator));
    }

    function decodeCreator(bytes32 extensionID, bytes memory extensionData)
        internal
        pure
        returns (bool found, address creator)
    {
        if (extensionID != EXTENSION_ARRAY_ID) {
            if (extensionID != CREATOR_EXTENSION_ID) return (false, address(0));
            return (true, abi.decode(extensionData, (address)));
        }
        Extension[] memory exts = abi.decode(extensionData, (Extension[]));
        uint256 len = exts.length;
        for (uint256 i; i < len; ++i) {
            if (exts[i].extensionId == CREATOR_EXTENSION_ID) {
                return (true, abi.decode(exts[i].extensionData, (address)));
            }
        }
    }
}
