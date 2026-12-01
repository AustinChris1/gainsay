// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console2 } from "forge-std/Script.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { GainsayGuardian, IComptrollerPauseGuardian } from "../src/guard/GainsayGuardian.sol";

interface IComptrollerAdmin {
    function _setPauseGuardian(address newPauseGuardian) external returns (uint256);
}

/// @notice Binds a new guardian to a new reactive contract on an existing chain deployment (markets and pools kept).
/// env: PRIVATE_KEY, REACTIVE_ADDR, [GUARDIAN_FUNDING]
contract DeployGuardian is Script {
    uint8 internal constant LRT = 1;
    uint8 internal constant YUSD = 2;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address reactive = vm.envAddress("REACTIVE_ADDR");
        uint256 funding = vm.envOr("GUARDIAN_FUNDING", uint256(0.005 ether));
        string memory path = string.concat("deployments/", vm.toString(block.chainid), ".json");
        string memory j = vm.readFile(path);

        address comptroller = vm.parseJsonAddress(j, ".comptroller");
        address proxy = vm.parseJsonAddress(j, ".callbackProxy");
        address[] memory borrowable = new address[](2);
        borrowable[0] = vm.parseJsonAddress(j, ".cUSDC");
        borrowable[1] = vm.parseJsonAddress(j, ".cLRT");

        vm.startBroadcast(pk);
        GainsayGuardian g = new GainsayGuardian{ value: funding }(
            IPayable(payable(proxy)), reactive, IComptrollerPauseGuardian(comptroller)
        );
        IComptrollerAdmin(comptroller)._setPauseGuardian(address(g));
        g.mapMarket(LRT, vm.parseJsonAddress(j, ".cLRT"));
        g.mapMarket(YUSD, vm.parseJsonAddress(j, ".cYUSD"));
        g.setBorrowMarkets(borrowable);
        vm.stopBroadcast();

        vm.writeJson(vm.toString(address(g)), path, ".guardian");
        vm.writeJson(vm.toString(reactive), path, ".reactive");
        console2.log("GainsayGuardian", address(g));
    }
}
