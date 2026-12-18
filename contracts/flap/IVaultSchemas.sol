// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

struct FieldDescriptor {
    string name;
    string fieldType;
    string description;
    uint8 decimals;
}

struct LauncherDataSchema {
    string description;
    FieldDescriptor[] fields;
    bool isArray;
}
