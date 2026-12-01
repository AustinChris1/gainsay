// Minimal ABIs for the contracts Gainsay deployed (see ../src) and the ones it talks to.
import { parseAbi } from "viem";

export const priceFeedAbi = parseAbi([
  "function postAnswer(int256 answer)",
  "function latestAnswer() view returns (int256)",
  "event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt)",
]);

export const erc20Abi = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
  "function mint(address to, uint256 amount)",
]);

export const cTokenAbi = parseAbi([
  "function mint(uint256 mintAmount) returns (uint256)",
  "function borrow(uint256 borrowAmount) returns (uint256)",
  "function liquidateBorrow(address borrower, uint256 repayAmount, address cTokenCollateral) returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function exchangeRateStored() view returns (uint256)",
]);

export const comptrollerAbi = parseAbi([
  "function enterMarkets(address[] cTokens) returns (uint256[])",
  "function _setMintPaused(address cToken, bool state) returns (bool)",
  "function _setBorrowPaused(address cToken, bool state) returns (bool)",
  "function _setSeizePaused(bool state) returns (bool)",
  "function mintGuardianPaused(address) view returns (bool)",
  "function borrowGuardianPaused(address) view returns (bool)",
  "function seizeGuardianPaused() view returns (bool)",
  "function getAccountLiquidity(address) view returns (uint256, uint256, uint256)",
  "function pauseGuardian() view returns (address)",
]);

export const guardianAbi = parseAbi([
  "event Vetoed(uint8 indexed assetId, uint8 indexed verdict, uint8 rule, uint256 oracleWad, uint256 marketWad, uint256 indexed originChainId, uint256 originTxHash, uint256 vetoedAt)",
  "event PauseApplied(address indexed cToken, bytes32 indexed action)",
  "event PauseFailed(address indexed cToken, bytes32 indexed action, bytes reason)",
  "function coverDebt()",
]);

export const reactiveAbi = parseAbi([
  "event Rearmed(uint256 indexed chainId, address indexed comptroller, uint256 originTxHash)",
  "event Checked(uint8 indexed assetId, uint8 indexed verdict, uint8 rule, uint256 oracleWad, uint256 minMarketWad, uint256 maxMarketWad, uint256 freshVenues, bool fired, uint256 originChainId, uint256 originTxHash)",
  "event VetoRequested(uint8 indexed assetId, uint8 indexed verdict, uint8 rule, uint256 indexed destinationChainId, address guardian, uint256 originChainId, uint256 originTxHash)",
  "event OracleObserved(uint8 indexed assetId, uint256 indexed chainId, uint256 priceWad, uint256 originTxHash)",
  "event MarketObserved(uint8 indexed assetId, uint256 indexed chainId, uint256 priceWad, uint256 originTxHash)",
  "function latched(uint8) view returns (uint8)",
  "function rearm(uint8 assetId)",
  "function coverDebt()",
  "function guardianCount() view returns (uint256)",
  "function venueKey(uint256 chainId, address poolManager, bytes32 poolId) pure returns (bytes32)",
  "function feedKey(uint256 chainId, address feed) pure returns (bytes32)",
  "function venues(bytes32) view returns (uint8 assetId, bool assetIsToken0, uint8 decimals0, uint8 decimals1, bool listed, uint256 chainId, address poolManager, bytes32 poolId, uint256 priceWad, uint64 updatedAt, uint128 minLiquidity, uint128 liquidity)",
  "function feeds(bytes32) view returns (uint8 assetId, uint8 decimals, bool listed, uint256 chainId, address feed, uint256 priceWad, uint64 updatedAt)",
]);

export const swapRouterAbi = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct SwapParams { bool zeroForOne; int256 amountSpecified; uint160 sqrtPriceLimitX96; }",
  "struct TestSettings { bool takeClaims; bool settleUsingBurn; }",
  "function swap(PoolKey key, SwapParams params, TestSettings testSettings, bytes hookData) payable returns (int256)",
]);

export const poolManagerAbi = parseAbi(["function extsload(bytes32 slot) view returns (bytes32)"]);

export const systemAbi = parseAbi(["function debt(address) view returns (uint256)"]);
export const faucetAbi = parseAbi(["function request(address receiver) payable"]);
