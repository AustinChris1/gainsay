// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { PriceMath } from "../../src/shared/PriceMath.sol";

import { Comptroller } from "@compound/Comptroller.sol";
import { CToken } from "@compound/CToken.sol";
import { CErc20Immutable } from "@compound/CErc20Immutable.sol";
import { WhitePaperInterestRateModel } from "@compound/WhitePaperInterestRateModel.sol";
import { ComptrollerInterface } from "@compound/ComptrollerInterface.sol";
import { InterestRateModel } from "@compound/InterestRateModel.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";

import { PriceFeed } from "../../src/origin/PriceFeed.sol";
import { TestToken } from "../../src/origin/TestToken.sol";
import { FeedPriceOracle } from "../../src/lending/FeedPriceOracle.sol";
import { GainsayGuardian, IComptrollerPauseGuardian } from "../../src/guard/GainsayGuardian.sol";
import { GainsayReactive } from "../../src/reactive/GainsayReactive.sol";
import { MockSystem } from "./MockSystem.sol";

/// @notice Two real Compound v2 markets ("Base" and "Unichain"), one reactive contract, one guardian per market.
abstract contract Fixture is Test {
    address internal constant SYSTEM_ADDR = 0x8888888888888888888888888888888888888888;
    uint256 internal constant BASE = 84532;
    uint256 internal constant UNI = 1301;
    address internal constant POOL_MANAGER_BASE = 0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408;
    address internal constant POOL_MANAGER_UNI = 0x00B036B58a818B1BC34d502D3fE730Db729e62AC;
    bytes32 internal constant POOL_LRT = keccak256("LRT/USDC");
    bytes32 internal constant POOL_YUSD = keccak256("YUSD/USDC");

    uint8 internal constant LRT = 1; // liquid restaking ETH (wrsETH / cbETH shape)
    uint8 internal constant YUSD = 2; // yield-bearing dollar (wstUSR / xUSD shape)
    uint128 internal constant MIN_LIQUIDITY = 1e17;
    uint128 internal constant DEEP = 1e18; // in-range liquidity of a normal pool in these tests

    address internal proxyBase = makeAddr("callbackProxyBase");
    address internal proxyUni = makeAddr("callbackProxyUni");
    address internal supplier = makeAddr("supplier");
    address internal attacker = makeAddr("attacker");
    address internal borrower = makeAddr("borrower");

    struct Market {
        Comptroller comptroller;
        FeedPriceOracle oracle;
        CErc20Immutable cUSDC;
        CErc20Immutable cLRT;
        CErc20Immutable cYUSD;
        PriceFeed fUSDC;
        PriceFeed fLRT;
        PriceFeed fYUSD;
        GainsayGuardian guardian;
    }

    MockSystem internal sys;
    GainsayReactive internal rc;
    TestToken internal usdc;
    TestToken internal lrt;
    TestToken internal yusd;
    InterestRateModel internal irm;
    Market internal mBase;
    Market internal mUni;

    function setUp() public virtual {
        vm.etch(SYSTEM_ADDR, address(new MockSystem()).code);
        sys = MockSystem(payable(SYSTEM_ADDR));

        rc = new GainsayReactive();

        usdc = new TestToken("USD Coin (test)", "USDC", 6);
        lrt = new TestToken("Liquid Restaked ETH (test)", "LRT", 18);
        yusd = new TestToken("Yield Dollar (test)", "YUSD", 18);
        irm = InterestRateModel(address(new WhitePaperInterestRateModel(0.02e18, 0.1e18)));

        mBase = _deployMarket(proxyBase);
        mUni = _deployMarket(proxyUni);

        rc.listAsset(LRT, "LRT");
        rc.listAsset(YUSD, "YUSD");
        rc.listFeed(LRT, BASE, address(mBase.fLRT), 8);
        rc.listFeed(YUSD, BASE, address(mBase.fYUSD), 8);
        // LRT/USDC and YUSD/USDC pools on both chains. LRT is token1 here to exercise both orientations.
        rc.listVenue(LRT, BASE, POOL_MANAGER_BASE, POOL_LRT, false, 6, 18, MIN_LIQUIDITY);
        rc.listVenue(LRT, UNI, POOL_MANAGER_UNI, POOL_LRT, false, 6, 18, MIN_LIQUIDITY);
        rc.listVenue(YUSD, BASE, POOL_MANAGER_BASE, POOL_YUSD, true, 18, 6, MIN_LIQUIDITY);
        rc.listVenue(YUSD, UNI, POOL_MANAGER_UNI, POOL_YUSD, true, 18, 6, MIN_LIQUIDITY);
        rc.listGuardian(BASE, address(mBase.guardian));
        rc.listGuardian(UNI, address(mUni.guardian));
        rc.listComptroller(BASE, address(mBase.comptroller));
        rc.listComptroller(UNI, address(mUni.comptroller));
    }

    function _deployMarket(address proxy_) internal returns (Market memory m) {
        m.comptroller = new Comptroller();
        m.oracle = new FeedPriceOracle();
        m.fUSDC = new PriceFeed(8, "USDC / USD", 1e8);
        m.fLRT = new PriceFeed(8, "LRT / USD", 3_000e8);
        m.fYUSD = new PriceFeed(8, "YUSD / USD", 1.13e8);

        m.cUSDC = _cToken(address(usdc), m.comptroller, 2e14, "cUSDC");
        m.cLRT = _cToken(address(lrt), m.comptroller, 2e26, "cLRT");
        m.cYUSD = _cToken(address(yusd), m.comptroller, 2e26, "cYUSD");

        m.oracle.setFeed(address(m.cUSDC), address(m.fUSDC));
        m.oracle.setFeed(address(m.cLRT), address(m.fLRT));
        m.oracle.setFeed(address(m.cYUSD), address(m.fYUSD));

        m.comptroller._setPriceOracle(m.oracle);
        m.comptroller._supportMarket(CToken(address(m.cUSDC)));
        m.comptroller._supportMarket(CToken(address(m.cLRT)));
        m.comptroller._supportMarket(CToken(address(m.cYUSD)));
        m.comptroller._setCollateralFactor(CToken(address(m.cUSDC)), 0.8e18);
        m.comptroller._setCollateralFactor(CToken(address(m.cLRT)), 0.75e18);
        m.comptroller._setCollateralFactor(CToken(address(m.cYUSD)), 0.75e18);
        m.comptroller._setCloseFactor(0.5e18);
        m.comptroller._setLiquidationIncentive(1.08e18);

        m.guardian = new GainsayGuardian(
            IPayable(payable(proxy_)), address(rc), IComptrollerPauseGuardian(address(m.comptroller))
        );
        m.comptroller._setPauseGuardian(address(m.guardian));
        m.guardian.mapMarket(LRT, address(m.cLRT));
        m.guardian.mapMarket(YUSD, address(m.cYUSD));
        address[] memory borrowable = new address[](2);
        borrowable[0] = address(m.cUSDC);
        borrowable[1] = address(m.cLRT);
        m.guardian.setBorrowMarkets(borrowable);

        // Lenders' liquidity.
        _supply(m, supplier, m.cUSDC, usdc, 10_000_000e6);
        _supply(m, supplier, m.cLRT, lrt, 1_000e18);
    }

    function _cToken(address underlying_, Comptroller c_, uint256 rate_, string memory sym_)
        internal
        returns (CErc20Immutable)
    {
        return new CErc20Immutable(
            underlying_, ComptrollerInterface(address(c_)), irm, rate_, sym_, sym_, 8, payable(address(this))
        );
    }

    function _supply(Market memory m_, address who_, CErc20Immutable c_, TestToken t_, uint256 amt_) internal {
        t_.mint(who_, amt_);
        vm.startPrank(who_);
        t_.approve(address(c_), amt_);
        address[] memory mk = new address[](1);
        mk[0] = address(c_);
        m_.comptroller.enterMarkets(mk);
        require(c_.mint(amt_) == 0, "mint failed");
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ reactive plumbing

    /// @dev Builds the LogRecord the network would hand to react() for a feed's AnswerUpdated.
    function _answerLog(uint256 chainId_, address feed_, int256 answer_, uint256 tx_)
        internal
        pure
        returns (IReactive.LogRecord memory l)
    {
        l.chainId = chainId_;
        l.contractAddress = feed_;
        l.topic0 = uint256(keccak256("AnswerUpdated(int256,uint256,uint256)"));
        l.topic1 = uint256(answer_);
        l.topic2 = 1;
        l.data = abi.encode(uint256(0));
        l.opCode = 3;
        l.txHash = tx_;
    }

    /// @dev Builds a v4 PoolManager Swap log that leaves the pool at `priceWad` (quote per asset).
    function _swapLog(uint256 chainId_, address pm_, bytes32 poolId_, uint256 priceWad_, bool assetIsToken0_, uint8 d0_, uint8 d1_, uint256 tx_)
        internal
        pure
        returns (IReactive.LogRecord memory l)
    {
        return _swapLogL(chainId_, pm_, poolId_, priceWad_, assetIsToken0_, d0_, d1_, tx_, DEEP);
    }

    function _swapLogL(uint256 chainId_, address pm_, bytes32 poolId_, uint256 priceWad_, bool assetIsToken0_, uint8 d0_, uint8 d1_, uint256 tx_, uint128 liquidity_)
        internal
        pure
        returns (IReactive.LogRecord memory l)
    {
        uint160 sqrtP = _sqrtPriceX96(priceWad_, assetIsToken0_, d0_, d1_);
        l.chainId = chainId_;
        l.contractAddress = pm_;
        l.topic0 = uint256(keccak256("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)"));
        l.topic1 = uint256(poolId_);
        l.topic2 = uint256(uint160(address(0xBEEF)));
        l.data = abi.encode(int128(-1), int128(1), sqrtP, liquidity_, int24(0), uint24(3000));
        l.opCode = 3;
        l.txHash = tx_;
    }

    /// @dev Inverse of PriceMath.assetPriceWad.
    function _sqrtPriceX96(uint256 priceWad_, bool assetIsToken0_, uint8 d0_, uint8 d1_)
        internal
        pure
        returns (uint160)
    {
        return PriceMath.toSqrtPriceX96(priceWad_, assetIsToken0_, d0_, d1_);
    }

    function _react(IReactive.LogRecord memory l_) internal {
        vm.prank(SYSTEM_ADDR);
        rc.react(l_);
    }

    /// @dev Posts the answer on the Base feed (as the oracle would) and hands the resulting log to react().
    function _oraclePrints(PriceFeed feed_, int256 answer_, uint256 tx_) internal {
        feed_.postAnswer(answer_);
        _react(_answerLog(BASE, address(feed_), answer_, tx_));
    }

    function _lrtTrades(uint256 chainId_, uint256 priceWad_, uint256 tx_) internal {
        address pm = chainId_ == BASE ? POOL_MANAGER_BASE : POOL_MANAGER_UNI;
        _react(_swapLog(chainId_, pm, POOL_LRT, priceWad_, false, 6, 18, tx_));
    }

    function _yusdTrades(uint256 chainId_, uint256 priceWad_, uint256 tx_) internal {
        address pm = chainId_ == BASE ? POOL_MANAGER_BASE : POOL_MANAGER_UNI;
        _react(_swapLog(chainId_, pm, POOL_YUSD, priceWad_, true, 18, 6, tx_));
    }

    /// @dev Delivers callback request `i` the way the proxy does: first argument overwritten with the requester.
    function _deliver(uint256 i_) internal {
        MockSystem.Request memory r = sys.request(i_);
        bytes memory p = r.payload;
        address sender = r.sender;
        assembly {
            mstore(add(p, 36), sender) // 32 (length) + 4 (selector)
        }
        address proxy = r.chainId == BASE ? proxyBase : proxyUni;
        vm.prank(proxy);
        (bool ok, bytes memory ret) = r.recipient.call(p);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
    }

    function _deliverAll(uint256 from_) internal {
        for (uint256 i = from_; i < sys.requestCount(); ++i) {
            _deliver(i);
        }
    }

    /// @dev Both markets start with live pools at the oracle price.
    function _seedPools(uint256 lrtWad_, uint256 yusdWad_) internal {
        _lrtTrades(BASE, lrtWad_, 1);
        _lrtTrades(UNI, lrtWad_, 2);
        _yusdTrades(BASE, yusdWad_, 3);
        _yusdTrades(UNI, yusdWad_, 4);
    }
}
