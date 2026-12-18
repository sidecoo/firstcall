// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FirstcallLauncher} from "../../contracts/FirstcallLauncher.sol";

contract ReentrantAttacker {
    FirstcallLauncher public target;
    bool public attempted;
    bool public reenterSucceeded;

    constructor(FirstcallLauncher target_) {
        target = target_;
    }

    function advanceClear(uint64 id) external {
        target.clearStep(id);
    }

    function attackWithdraw() external {
        target.withdraw(payable(address(this)));
    }

    receive() external payable {
        if (!attempted) {
            attempted = true;
            (bool ok,) = address(target).call(abi.encodeCall(target.withdraw, (payable(address(this)))));
            if (ok) reenterSucceeded = true;
        }
    }
}
