// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console2 } from "forge-std/Script.sol";
import { FixedPointMathLib } from "solmate/src/utils/FixedPointMathLib.sol";

import { Comptroller } from "@compound/Comptroller.sol";
import { CToken } from "@compound/CToken.sol";
import { CErc20Immutable } from "@compound/CErc20Immutable.sol";
import { WhitePaperInterestRateModel } from "@compound/WhitePaperInterestRateModel.sol";
import { ComptrollerInterface } from "@compound/ComptrollerInterface.sol";
import { InterestRateModel } from "@compound/InterestRateModel.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";

import { IPoolManager } from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import { IHooks } from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import { PoolKey } from "@uniswap/v4-core/src/types/PoolKey.sol";
import { PoolId, PoolIdLibrary } from "@uniswap/v4-core/src/types/PoolId.sol";
import { Currency } from "@uniswap/v4-core/src/types/Currency.sol";
import { TickMath } from "@uniswap/v4-core/src/libraries/TickMath.sol";
import { PoolModifyLiquidityTest } from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import { PoolSwapTest } from "@uniswap/v4-core/src/test/PoolSwapTest.sol";

import { PriceFeed } from "../src/origin/PriceFeed.sol";
import { TestToken } from "../src/origin/TestToken.sol";
import { FeedPriceOracle } from "../src/lending/FeedPriceOracle.sol";
import { SecondOpinionGuardian, IComptrollerPauseGuardian } from "../src/guard/SecondOpinionGuardian.sol";
import { PriceMath } from "../src/shared/PriceMath.sol";

