// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

struct LauncherDescription {
    string name;
    string symbol;
    address quoteToken;
    uint256 targetRaise;
    uint256 poolTokenRatio;
    string titleZh;
    string titleEn;
    string summaryZh;
    string summaryEn;
}

library LauncherHelper {
    bytes16 private constant HEX = "0123456789abcdef";

    function escapeJson(string memory input) internal pure returns (string memory) {
        bytes memory src = bytes(input);
        uint256 extra;
        for (uint256 i; i < src.length; i++) {
            bytes1 c = src[i];
            if (c == '"' || c == "\\" || c == 0x08 || c == 0x0c || c == "\n" || c == "\r" || c == "\t") {
                extra += 1;
            } else if (uint8(c) < 0x20) {
                extra += 5;
            }
        }
        if (extra == 0) return input;
        bytes memory out = new bytes(src.length + extra);
        uint256 p;
        for (uint256 i; i < src.length; i++) {
            bytes1 c = src[i];
            if (c == '"' || c == "\\") {
                out[p++] = "\\";
                out[p++] = c;
            } else if (c == 0x08) {
                out[p++] = "\\";
                out[p++] = "b";
            } else if (c == 0x0c) {
                out[p++] = "\\";
                out[p++] = "f";
            } else if (c == "\n") {
                out[p++] = "\\";
                out[p++] = "n";
            } else if (c == "\r") {
                out[p++] = "\\";
                out[p++] = "r";
            } else if (c == "\t") {
                out[p++] = "\\";
                out[p++] = "t";
            } else if (uint8(c) < 0x20) {
                uint8 v = uint8(c);
                out[p++] = "\\";
                out[p++] = "u";
                out[p++] = "0";
                out[p++] = "0";
                out[p++] = HEX[v >> 4];
                out[p++] = HEX[v & 0x0f];
            } else {
                out[p++] = c;
            }
        }
        return string(out);
    }

    function toJson(LauncherDescription memory d) internal pure returns (string memory) {
        string memory head = string.concat(
            '{"v":1,"name":"',
            escapeJson(d.name),
            '","symbol":"',
            escapeJson(d.symbol),
            '","quoteToken":"',
            Strings.toHexString(d.quoteToken),
            '","targetRaise":"',
            Strings.toString(d.targetRaise),
            '","poolTokenRatio":"',
            Strings.toString(d.poolTokenRatio)
        );
        return string.concat(
            head,
            '","titleZh":"',
            d.titleZh,
            '","titleEn":"',
            d.titleEn,
            '","summaryZh":"',
            d.summaryZh,
            '","summaryEn":"',
            d.summaryEn,
            '"}'
        );
    }
}
