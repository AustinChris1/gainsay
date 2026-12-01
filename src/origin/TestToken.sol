// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ERC20 } from "solmate/src/tokens/ERC20.sol";

/// @title TestToken
/// @notice Plain ERC-20 for the testnet markets and pools. Only the deployer can mint.
contract TestToken is ERC20 {
    error NotMinter();

    address public immutable minter;

    constructor(string memory name_, string memory symbol_, uint8 decimals_) ERC20(name_, symbol_, decimals_) {
        minter = msg.sender;
    }

    function mint(address to_, uint256 amount_) external {
        if (msg.sender != minter) revert NotMinter();
        _mint(to_, amount_);
    }
}