/// @notice Deploys one lending chain: test tokens, Chainlink-style feeds, a Compound v2 market whose pause
///         guardian is SecondOpinionGuardian, and LRT/USDC + YUSD/USDC pools on the chain's canonical v4 PoolManager.
///
/// env: PRIVATE_KEY, REACTIVE_ADDR, CALLBACK_PROXY, POOL_MANAGER, [GUARDIAN_FUNDING]
contract DeployChain is Script {
    using PoolIdLibrary for PoolKey;

    uint8 internal constant LRT = 1;
    uint8 internal constant YUSD = 2;
    uint24 internal constant FEE = 3000;
    int24 internal constant SPACING = 60;
    uint256 internal constant POOL_DEPTH_USD = 500_000; // per side

    address internal me;
    IPoolManager internal pm;

    TestToken internal usdc;
    TestToken internal lrt;
    TestToken internal yusd;
    PriceFeed internal fUSDC;
    PriceFeed internal fLRT;
    PriceFeed internal fYUSD;
    FeedPriceOracle internal oracle;
    Comptroller internal comptroller;
    InterestRateModel internal irm;
    CErc20Immutable internal cUSDC;
    CErc20Immutable internal cLRT;
    CErc20Immutable internal cYUSD;
    SecondOpinionGuardian internal guardian;
    PoolModifyLiquidityTest internal lpRouter;
    PoolSwapTest internal swapRouter;
    PoolKey internal lrtKey;
    PoolKey internal yusdKey;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        me = vm.addr(pk);
        pm = IPoolManager(vm.envAddress("POOL_MANAGER"));
        address reactive = vm.envAddress("REACTIVE_ADDR");
        address proxy = vm.envAddress("CALLBACK_PROXY");
        uint256 funding = vm.envOr("GUARDIAN_FUNDING", uint256(0.02 ether));

        vm.startBroadcast(pk);
        _tokensAndFeeds();
        _market();
        _guardian(proxy, reactive, funding);
        _pools();
        vm.stopBroadcast();

        _write(reactive, proxy);
    }

    function _tokensAndFeeds() internal {
        usdc = new TestToken("USD Coin (Second Opinion test)", "USDC", 6);
        lrt = new TestToken("Liquid Restaked ETH (Second Opinion test)", "LRT", 18);
        yusd = new TestToken("Yield Dollar (Second Opinion test)", "YUSD", 18);
        usdc.mint(me, 100_000_000e6);
        lrt.mint(me, 100_000e18);
        yusd.mint(me, 100_000_000e18);

        fUSDC = new PriceFeed(8, "USDC / USD", 1e8);
        fLRT = new PriceFeed(8, "LRT / USD", 3_000e8);
        fYUSD = new PriceFeed(8, "YUSD / USD", 1.13e8);
    }

    function _market() internal {
        oracle = new FeedPriceOracle();
        comptroller = new Comptroller();
        irm = InterestRateModel(address(new WhitePaperInterestRateModel(0.02e18, 0.1e18)));

        cUSDC = _cToken(address(usdc), 2e14, "soUSDC");
        cLRT = _cToken(address(lrt), 2e26, "soLRT");
        cYUSD = _cToken(address(yusd), 2e26, "soYUSD");

        oracle.setFeed(address(cUSDC), address(fUSDC));
        oracle.setFeed(address(cLRT), address(fLRT));
        oracle.setFeed(address(cYUSD), address(fYUSD));

        comptroller._setPriceOracle(oracle);
        comptroller._supportMarket(CToken(address(cUSDC)));
        comptroller._supportMarket(CToken(address(cLRT)));
        comptroller._supportMarket(CToken(address(cYUSD)));
        comptroller._setCollateralFactor(CToken(address(cUSDC)), 0.8e18);
        comptroller._setCollateralFactor(CToken(address(cLRT)), 0.75e18);
        comptroller._setCollateralFactor(CToken(address(cYUSD)), 0.75e18);
        comptroller._setCloseFactor(0.5e18);
        comptroller._setLiquidationIncentive(1.08e18);

        // Lenders' liquidity.
        usdc.approve(address(cUSDC), type(uint256).max);
        lrt.approve(address(cLRT), type(uint256).max);
        yusd.approve(address(cYUSD), type(uint256).max);
        require(cUSDC.mint(2_000_000e6) == 0, "supply USDC");
        require(cLRT.mint(500e18) == 0, "supply LRT");
    }

    function _cToken(address underlying_, uint256 rate_, string memory sym_) internal returns (CErc20Immutable) {
        return new CErc20Immutable(
            underlying_, ComptrollerInterface(address(comptroller)), irm, rate_, sym_, sym_, 8, payable(me)
        );
    }

    function _guardian(address proxy_, address reactive_, uint256 funding_) internal {
        guardian = new SecondOpinionGuardian{ value: funding_ }(
            IPayable(payable(proxy_)), reactive_, IComptrollerPauseGuardian(address(comptroller))
        );
        comptroller._setPauseGuardian(address(guardian));
        guardian.mapMarket(LRT, address(cLRT));
        guardian.mapMarket(YUSD, address(cYUSD));
        address[] memory borrowable = new address[](2);
        borrowable[0] = address(cUSDC);
        borrowable[1] = address(cLRT);
        guardian.setBorrowMarkets(borrowable);
    }

    function _pools() internal {
        lpRouter = new PoolModifyLiquidityTest(pm);
        swapRouter = new PoolSwapTest(pm);
        usdc.approve(address(lpRouter), type(uint256).max);
        lrt.approve(address(lpRouter), type(uint256).max);
        yusd.approve(address(lpRouter), type(uint256).max);
        usdc.approve(address(swapRouter), type(uint256).max);
        lrt.approve(address(swapRouter), type(uint256).max);
        yusd.approve(address(swapRouter), type(uint256).max);

        lrtKey = _pool(address(lrt), 18, 3_000e18);
        yusdKey = _pool(address(yusd), 18, 1.13e18);
    }

    /// @dev Creates ASSET/USDC at `priceWad_` and adds full-range liquidity worth ~POOL_DEPTH_USD per side.
    function _pool(address asset_, uint8 assetDecimals_, uint256 priceWad_) internal returns (PoolKey memory key) {
        bool assetIsToken0 = asset_ < address(usdc);
        (address c0, address c1) = assetIsToken0 ? (asset_, address(usdc)) : (address(usdc), asset_);
        (uint8 d0, uint8 d1) = assetIsToken0 ? (assetDecimals_, uint8(6)) : (uint8(6), assetDecimals_);

        key = PoolKey({
            currency0: Currency.wrap(c0),
            currency1: Currency.wrap(c1),
            fee: FEE,
            tickSpacing: SPACING,
            hooks: IHooks(address(0))
        });
        pm.initialize(key, PriceMath.toSqrtPriceX96(priceWad_, assetIsToken0, d0, d1));

        // L = sqrt(x * y) in raw units for the target depth.
        uint256 quoteRaw = POOL_DEPTH_USD * 1e6;
        uint256 assetRaw = POOL_DEPTH_USD * 1e18 * 10 ** assetDecimals_ / priceWad_;
        uint256 liquidity = FixedPointMathLib.sqrt(quoteRaw * assetRaw);

        lpRouter.modifyLiquidity(
            key,
            IPoolManager.ModifyLiquidityParams({
                tickLower: TickMath.minUsableTick(SPACING),
                tickUpper: TickMath.maxUsableTick(SPACING),
                liquidityDelta: int256(liquidity),
                salt: bytes32(0)
            }),
            ""
        );
    }

    function _write(address reactive_, address proxy_) internal {
        string memory o = "chain";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeAddress(o, "deployer", me);
        vm.serializeAddress(o, "reactive", reactive_);
        vm.serializeAddress(o, "callbackProxy", proxy_);
        vm.serializeAddress(o, "poolManager", address(pm));
        vm.serializeAddress(o, "usdc", address(usdc));
        vm.serializeAddress(o, "lrt", address(lrt));
        vm.serializeAddress(o, "yusd", address(yusd));
        vm.serializeAddress(o, "feedUSDC", address(fUSDC));
        vm.serializeAddress(o, "feedLRT", address(fLRT));
        vm.serializeAddress(o, "feedYUSD", address(fYUSD));
        vm.serializeAddress(o, "priceOracle", address(oracle));
        vm.serializeAddress(o, "comptroller", address(comptroller));
        vm.serializeAddress(o, "cUSDC", address(cUSDC));
        vm.serializeAddress(o, "cLRT", address(cLRT));
        vm.serializeAddress(o, "cYUSD", address(cYUSD));
        vm.serializeAddress(o, "guardian", address(guardian));
        vm.serializeAddress(o, "lpRouter", address(lpRouter));
        vm.serializeAddress(o, "swapRouter", address(swapRouter));
        vm.serializeString(o, "lrtPool", _poolJson("lrtPool", lrtKey, address(lrt)));
        string memory out = vm.serializeString(o, "yusdPool", _poolJson("yusdPool", yusdKey, address(yusd)));

        string memory path = string.concat("deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(out, path);
        console2.log("wrote", path);
    }

    function _poolJson(string memory id_, PoolKey memory k_, address asset_) internal returns (string memory) {
        bool assetIsToken0 = Currency.unwrap(k_.currency0) == asset_;
        vm.serializeBytes32(id_, "id", PoolId.unwrap(k_.toId()));
        vm.serializeAddress(id_, "currency0", Currency.unwrap(k_.currency0));
        vm.serializeAddress(id_, "currency1", Currency.unwrap(k_.currency1));
        vm.serializeUint(id_, "fee", k_.fee);
        vm.serializeInt(id_, "tickSpacing", k_.tickSpacing);
        vm.serializeUint(id_, "decimals0", assetIsToken0 ? 18 : 6);
        vm.serializeUint(id_, "decimals1", assetIsToken0 ? 6 : 18);
        return vm.serializeBool(id_, "assetIsToken0", assetIsToken0);
    }
}
