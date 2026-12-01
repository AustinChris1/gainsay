// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FullMath } from "@uniswap/v4-core/src/libraries/FullMath.sol";
import { FixedPointMathLib } from "solmate/src/utils/FixedPointMathLib.sol";

/// @title PriceMath
/// @notice Converts a Uniswap v4 `sqrtPriceX96` into the asset's price in quote units, as an 18-decimal number.
library PriceMath {
    uint256 internal constant WAD = 1e18;
    uint256 internal constant Q128 = 1 << 128;

    /// @param sqrtPriceX96_ sqrt(token1 raw / token0 raw) * 2^96, straight from the pool's Swap/Initialize event.
    /// @param assetIsToken0_ True when the monitored asset is currency0 and the quote is currency1.
    /// @param decimals0_ Decimals of currency0.
    /// @param decimals1_ Decimals of currency1.
    /// @return priceWad Units of quote per 1 unit of asset, scaled by 1e18. Zero if it can't be represented.
    function assetPriceWad(uint160 sqrtPriceX96_, bool assetIsToken0_, uint8 decimals0_, uint8 decimals1_)
        internal
        pure
        returns (uint256 priceWad)
    {
        if (sqrtPriceX96_ == 0) return 0;
        // raw token1-per-token0 price as a Q128 number; sqrtP < 2^160 so sqrtP^2 / 2^64 < 2^256.
        uint256 priceX128 = FullMath.mulDiv(sqrtPriceX96_, sqrtPriceX96_, 1 << 64);
        if (priceX128 == 0) return 0;

        if (assetIsToken0_) {
            // human price of token0 in token1 = raw * 10^(d0 - d1)
            return FullMath.mulDiv(priceX128, WAD * 10 ** decimals0_, Q128 * 10 ** decimals1_);
        } else {
            // human price of token1 in token0 = (1 / raw) * 10^(d1 - d0)
            return FullMath.mulDiv(Q128, WAD * 10 ** decimals1_, priceX128 * 10 ** decimals0_);
        }
    }

    /// @notice Inverse of `assetPriceWad`: the sqrtPriceX96 at which the asset trades at `priceWad_` quote.
    function toSqrtPriceX96(uint256 priceWad_, bool assetIsToken0_, uint8 decimals0_, uint8 decimals1_)
        internal
        pure
        returns (uint160)
    {
        // raw token1-per-token0 price as a Q192 number
        uint256 rawQ192 = assetIsToken0_
            ? FullMath.mulDiv(priceWad_ * 10 ** decimals1_, 1 << 192, WAD * 10 ** decimals0_)
            : FullMath.mulDiv(WAD * 10 ** decimals1_, 1 << 192, priceWad_ * 10 ** decimals0_);
        return uint160(FixedPointMathLib.sqrt(rawQ192));
    }
}
