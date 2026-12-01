// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console2 } from "forge-std/Script.sol";
import { SecondOpinionReactive } from "../src/reactive/SecondOpinionReactive.sol";

/// @notice Step 3 (Lasna): subscribe the reactive contract to both chains' feeds and pools, and register both
///         guardians, from deployments/84532.json and deployments/1301.json.
/// env: PRIVATE_KEY
contract ConfigureReactive is Script {
    uint8 internal constant LRT = 1;
    uint8 internal constant YUSD = 2;

    SecondOpinionReactive internal rc;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        rc = SecondOpinionReactive(payable(vm.parseJsonAddress(vm.readFile("deployments/lasna.json"), ".reactive")));

        vm.startBroadcast(pk);
        rc.listAsset(LRT, "LRT");
        rc.listAsset(YUSD, "YUSD");
        _chain(vm.readFile("deployments/84532.json"));
        _chain(vm.readFile("deployments/1301.json"));
        vm.stopBroadcast();

        console2.log("guardians", rc.guardianCount());
    }

    function _chain(string memory j_) internal {
        uint256 chainId = vm.parseJsonUint(j_, ".chainId");
        address pm = vm.parseJsonAddress(j_, ".poolManager");

        rc.listFeed(LRT, chainId, vm.parseJsonAddress(j_, ".feedLRT"), 8);
        rc.listFeed(YUSD, chainId, vm.parseJsonAddress(j_, ".feedYUSD"), 8);
        _venue(j_, ".lrtPool", LRT, chainId, pm);
        _venue(j_, ".yusdPool", YUSD, chainId, pm);
        rc.listGuardian(chainId, vm.parseJsonAddress(j_, ".guardian"));
    }

    function _venue(string memory j_, string memory k_, uint8 assetId_, uint256 chainId_, address pm_) internal {
        rc.listVenue(
            assetId_,
            chainId_,
            pm_,
            vm.parseJsonBytes32(j_, string.concat(k_, ".id")),
            vm.parseJsonBool(j_, string.concat(k_, ".assetIsToken0")),
            uint8(vm.parseJsonUint(j_, string.concat(k_, ".decimals0"))),
            uint8(vm.parseJsonUint(j_, string.concat(k_, ".decimals1")))
        );
    }
}
