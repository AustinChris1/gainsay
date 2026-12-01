// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Fixture } from "./utils/Fixture.sol";
import { PriceMath } from "../src/shared/PriceMath.sol";
import { TickMath } from "@uniswap/v4-core/src/libraries/TickMath.sol";

contract PriceMathTest is Fixture {
    function setUp() public override { }

    /// @dev Known point: sqrtPriceX96 = 2^96 means 1 raw unit of token1 per raw unit of token0.
    function test_unitPrice_decimalAdjusted() public pure {
        uint160 one = uint160(1 << 96);
        assertEq(PriceMath.assetPriceWad(one, true, 18, 18), 1e18);
        // token0 has 6 decimals: 1 whole token0 = 1e6 raw -> 1e6 raw token1 = 1e-12 whole token1
        assertEq(PriceMath.assetPriceWad(one, true, 6, 18), 1e6);
        // asset is token1 (18 dec): 1 whole = 1e18 raw -> 1e18 raw token0 = 1e12 whole token0 (6 dec)
        assertEq(PriceMath.assetPriceWad(one, false, 6, 18), 1e30);
        // USDC(6)/asset(18) pool with asset = token1 at 3,000 USDC: raw = 1e18 / (3000e6)
        uint160 s = _sqrtPriceX96(3_000e18, false, 6, 18);
        assertApproxEqRel(PriceMath.assetPriceWad(s, false, 6, 18), 3_000e18, 1e10);
    }

    function testFuzz_roundTrip_assetToken0(uint256 priceWad) public pure {
        priceWad = bound(priceWad, 1e12, 1e30); // 0.000001 .. 1e12 quote per asset
        uint160 s = _sqrtPriceX96(priceWad, true, 18, 6);
        vm.assume(s > TickMath.MIN_SQRT_PRICE && s < TickMath.MAX_SQRT_PRICE);
        assertApproxEqRel(PriceMath.assetPriceWad(s, true, 18, 6), priceWad, 1e10);
    }

    function testFuzz_roundTrip_assetToken1(uint256 priceWad) public pure {
        priceWad = bound(priceWad, 1e12, 1e30);
        uint160 s = _sqrtPriceX96(priceWad, false, 6, 18);
        vm.assume(s > TickMath.MIN_SQRT_PRICE && s < TickMath.MAX_SQRT_PRICE);
        assertApproxEqRel(PriceMath.assetPriceWad(s, false, 6, 18), priceWad, 1e10);
    }

    function test_zeroPrice_returnsZero() public pure {
        assertEq(PriceMath.assetPriceWad(0, true, 18, 6), 0);
    }
}
