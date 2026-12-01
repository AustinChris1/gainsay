"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { CircleDollarSign, Layers, Lock, LockOpen } from "lucide-react";
import { BASE, UNI, chainMeta } from "@/lib/config";
import { fmtPct, fmtUsd, judge } from "@/lib/price";
import type { LiveState } from "@/hooks/useSystemState";

function Status({ paused }: { paused: boolean | undefined }) {
  if (paused === undefined) return <span className="text-dim">...</span>;
  return paused ? (
    <motion.span initial={{ scale: 0.85 }} animate={{ scale: 1 }} className="inline-flex items-center gap-1.5 rounded-full bg-veto/15 px-2 py-0.5 text-xs font-medium text-veto">
      <Lock size={12} aria-hidden /> Paused
    </motion.span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ok/10 px-2 py-0.5 text-xs text-ok">
      <LockOpen size={12} aria-hidden /> Open
    </span>
  );
}

function AssetIcon({ symbol }: { symbol: string }) {
  return (
    <span className={`grid h-8 w-8 place-items-center rounded-full font-display text-[11px] font-bold ${symbol === "LRT" ? "bg-paper text-ink" : "bg-ink-3 text-paper ring-1 ring-line-strong"}`} aria-hidden>
      {symbol === "LRT" ? <Layers size={15} /> : <CircleDollarSign size={15} />}
    </span>
  );
}

/** Live markets, one row per asset per chain: what the oracle says, what the pool says, and what Gainsay has paused. */
export function MarketsTable({ state }: { state: LiveState | null }) {
  const rows = ([BASE, UNI] as const).flatMap((id) =>
    (["lrt", "yusd"] as const).map((k) => {
      const c = state?.chains.find((x) => x.chainId === id);
      const oracle = c?.feeds[k];
      const pool = c?.pools[k];
      const j = oracle && pool ? judge(oracle, [pool], { grossRatio: 10, pegBps: 300, minPegVenues: 1 }) : null;
      return {
        id,
        k,
        symbol: k === "lrt" ? "LRT" : "YUSD",
        oracle,
        pool,
        gap: oracle && pool ? oracle / pool : undefined,
        off: !!j?.verdict,
        post: k === "lrt" ? c?.flags.mintLRT : c?.flags.mintYUSD,
        borrow: k === "lrt" ? c?.flags.borrowLRT : undefined,
      };
    }),
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-ink-2">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-[-0.015em]">Markets</h2>
          <p className="text-xs text-muted">Compound v2 markets on two chains, read every 2.5 s. Prices from the feed and the Uniswap v4 pool.</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <caption className="sr-only">Oracle price, pool price, disagreement and pause state for each market</caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              {["Asset", "Oracle", "Pool", "Gap", "Post collateral", "Borrow", "Borrow USDC", "Liquidations"].map((h) => (
                <th key={h} scope="col" className="px-3 py-3 font-normal first:pl-5">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const c = state?.chains.find((x) => x.chainId === r.id);
              const m = chainMeta[r.id];
              return (
                <tr key={`${r.id}-${r.k}`} className="border-t border-line transition-colors hover:bg-ink-3/50">
                  <th scope="row" className="px-3 py-3.5 text-left first:pl-5 font-normal">
                    <span className="flex items-center gap-3">
                      <span className="relative">
                        <AssetIcon symbol={r.symbol} />
                        <Image src={m.logo} alt={m.name} width={14} height={14} className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-[3px] ring-2 ring-ink-2" />
                      </span>
                      <span>
                        <span className="block font-medium text-paper">{r.symbol}</span>
                        <span className="block text-xs text-dim">{m.short}</span>
                      </span>
                    </span>
                  </th>
                  <td className="tnum px-3 py-3.5 font-mono">{r.oracle === undefined ? "..." : fmtUsd(r.oracle)}</td>
                  <td className="tnum px-3 py-3.5 font-mono text-muted">{r.pool === undefined ? "..." : fmtUsd(r.pool)}</td>
                  <td className={`tnum px-3 py-3.5 font-mono ${r.off ? "text-veto" : "text-muted"}`}>{r.gap === undefined ? "..." : fmtPct(r.gap)}</td>
                  <td className="px-3 py-3.5">
                    <Status paused={r.post} />
                  </td>
                  <td className="px-3 py-3.5">{r.borrow === undefined ? <span className="text-xs text-dim">not lent</span> : <Status paused={r.borrow} />}</td>
                  <td className="px-3 py-3.5">
                    <Status paused={c?.flags.borrowUSDC} />
                  </td>
                  <td className="px-3 py-3.5">
                    <Status paused={c?.flags.seize} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-5 py-3 text-xs text-dim">Liquidations is one protocol-wide switch in Compound v2, so it reads the same on both rows of a chain.</p>
    </div>
  );
}
