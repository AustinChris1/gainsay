// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { AbstractCallback } from "@reactive/src/base/AbstractCallback.sol";

import { Verdict } from "../shared/Verdict.sol";

/// @notice The pause-guardian surface of a Compound v2 comptroller (shared by forks such as Moonwell).
/// @dev The guardian may pause; only the comptroller admin may unpause ("only admin can unpause").
interface IComptrollerPauseGuardian {
    function pauseGuardian() external view returns (address);
    function _setMintPaused(address cToken, bool state) external returns (bool);
    function _setBorrowPaused(address cToken, bool state) external returns (bool);
    function _setSeizePaused(bool state) external returns (bool);
    function mintGuardianPaused(address cToken) external view returns (bool);
    function borrowGuardianPaused(address cToken) external view returns (bool);
    function seizeGuardianPaused() external view returns (bool);
}

/// @title GainsayGuardian
/// @notice Callback contract on a lending chain. It holds the comptroller's `pauseGuardian` role and carries out
///         vetoes from `GainsayReactive`, pausing the actions that profit from the oracle being wrong, with the only
///         levers Compound v2 gives a guardian (per-market mint and borrow, one global seize):
///
///         OVERVALUED (oracle above market)
///           - mint paused on the asset's market, so cheaply bought collateral can't be posted;
///           - borrow paused on every borrowable market, so collateral already posted can't be borrowed against.
///             This mirrors the manual responses: Moonwell cut borrow caps on all markets for wrsETH, and Compound
///             paused its USDC/USDS/USDT markets during the xUSD depeg.
///         UNDERVALUED (oracle below market)
///           - seize paused, so liquidators can't take collateral at the wrong price (Compound v2's only liquidation
///             lever is the global seize pause);
///           - borrow paused on the asset's market, so the underpriced asset can't be borrowed cheaply.
///
///         Unpausing is left to the comptroller admin, as Compound v2 requires.
contract GainsayGuardian is AbstractCallback {
    IComptrollerPauseGuardian public immutable comptroller;
    address public immutable owner;

    mapping(uint8 assetId => address cToken) public marketOf;
    address[] internal _borrowMarkets;

    event MarketMapped(uint8 indexed assetId, address indexed cToken);
    event BorrowMarketsSet(address[] cTokens);

    /// @notice Emitted once per veto. `vetoedAt` against the origin transaction's timestamp is the loop latency.
    event Vetoed(
        uint8 indexed assetId,
        uint8 indexed verdict,
        uint8 rule,
        uint256 oracleWad,
        uint256 marketWad,
        uint256 indexed originChainId,
        uint256 originTxHash,
        uint256 vetoedAt
    );
    event PauseApplied(address indexed cToken, bytes32 indexed action);
    event PauseFailed(address indexed cToken, bytes32 indexed action, bytes reason);

    error NotOwner();
    error UnknownVerdict(uint8 verdict);

    bytes32 public constant MINT = "mint";
    bytes32 public constant BORROW = "borrow";
    bytes32 public constant SEIZE = "seize";

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(IPayable callbackProxy_, address reactive_, IComptrollerPauseGuardian comptroller_)
        payable
        AbstractCallback(callbackProxy_, reactive_)
    {
        comptroller = comptroller_;
        owner = msg.sender;
    }

    // ---------------------------------------------------------------- configuration

    function mapMarket(uint8 assetId_, address cToken_) external onlyOwner {
        marketOf[assetId_] = cToken_;
        emit MarketMapped(assetId_, cToken_);
    }

    function setBorrowMarkets(address[] calldata cTokens_) external onlyOwner {
        _borrowMarkets = cTokens_;
        emit BorrowMarketsSet(cTokens_);
    }

    function borrowMarkets() external view returns (address[] memory) {
        return _borrowMarkets;
    }

    /// @notice Settles outstanding callback debt from this contract's balance.
    function coverDebt() external {
        _coverDebt();
    }

    // ---------------------------------------------------------------- callback

    /// @param reactive_ Injected by the callback proxy: the reactive contract that requested this callback.
    function veto(
        address reactive_,
        uint8 assetId_,
        uint8 verdict_,
        uint8 rule_,
        uint256 oracleWad_,
        uint256 marketWad_,
        uint256 originChainId_,
        uint256 originTxHash_
    ) external onlyServiceProvider onlyCallbackSender(reactive_) {
        address asset = marketOf[assetId_];

        if (verdict_ == Verdict.OVERVALUED) {
            if (asset != address(0)) _pauseMint(asset);
            for (uint256 i; i < _borrowMarkets.length; ++i) {
                _pauseBorrow(_borrowMarkets[i]);
            }
        } else if (verdict_ == Verdict.UNDERVALUED) {
            _pauseSeize();
            if (asset != address(0)) _pauseBorrow(asset);
        } else {
            revert UnknownVerdict(verdict_);
        }

        emit Vetoed(assetId_, verdict_, rule_, oracleWad_, marketWad_, originChainId_, originTxHash_, block.timestamp);
    }

    // ---------------------------------------------------------------- comptroller calls
    // Each call is isolated so one failure (say, a market that was delisted) can't block the others.

    function _pauseMint(address cToken_) internal {
        try comptroller._setMintPaused(cToken_, true) {
            emit PauseApplied(cToken_, MINT);
        } catch (bytes memory reason) {
            emit PauseFailed(cToken_, MINT, reason);
        }
    }

    function _pauseBorrow(address cToken_) internal {
        try comptroller._setBorrowPaused(cToken_, true) {
            emit PauseApplied(cToken_, BORROW);
        } catch (bytes memory reason) {
            emit PauseFailed(cToken_, BORROW, reason);
        }
    }

    function _pauseSeize() internal {
        try comptroller._setSeizePaused(true) {
            emit PauseApplied(address(0), SEIZE);
        } catch (bytes memory reason) {
            emit PauseFailed(address(0), SEIZE, reason);
        }
    }
}
