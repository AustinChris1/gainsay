// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Vm } from "forge-std/Vm.sol";
import { Fixture } from "./utils/Fixture.sol";
import { Comptroller } from "@compound/Comptroller.sol";
import { CToken } from "@compound/CToken.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { MockSystem } from "./utils/MockSystem.sol";
import { CErc20Immutable } from "@compound/CErc20Immutable.sol";
import { CTokenInterface } from "@compound/CTokenInterfaces.sol";
import { AbstractPayer } from "@reactive/src/base/AbstractPayer.sol";
import { AbstractCallback } from "@reactive/src/base/AbstractCallback.sol";

import { GainsayReactive } from "../src/reactive/GainsayReactive.sol";
import { GainsayGuardian } from "../src/guard/GainsayGuardian.sol";
import { Verdict, Rule } from "../src/shared/Verdict.sol";
import { TestToken } from "../src/origin/TestToken.sol";

/// @notice Each incident is replayed twice: once without Gainsay (the attack works), once with it (it doesn't).
contract GainsayTest is Fixture {
    // Moonwell forum post-mortem, 4 Nov 2025: 1 wrsETH reported as 1,649,934.60732 ETH.
    uint256 internal constant WRSETH_MULTIPLE_E5 = 164_993_460_732; // x 1e-5

    event Checked(
        uint8 indexed assetId,
        uint8 indexed verdict,
        uint8 rule,
        uint256 oracleWad,
        uint256 minMarketWad,
        uint256 maxMarketWad,
        uint256 freshVenues,
        bool fired,
        uint256 originChainId,
        uint256 originTxHash
    );

    function setUp() public override {
        super.setUp();
        // Feeds report what the pools trade at: no disagreement yet.
        _oraclePrints(mBase.fLRT, 3_000e8, 100);
        _oraclePrints(mBase.fYUSD, 1.13e8, 101);
        _seedPools(3_000e18, 1.13e18);
        assertEq(sys.requestCount(), 0, "calm market must not fire");
    }

    // ================================================================== wrsETH (Moonwell, Base, 4 Nov 2025)

    function _wrsEthPrint() internal pure returns (int256) {
        // 3,000 USD * 1,649,934.60732, 8 decimals
        return int256(3_000e8 * WRSETH_MULTIPLE_E5 / 1e5);
    }

    function test_wrsETH_withoutGuard_tinyCollateralDrainsUsdc() public {
        mBase.fLRT.postAnswer(_wrsEthPrint()); // the bad print, no reactive delivery

        // Moonwell's first exploit tx used 0.00065 wrsETH.
        _supply(mBase, attacker, mBase.cLRT, lrt, 0.00065e18);
        vm.prank(attacker);
        assertEq(mBase.cUSDC.borrow(1_000_000e6), 0, "borrow should succeed");
        assertEq(usdc.balanceOf(attacker), 1_000_000e6);
    }

    function test_wrsETH_grossRule_firesOnOraclePrint_onBothChains() public {
        mBase.fLRT.postAnswer(_wrsEthPrint());
        vm.expectEmit(true, true, false, false, address(rc));
        emit Checked(LRT, Verdict.OVERVALUED, Rule.GROSS, 0, 0, 0, 0, true, BASE, 0xbad);
        _react(_answerLog(BASE, address(mBase.fLRT), _wrsEthPrint(), 0xbad));

        assertEq(sys.requestCount(), 2, "one veto per chain from one react()");
        assertEq(sys.request(0).chainId, BASE);
        assertEq(sys.request(1).chainId, UNI);
        assertEq(sys.request(0).recipient, address(mBase.guardian));
        assertEq(sys.request(1).recipient, address(mUni.guardian));

        _deliverAll(0);

        assertTrue(mBase.comptroller.mintGuardianPaused(address(mBase.cLRT)));
        assertTrue(mBase.comptroller.borrowGuardianPaused(address(mBase.cUSDC)));
        assertTrue(mUni.comptroller.mintGuardianPaused(address(mUni.cLRT)));
        assertTrue(mUni.comptroller.borrowGuardianPaused(address(mUni.cUSDC)));
        assertFalse(mBase.comptroller.seizeGuardianPaused(), "liquidations stay on");
    }

    function test_wrsETH_withGuard_attackReverts() public {
        _supply(mBase, borrower, mBase.cLRT, lrt, 1e18); // an honest LRT depositor from before the print
        _oraclePrints(mBase.fLRT, _wrsEthPrint(), 0xbad);
        _deliverAll(0);

        lrt.mint(attacker, 0.00065e18);
        vm.startPrank(attacker);
        lrt.approve(address(mBase.cLRT), 0.00065e18);
        vm.expectRevert(bytes("mint is paused"));
        mBase.cLRT.mint(0.00065e18);
        vm.stopPrank();

        // Collateral already posted can't be borrowed against at the bad price either.
        vm.prank(borrower);
        vm.expectRevert(bytes("borrow is paused"));
        mBase.cUSDC.borrow(1_000_000e6);
    }

    // ================================================================== wstUSR (Resolv, 22 Mar 2026)

    function test_resolv_withoutGuard_cheapCollateralBorrowsAtOraclePrice() public {
        // Market dumps to 0.63; the oracle keeps 1.13.
        uint256 bought = 100_000e18; // ~63k USD on the open market
        _supply(mBase, attacker, mBase.cYUSD, yusd, bought);
        vm.prank(attacker);
        assertEq(mBase.cUSDC.borrow(84_000e6), 0); // 100k * 1.13 * 0.75 = 84,750
        assertGt(usdc.balanceOf(attacker), 63_000e6, "walks away with more than it paid");
    }

    function test_resolv_pegRule_onePoolIsNotEnough_twoAre() public {
        // First pool dumps: could be a manipulation, so only a Checked event.
        vm.expectEmit(true, true, false, false, address(rc));
        emit Checked(YUSD, Verdict.NONE, Rule.NONE, 0, 0, 0, 0, false, BASE, 0);
        _yusdTrades(BASE, 0.63e18, 0xa1);
        assertEq(sys.requestCount(), 0, "one venue must not fire the peg rule");

        // Second pool, other chain, agrees: that's a depeg.
        vm.expectEmit(true, true, false, false, address(rc));
        emit Checked(YUSD, Verdict.OVERVALUED, Rule.PEG, 0, 0, 0, 0, true, UNI, 0);
        _yusdTrades(UNI, 0.63e18, 0xa2);
        assertEq(sys.requestCount(), 2);

        _deliverAll(0);
        assertTrue(mBase.comptroller.mintGuardianPaused(address(mBase.cYUSD)));
        assertTrue(mUni.comptroller.mintGuardianPaused(address(mUni.cYUSD)));

        yusd.mint(attacker, 100_000e18);
        vm.startPrank(attacker);
        yusd.approve(address(mBase.cYUSD), 100_000e18);
        vm.expectRevert(bytes("mint is paused"));
        mBase.cYUSD.mint(100_000e18);
        vm.stopPrank();
    }

    // ================================================================== USDe on Binance (10 Oct 2025)

    function test_singleVenueWick_doesNothing_butLeavesATransaction() public {
        // -35% on one venue while the other stays at 1.13. The decision to do nothing is still an event.
        vm.expectEmit(true, true, false, false, address(rc));
        emit Checked(YUSD, Verdict.NONE, Rule.NONE, 0, 0, 0, 0, false, BASE, 0);
        _yusdTrades(BASE, 0.73e18, 0xc1);
        assertEq(sys.requestCount(), 0, "a wick on one venue must not pause anything");

        GainsayReactive.Judgement memory j = rc.judge(YUSD);
        assertEq(j.freshVenues, 2);
        assertApproxEqRel(j.minMarketWad, 0.73e18, 1e12);
        assertApproxEqRel(j.maxMarketWad, 1.13e18, 1e12);
    }

    // ================================================================== cbETH (Moonwell, Base, 15 Feb 2026)

    function _cbEthSetup() internal {
        // ETH drifts from 3,000 to 2,200 in 2% steps; feed and pools move together, so nothing fires.
        uint256 px = 3_000e18;
        while (px > 2_200e18) {
            px = px * 98 / 100;
            if (px < 2_200e18) px = 2_200e18;
            _oraclePrints(mBase.fLRT, int256(px / 1e10), px);
            _lrtTrades(BASE, px, px + 1);
            _lrtTrades(UNI, px, px + 2);
        }
        _supply(mBase, borrower, mBase.cLRT, lrt, 10e18); // 22,000 USD
        vm.prank(borrower);
        require(mBase.cUSDC.borrow(13_000e6) == 0, "setup borrow");
        assertEq(sys.requestCount(), 0);
    }

    function test_cbETH_withoutGuard_liquidatorSeizesForPennies() public {
        _cbEthSetup();
        mBase.fLRT.postAnswer(1.12e8); // MIP-X43: cbETH/ETH rate used as a USD price

        address liquidator = makeAddr("liquidator");
        usdc.mint(liquidator, 10e6);
        vm.startPrank(liquidator);
        usdc.approve(address(mBase.cUSDC), 10e6);
        assertEq(mBase.cUSDC.liquidateBorrow(borrower, 10e6, CTokenInterface(address(mBase.cLRT))), 0);
        vm.stopPrank();

        // ~10 USDC buys ~9.3 LRT, worth ~20,000 USD at the market price.
        uint256 seized = mBase.cLRT.balanceOf(liquidator);
        assertGt(seized, 0);
        assertGt(mBase.cLRT.exchangeRateStored() * seized / 1e18, 9e18);
    }

    function test_cbETH_grossUnder_pausesLiquidationsAndBorrowingOfTheAsset() public {
        _cbEthSetup();

        mBase.fLRT.postAnswer(1.12e8);
        vm.expectEmit(true, true, false, false, address(rc));
        emit Checked(LRT, Verdict.UNDERVALUED, Rule.GROSS, 0, 0, 0, 0, true, BASE, 0);
        _react(_answerLog(BASE, address(mBase.fLRT), 1.12e8, 0xcb));
        assertEq(sys.requestCount(), 2);
        _deliverAll(0);

        assertTrue(mBase.comptroller.seizeGuardianPaused());
        assertTrue(mBase.comptroller.borrowGuardianPaused(address(mBase.cLRT)));
        assertFalse(mBase.comptroller.mintGuardianPaused(address(mBase.cLRT)), "deposits stay on");

        // The liquidation reverts at seize.
        address liquidator = makeAddr("liquidator");
        usdc.mint(liquidator, 10e6);
        vm.startPrank(liquidator);
        usdc.approve(address(mBase.cUSDC), 10e6);
        vm.expectRevert(bytes("seize is paused"));
        mBase.cUSDC.liquidateBorrow(borrower, 10e6, CTokenInterface(address(mBase.cLRT)));
        vm.stopPrank();

        // Borrowing the underpriced asset reverts: a different caller, a different attack.
        _supply(mBase, attacker, mBase.cUSDC, usdc, 10_000e6);
        vm.prank(attacker);
        vm.expectRevert(bytes("borrow is paused"));
        mBase.cLRT.borrow(5e18);
    }

    // ================================================================== latch and re-arm

    function test_latch_firesOnce_rearmsWhenPricesAgree() public {
        _oraclePrints(mBase.fLRT, _wrsEthPrint(), 1);
        assertEq(sys.requestCount(), 2);
        _lrtTrades(BASE, 3_000e18, 2); // still diverged: no second veto
        assertEq(sys.requestCount(), 2);
        assertEq(rc.latched(LRT), Verdict.OVERVALUED);

        _oraclePrints(mBase.fLRT, 3_000e8, 3); // feed fixed
        assertEq(rc.latched(LRT), Verdict.NONE);

        _oraclePrints(mBase.fLRT, _wrsEthPrint(), 4); // breaks again
        assertEq(sys.requestCount(), 4);
    }

    function test_staleVenue_isIgnoredByThePegRule() public {
        vm.warp(block.timestamp + 2 days);
        _yusdTrades(BASE, 0.63e18, 1); // the Unichain pool's last price is now stale
        assertEq(sys.requestCount(), 0, "one fresh venue is below minPegVenues");
        _yusdTrades(UNI, 0.63e18, 2);
        assertEq(sys.requestCount(), 2);
    }

    // ================================================================== authorization

    function test_react_onlySystem() public {
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYSTEM_ADDR));
        rc.react(_answerLog(BASE, address(mBase.fLRT), 1, 1));
    }

    function test_veto_rejectsDirectCall() public {
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), proxyBase));
        mBase.guardian.veto(address(rc), LRT, Verdict.OVERVALUED, Rule.GROSS, 0, 0, BASE, 0);
    }

    function test_veto_rejectsOtherReactiveContract() public {
        address impostor = makeAddr("otherReactive");
        vm.prank(proxyBase);
        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, impostor, address(rc)));
        mBase.guardian.veto(impostor, LRT, Verdict.OVERVALUED, Rule.GROSS, 0, 0, BASE, 0);
    }

    function test_guardianCannotUnpause_adminCan() public {
        _oraclePrints(mBase.fLRT, _wrsEthPrint(), 1);
        _deliverAll(0);

        vm.prank(address(mBase.guardian));
        vm.expectRevert(bytes("only admin can unpause"));
        mBase.comptroller._setBorrowPaused(mBase.cUSDC, false);

        mBase.comptroller._setBorrowPaused(mBase.cUSDC, false); // this test contract is the admin
        assertFalse(mBase.comptroller.borrowGuardianPaused(address(mBase.cUSDC)));
    }

    // ================================================================== thin pools and unpausing

    function test_thinPool_cannotVote() public {
        // A pool pushed 10x below the oracle, but with almost no liquidity in range: ignored.
        _react(_swapLogL(BASE, POOL_MANAGER_BASE, POOL_LRT, 300e18, false, 6, 18, 0x71, 1e15));
        assertEq(sys.requestCount(), 0, "a thin pool must not trigger the gross rule");
        assertEq(rc.judge(LRT).freshVenues, 1, "only the deep Unichain pool counts");

        // The same price with real depth behind it is a verdict.
        _react(_swapLogL(BASE, POOL_MANAGER_BASE, POOL_LRT, 300e18, false, 6, 18, 0x72, DEEP));
        assertEq(sys.requestCount(), 2);
    }

    function _unpauseLog(Comptroller c_, address cToken_, uint256 chainId_) internal returns (IReactive.LogRecord memory l) {
        vm.recordLogs();
        c_._setBorrowPaused(CToken(cToken_), false); // this test contract is the admin
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == address(c_)) {
                l.chainId = chainId_;
                l.contractAddress = address(c_);
                l.topic0 = uint256(logs[i].topics[0]);
                l.data = logs[i].data;
                l.opCode = logs[i].topics.length;
                l.txHash = 0xadd;
                return l;
            }
        }
        revert("no ActionPaused log");
    }

    function test_unpauseWhilePriceStillWrong_reVetoes() public {
        _oraclePrints(mBase.fLRT, _wrsEthPrint(), 1);
        _deliverAll(0);
        assertTrue(mBase.comptroller.borrowGuardianPaused(address(mBase.cUSDC)));

        // The admin lifts the borrow pause while the feed still reads 1.6M ETH.
        IReactive.LogRecord memory l = _unpauseLog(mBase.comptroller, address(mBase.cUSDC), BASE);
        assertFalse(mBase.comptroller.borrowGuardianPaused(address(mBase.cUSDC)));
        _react(l);

        assertEq(sys.requestCount(), 4, "the unpause re-arms and the same react() vetoes again");
        _deliverAll(2);
        assertTrue(mBase.comptroller.borrowGuardianPaused(address(mBase.cUSDC)), "paused again");
    }

    function test_unpauseAfterTheFix_staysUnpaused() public {
        _oraclePrints(mBase.fLRT, _wrsEthPrint(), 1);
        _deliverAll(0);
        _oraclePrints(mBase.fLRT, 3_000e8, 2); // feed fixed

        _react(_unpauseLog(mBase.comptroller, address(mBase.cUSDC), BASE));
        assertEq(sys.requestCount(), 2, "nothing to veto once the witnesses agree");
        assertFalse(mBase.comptroller.borrowGuardianPaused(address(mBase.cUSDC)));
    }

    function test_unknownLogs_fallThrough() public {
        _react(_answerLog(BASE, makeAddr("unlistedFeed"), 1, 1));
        _yusdTrades(UNI, 0.63e18, 2); // listed, but only one venue moved
        assertEq(sys.requestCount(), 0);
    }
}
