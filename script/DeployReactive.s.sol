// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console2 } from "forge-std/Script.sol";
import { SecondOpinionReactive } from "../src/reactive/SecondOpinionReactive.sol";

/// @notice Step 1 (Lasna): deploy the reactive contract first, so guardians can be bound to its address.
/// env: PRIVATE_KEY, [REACTIVE_FUNDING]
contract DeployReactive is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        uint256 funding = vm.envOr("REACTIVE_FUNDING", uint256(2 ether)); // lREACT

        vm.startBroadcast(pk);
        SecondOpinionReactive rc = new SecondOpinionReactive{ value: funding }();
        vm.stopBroadcast();

        string memory o = "lasna";
        vm.serializeUint(o, "chainId", block.chainid);
        string memory out = vm.serializeAddress(o, "reactive", address(rc));
        vm.writeJson(out, "deployments/lasna.json");
        console2.log("SecondOpinionReactive", address(rc));
    }
}
