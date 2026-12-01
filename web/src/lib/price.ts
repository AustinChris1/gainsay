import { PARAMS } from "./config";

const WAD = 10n ** 18n;
const Q128 = 2n ** 128n;

/** Mirrors PriceMath.assetPriceWad: quote per asset from a v4 sqrtPriceX96, 18 decimals. */
export function priceFromSqrt(sqrtP: bigint, assetIsToken0: boolean, d0: number, d1: number): bigint {
  const priceX128 = (sqrtP * sqrtP) >> 64n;
  if (priceX128 === 0n) return 0n;
  return assetIsToken0
    ? (priceX128 * WAD * 10n ** BigInt(d0)) / (Q128 * 10n ** BigInt(d1))
    : (Q128 * WAD * 10n ** BigInt(d1)) / (priceX128 * 10n ** BigInt(d0));
}

function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return x;
}

export function sqrtFromPrice(priceWad: bigint, assetIsToken0: boolean, d0: number, d1: number): bigint {
  const raw = assetIsToken0
    ? (priceWad * 10n ** BigInt(d1) * 2n ** 192n) / (WAD * 10n ** BigInt(d0))
    : (WAD * 10n ** BigInt(d1) * 2n ** 192n) / (priceWad * 10n ** BigInt(d0));
  return isqrt(raw);
}

export const wadToNumber = (w: bigint | string) => Number(BigInt(w)) / 1e18;

export type Judgement = { verdict: 0 | 1 | 2; rule: 0 | 1 | 2; ratios: number[] };

/** The same decision GainsayReactive.judge() makes, in floating point, for the interactive explainer. */
export function judge(oracle: number, markets: number[], p: { grossRatio: number; pegBps: number; minPegVenues: number } = PARAMS): Judgement {
  const ratios = markets.filter((m) => m > 0).map((m) => oracle / m);
  const band = p.pegBps / 10_000;
  if (ratios.some((r) => r >= p.grossRatio)) return { verdict: 1, rule: 1, ratios };
  if (ratios.some((r) => r <= 1 / p.grossRatio)) return { verdict: 2, rule: 1, ratios };
  if (ratios.length >= p.minPegVenues && ratios.every((r) => r >= 1 + band)) return { verdict: 1, rule: 2, ratios };
  if (ratios.length >= p.minPegVenues && ratios.every((r) => r <= 1 - band)) return { verdict: 2, rule: 2, ratios };
  return { verdict: 0, rule: 0, ratios };
}

export function fmtUsd(n: number, max = 2) {
  if (!Number.isFinite(n)) return "-";
  const digits = n >= 1000 ? 2 : n >= 1 ? Math.max(2, max) : 4;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: digits })}`;
}

export function fmtPct(r: number) {
  const d = (r - 1) * 100;
  if (Math.abs(d) >= 1000) return `${d > 0 ? "+" : ""}${(d / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}x`;
  return `${d >= 0 ? "+" : ""}${d.toFixed(Math.abs(d) < 1 ? 2 : 1)}%`;
}
