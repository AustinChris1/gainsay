// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { PriceOracle } from "@compound/PriceOracle.sol";
import { CToken } from "@compound/CToken.sol";
import { CErc20 } from "@compound/CErc20.sol";
import { EIP20Interface } from "@compound/EIP20Interface.sol";

interface IAggregatorLike {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

/// @title FeedPriceOracle
/// @notice Compound v2 `PriceOracle` that reads one Chainlink-style feed per market, the same shape as the
///         Chainlink adapters Compound v2 forks (Moonwell included) put in front of their comptrollers.
/// @dev Compound expects USD prices scaled by 1e(36 - underlyingDecimals).
contract FeedPriceOracle is PriceOracle {
    error NotAdmin();

    address public immutable admin;
    mapping(address cToken => IAggregatorLike feed) public feeds;

    event FeedSet(address indexed cToken, address indexed feed);

    constructor() {
        admin = msg.sender;
    }

    function setFeed(address cToken_, address feed_) external {
        if (msg.sender != admin) revert NotAdmin();
        feeds[cToken_] = IAggregatorLike(feed_);
        emit FeedSet(cToken_, feed_);
    }

    function getUnderlyingPrice(CToken cToken_) external view override returns (uint256) {
        IAggregatorLike feed = feeds[address(cToken_)];
        if (address(feed) == address(0)) return 0;

        (, int256 answer,,,) = feed.latestRoundData();
        if (answer <= 0) return 0;

        uint256 underlyingDecimals = EIP20Interface(CErc20(address(cToken_)).underlying()).decimals();
        uint256 feedDecimals = feed.decimals();
        // price * 10^(36 - underlyingDecimals - feedDecimals)
        uint256 exp = 36 - underlyingDecimals - feedDecimals;
        return uint256(answer) * 10 ** exp;
    }
}
