// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";

import { PriceMath } from "../shared/PriceMath.sol";
import { Verdict, Rule } from "../shared/Verdict.sol";

/// @title GainsayReactive
/// @notice Runs on Reactive Network. Watches a lending market's price feeds and the live Uniswap v4 pools for the
///         same assets on several chains. When the feed and the pools disagree, it asks every registered
///         guardian, on every chain, to pause only the action that profits from the disagreement.
///
///         - Oracle above market (OVERVALUED): pause new collateral of that asset and new borrowing.
///         - Oracle below market (UNDERVALUED): pause liquidations, and borrowing of that asset.
///
///         Two rules decide when they disagree:
///         - GROSS: any single fresh pool is enough when the oracle is off by `grossRatioWad` or more
///           (a malfunction, e.g. Moonwell's wrsETH feed reading 1,649,934 ETH).
///         - PEG: every fresh pool, and at least `minPegVenues` of them, must be `pegBps` or more away
///           (a depeg, where one pool can be pushed but two on different chains are expensive to push).
///
///         Every evaluation emits `Checked`, including the ones that decide to do nothing.
contract GainsayReactive is AbstractReactive {
    // ---------------------------------------------------------------- event signatures we subscribe to

    /// @dev Chainlink AggregatorInterface: AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt)
    uint256 public constant ANSWER_UPDATED_TOPIC = uint256(keccak256("AnswerUpdated(int256,uint256,uint256)"));
    /// @dev Uniswap v4 IPoolManager.Swap
    uint256 public constant SWAP_TOPIC =
        uint256(keccak256("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)"));
    /// @dev Uniswap v4 IPoolManager.Initialize
    uint256 public constant INITIALIZE_TOPIC =
        uint256(keccak256("Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)"));
    /// @dev Compound v2 Comptroller: ActionPaused(CToken cToken, string action, bool pauseState)
    uint256 public constant ACTION_PAUSED_MARKET_TOPIC = uint256(keccak256("ActionPaused(address,string,bool)"));
    /// @dev Compound v2 Comptroller: ActionPaused(string action, bool pauseState)
    uint256 public constant ACTION_PAUSED_GLOBAL_TOPIC = uint256(keccak256("ActionPaused(string,bool)"));

    uint256 internal constant WAD = 1e18;

    // ---------------------------------------------------------------- types

    struct Feed {
        uint8 assetId;
        uint8 decimals;
        bool listed;
        uint256 chainId;
        address feed;
        uint256 priceWad; // last answer, 18 decimals
        uint64 updatedAt; // Reactive Network timestamp when it arrived
    }

    struct Venue {
        uint8 assetId;
        bool assetIsToken0;
        uint8 decimals0;
        uint8 decimals1;
        bool listed;
        uint256 chainId;
        address poolManager;
        bytes32 poolId;
        uint256 priceWad; // asset price in quote, 18 decimals
        uint64 updatedAt;
        uint128 minLiquidity; // in-range liquidity a pool needs before its price counts
        uint128 liquidity; // in-range liquidity reported by its last Swap
    }

    struct Guardian {
        uint256 chainId;
        address guardian;
    }

    struct Judgement {
        uint8 verdict;
        uint8 rule;
        uint256 oracleWad;
        uint256 marketWad; // the pool price furthest from the oracle in the verdict's direction
        uint256 minMarketWad;
        uint256 maxMarketWad;
        uint256 freshVenues;
    }

    // ---------------------------------------------------------------- state

    address public immutable owner;

    uint256 public grossRatioWad = 10 * WAD; // 10x
    uint256 public pegBps = 300; // 3%
    uint256 public minPegVenues = 2;
    uint256 public maxVenueAge = 1 hours;
    uint64 public callbackGasLimit = 900_000;

    mapping(bytes32 key => Feed) public feeds;
    mapping(bytes32 key => Venue) public venues;
    mapping(uint8 assetId => bytes32[]) internal _assetFeeds;
    mapping(uint8 assetId => bytes32[]) internal _assetVenues;
    mapping(uint8 assetId => string) public assetSymbol;
    /// @notice The verdict already reported for an asset. Cleared when prices agree again, or when a market is unpaused.
    mapping(uint8 assetId => uint8) public latched;
    /// @notice Comptrollers whose unpause events make the contract look again.
    mapping(bytes32 key => bool) public comptrollers;

    Guardian[] public guardians;
    uint8[] internal _assetIds;

    // ---------------------------------------------------------------- events

    event AssetListed(uint8 indexed assetId, string symbol);
    event FeedListed(uint8 indexed assetId, uint256 indexed chainId, address feed, uint8 decimals);
    event VenueListed(uint8 indexed assetId, uint256 indexed chainId, address poolManager, bytes32 poolId);
    event GuardianListed(uint256 indexed chainId, address guardian);
    event ComptrollerListed(uint256 indexed chainId, address comptroller);
    /// @notice A market was unpaused, so every latch was cleared and every asset judged again.
    event Rearmed(uint256 indexed chainId, address indexed comptroller, uint256 originTxHash);
    event ParamsSet(uint256 grossRatioWad, uint256 pegBps, uint256 minPegVenues, uint256 maxVenueAge, uint64 gas);

    event OracleObserved(uint8 indexed assetId, uint256 indexed chainId, uint256 priceWad, uint256 originTxHash);
    event MarketObserved(uint8 indexed assetId, uint256 indexed chainId, uint256 priceWad, uint256 originTxHash);

    /// @notice One per evaluation. `fired` is false when the verdict is NONE or was already reported.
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

    event VetoRequested(
        uint8 indexed assetId,
        uint8 indexed verdict,
        uint8 rule,
        uint256 indexed destinationChainId,
        address guardian,
        uint256 originChainId,
        uint256 originTxHash
    );

    error NotOwner();
    error AlreadyListed();
    error BadParams();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor() payable {
        owner = msg.sender;
    }

    // ---------------------------------------------------------------- configuration (owner)

    function listAsset(uint8 assetId_, string calldata symbol_) external onlyOwner {
        if (bytes(assetSymbol[assetId_]).length == 0) _assetIds.push(assetId_);
        assetSymbol[assetId_] = symbol_;
        emit AssetListed(assetId_, symbol_);
    }

    /// @notice Registers a Chainlink-style feed and subscribes to its `AnswerUpdated`.
    function listFeed(uint8 assetId_, uint256 chainId_, address feed_, uint8 decimals_) external onlyOwner {
        bytes32 key = feedKey(chainId_, feed_);
        if (feeds[key].listed) revert AlreadyListed();
        feeds[key] = Feed({
            assetId: assetId_,
            decimals: decimals_,
            listed: true,
            chainId: chainId_,
            feed: feed_,
            priceWad: 0,
            updatedAt: 0
        });
        _assetFeeds[assetId_].push(key);

        SYSTEM.subscribe(chainId_, feed_, ANSWER_UPDATED_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        emit FeedListed(assetId_, chainId_, feed_, decimals_);
    }

    /// @notice Registers a Uniswap v4 pool and subscribes to its `Initialize` and `Swap` events.
    /// @param minLiquidity_ In-range liquidity the pool must report before its price counts, so a thin pool can't vote.
    function listVenue(
        uint8 assetId_,
        uint256 chainId_,
        address poolManager_,
        bytes32 poolId_,
        bool assetIsToken0_,
        uint8 decimals0_,
        uint8 decimals1_,
        uint128 minLiquidity_
    ) external onlyOwner {
        bytes32 key = venueKey(chainId_, poolManager_, poolId_);
        if (venues[key].listed) revert AlreadyListed();
        venues[key] = Venue({
            assetId: assetId_,
            assetIsToken0: assetIsToken0_,
            decimals0: decimals0_,
            decimals1: decimals1_,
            listed: true,
            chainId: chainId_,
            poolManager: poolManager_,
            poolId: poolId_,
            priceWad: 0,
            updatedAt: 0,
            minLiquidity: minLiquidity_,
            liquidity: 0
        });
        _assetVenues[assetId_].push(key);

        SYSTEM.subscribe(
            chainId_, poolManager_, SWAP_TOPIC, uint256(poolId_), REACTIVE_IGNORE, REACTIVE_IGNORE
        );
        SYSTEM.subscribe(
            chainId_, poolManager_, INITIALIZE_TOPIC, uint256(poolId_), REACTIVE_IGNORE, REACTIVE_IGNORE
        );
        emit VenueListed(assetId_, chainId_, poolManager_, poolId_);
    }

    /// @notice Watches a comptroller's unpause events, so lifting a pause while the prices still disagree re-vetoes.
    function listComptroller(uint256 chainId_, address comptroller_) external onlyOwner {
        comptrollers[feedKey(chainId_, comptroller_)] = true;
        SYSTEM.subscribe(
            chainId_, comptroller_, ACTION_PAUSED_MARKET_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
        );
        SYSTEM.subscribe(
            chainId_, comptroller_, ACTION_PAUSED_GLOBAL_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
        );
        emit ComptrollerListed(chainId_, comptroller_);
    }

    /// @notice Adds a guardian. Every veto goes to every guardian, so one `react()` pauses every chain.
    function listGuardian(uint256 chainId_, address guardian_) external onlyOwner {
        guardians.push(Guardian({ chainId: chainId_, guardian: guardian_ }));
        emit GuardianListed(chainId_, guardian_);
    }

    function setParams(
        uint256 grossRatioWad_,
        uint256 pegBps_,
        uint256 minPegVenues_,
        uint256 maxVenueAge_,
        uint64 callbackGasLimit_
    ) external onlyOwner {
        if (grossRatioWad_ <= WAD || pegBps_ == 0 || pegBps_ >= 10_000 || minPegVenues_ == 0) revert BadParams();
        grossRatioWad = grossRatioWad_;
        pegBps = pegBps_;
        minPegVenues = minPegVenues_;
        maxVenueAge = maxVenueAge_;
        callbackGasLimit = callbackGasLimit_;
        emit ParamsSet(grossRatioWad_, pegBps_, minPegVenues_, maxVenueAge_, callbackGasLimit_);
    }

    /// @notice Lets the owner clear a latch by hand, e.g. after an admin unpaused the markets.
    function rearm(uint8 assetId_) external onlyOwner {
        latched[assetId_] = Verdict.NONE;
    }

    /// @notice Settles outstanding debt from this contract's balance. Open to anyone so a third party can restart it.
    function coverDebt() external {
        _coverDebt();
    }

    // ---------------------------------------------------------------- reactive entry point

    /// @inheritdoc IReactive
    function react(LogRecord calldata log_) external onlySystem {
        if (log_.topic0 == ANSWER_UPDATED_TOPIC) {
            _onAnswer(log_);
        } else if (log_.topic0 == SWAP_TOPIC) {
            _onPoolPrice(log_, true);
        } else if (log_.topic0 == INITIALIZE_TOPIC) {
            _onPoolPrice(log_, false);
        } else if (log_.topic0 == ACTION_PAUSED_MARKET_TOPIC || log_.topic0 == ACTION_PAUSED_GLOBAL_TOPIC) {
            _onActionPaused(log_);
        }
        // Anything else falls through. Reverting here would still be billed.
    }

    function _onAnswer(LogRecord calldata log_) internal {
        Feed storage f = feeds[feedKey(log_.chainId, log_.contractAddress)];
        if (!f.listed) return;

        // `current` is indexed, so the answer is topic1 (two's complement int256).
        int256 answer = int256(log_.topic1);
        if (answer <= 0) return;

        f.priceWad = _scale(uint256(answer), f.decimals);
        f.updatedAt = uint64(block.timestamp);
        emit OracleObserved(f.assetId, log_.chainId, f.priceWad, log_.txHash);

        _evaluate(f.assetId, log_.chainId, log_.txHash);
    }

    function _onPoolPrice(LogRecord calldata log_, bool isSwap_) internal {
        Venue storage v = venues[venueKey(log_.chainId, log_.contractAddress, bytes32(log_.topic1))];
        if (!v.listed) return;

        uint160 sqrtPriceX96;
        if (isSwap_) {
            // data: int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee
            uint128 liquidity;
            (,, sqrtPriceX96, liquidity,,) = abi.decode(log_.data, (int128, int128, uint160, uint128, int24, uint24));
            v.liquidity = liquidity;
        } else {
            // data: uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick
            (,,, sqrtPriceX96,) = abi.decode(log_.data, (uint24, int24, address, uint160, int24));
        }

        uint256 priceWad = PriceMath.assetPriceWad(sqrtPriceX96, v.assetIsToken0, v.decimals0, v.decimals1);
        if (priceWad == 0) return;

        v.priceWad = priceWad;
        v.updatedAt = uint64(block.timestamp);
        emit MarketObserved(v.assetId, log_.chainId, priceWad, log_.txHash);

        _evaluate(v.assetId, log_.chainId, log_.txHash);
    }

    /// @dev An admin lifting a pause clears every latch and judges every asset again, so a still-wrong price re-vetoes.
    function _onActionPaused(LogRecord calldata log_) internal {
        if (!comptrollers[feedKey(log_.chainId, log_.contractAddress)]) return;
        bool pauseState;
        if (log_.topic0 == ACTION_PAUSED_MARKET_TOPIC) {
            (,, pauseState) = abi.decode(log_.data, (address, string, bool));
        } else {
            (, pauseState) = abi.decode(log_.data, (string, bool));
        }
        if (pauseState) return;

        emit Rearmed(log_.chainId, log_.contractAddress, log_.txHash);
        for (uint256 i; i < _assetIds.length; ++i) {
            latched[_assetIds[i]] = Verdict.NONE;
            _evaluate(_assetIds[i], log_.chainId, log_.txHash);
        }
    }

    // ---------------------------------------------------------------- decision

    function _evaluate(uint8 assetId_, uint256 originChainId_, uint256 originTxHash_) internal {
        Judgement memory j = judge(assetId_);

        bool fire = j.verdict != Verdict.NONE && latched[assetId_] != j.verdict;
        if (j.verdict == Verdict.NONE) {
            latched[assetId_] = Verdict.NONE;
        } else if (fire) {
            latched[assetId_] = j.verdict;
        }

        emit Checked(
            assetId_,
            j.verdict,
            j.rule,
            j.oracleWad,
            j.minMarketWad,
            j.maxMarketWad,
            j.freshVenues,
            fire,
            originChainId_,
            originTxHash_
        );

        if (fire) _requestVetoes(assetId_, j, originChainId_, originTxHash_);
    }

    /// @notice Compares every known feed for the asset with every fresh pool. A GROSS verdict wins over a PEG one.
    function judge(uint8 assetId_) public view returns (Judgement memory best) {
        bytes32[] storage feedKeys = _assetFeeds[assetId_];
        for (uint256 i; i < feedKeys.length; ++i) {
            uint256 oracleWad = feeds[feedKeys[i]].priceWad;
            if (oracleWad == 0) continue;

            Judgement memory j = _judgeAgainst(assetId_, oracleWad);
            if (best.oracleWad == 0) best = j; // keep a reading for `Checked` even when nothing fires
            if (j.verdict != Verdict.NONE && (best.verdict == Verdict.NONE || j.rule == Rule.GROSS)) {
                best = j;
                if (j.rule == Rule.GROSS) return best;
            }
        }
    }

    function _judgeAgainst(uint8 assetId_, uint256 oracleWad_) internal view returns (Judgement memory j) {
        j.oracleWad = oracleWad_;
        j.minMarketWad = type(uint256).max;

        uint256 over;
        uint256 under;
        uint256 grossOverMarket; // pool price behind a gross-over reading
        uint256 grossUnderMarket;
        uint256 pegBand = pegBps * 1e14; // bps -> wad

        bytes32[] storage venueKeys = _assetVenues[assetId_];
        for (uint256 i; i < venueKeys.length; ++i) {
            Venue storage v = venues[venueKeys[i]];
            if (v.priceWad == 0 || block.timestamp - v.updatedAt > maxVenueAge) continue;
            if (v.liquidity < v.minLiquidity) continue; // too thin to vote

            j.freshVenues++;
            if (v.priceWad < j.minMarketWad) j.minMarketWad = v.priceWad;
            if (v.priceWad > j.maxMarketWad) j.maxMarketWad = v.priceWad;

            uint256 ratio = (oracleWad_ * WAD) / v.priceWad; // oracle / market
            if (ratio >= grossRatioWad) grossOverMarket = v.priceWad;
            if (ratio <= (WAD * WAD) / grossRatioWad) grossUnderMarket = v.priceWad;
            if (ratio >= WAD + pegBand) over++;
            if (ratio + pegBand <= WAD) under++;
        }
        if (j.freshVenues == 0) j.minMarketWad = 0;

        if (grossOverMarket != 0) {
            (j.verdict, j.rule, j.marketWad) = (Verdict.OVERVALUED, Rule.GROSS, grossOverMarket);
        } else if (grossUnderMarket != 0) {
            (j.verdict, j.rule, j.marketWad) = (Verdict.UNDERVALUED, Rule.GROSS, grossUnderMarket);
        } else if (j.freshVenues >= minPegVenues && over == j.freshVenues) {
            (j.verdict, j.rule, j.marketWad) = (Verdict.OVERVALUED, Rule.PEG, j.maxMarketWad);
        } else if (j.freshVenues >= minPegVenues && under == j.freshVenues) {
            (j.verdict, j.rule, j.marketWad) = (Verdict.UNDERVALUED, Rule.PEG, j.minMarketWad);
        }
    }

    function _requestVetoes(uint8 assetId_, Judgement memory j_, uint256 originChainId_, uint256 originTxHash_)
        internal
    {
        bytes memory payload = abi.encodeWithSignature(
            "veto(address,uint8,uint8,uint8,uint256,uint256,uint256,uint256)",
            address(0), // overwritten with this contract's address by the callback proxy
            assetId_,
            j_.verdict,
            j_.rule,
            j_.oracleWad,
            j_.marketWad,
            originChainId_,
            originTxHash_
        );

        for (uint256 i; i < guardians.length; ++i) {
            Guardian memory g = guardians[i];
            SYSTEM.requestCallbackV_1_0(
                ISystemContract.CallbackConfiguration_V_1_0({
                    chainId: g.chainId,
                    recipient: g.guardian,
                    gasLimit: callbackGasLimit,
                    payload: payload
                })
            );
            emit VetoRequested(assetId_, j_.verdict, j_.rule, g.chainId, g.guardian, originChainId_, originTxHash_);
        }
    }

    // ---------------------------------------------------------------- views

    function feedKey(uint256 chainId_, address feed_) public pure returns (bytes32) {
        return keccak256(abi.encode(chainId_, feed_));
    }

    function venueKey(uint256 chainId_, address poolManager_, bytes32 poolId_) public pure returns (bytes32) {
        return keccak256(abi.encode(chainId_, poolManager_, poolId_));
    }

    function assetFeeds(uint8 assetId_) external view returns (bytes32[] memory) {
        return _assetFeeds[assetId_];
    }

    function assetVenues(uint8 assetId_) external view returns (bytes32[] memory) {
        return _assetVenues[assetId_];
    }

    function guardianCount() external view returns (uint256) {
        return guardians.length;
    }

    function _scale(uint256 amount_, uint8 decimals_) internal pure returns (uint256) {
        if (decimals_ == 18) return amount_;
        if (decimals_ < 18) return amount_ * 10 ** (18 - decimals_);
        return amount_ / 10 ** (decimals_ - 18);
    }
}
