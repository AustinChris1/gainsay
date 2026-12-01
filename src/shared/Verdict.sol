// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Which way the lending oracle disagrees with the live market.
/// @dev OVERVALUED: oracle above market. Borrowing against the asset is the profitable attack
///      (Moonwell wrsETH Nov 2025, Resolv wstUSR Mar 2026, Stream xUSD Nov 2025).
///      UNDERVALUED: oracle below market. Liquidating the asset, or borrowing it cheaply, is the profitable
///      attack (Moonwell cbETH Feb 2026).
library Verdict {
    uint8 internal constant NONE = 0;
    uint8 internal constant OVERVALUED = 1;
    uint8 internal constant UNDERVALUED = 2;
}

/// @notice Which rule produced the verdict.
/// @dev GROSS: one pool is enough, the oracle is off by a large multiple (an oracle malfunction).
///      PEG: every fresh pool, and at least two of them, must agree (a depeg, where one pool can be pushed).
library Rule {
    uint8 internal constant NONE = 0;
    uint8 internal constant GROSS = 1;
    uint8 internal constant PEG = 2;
}
