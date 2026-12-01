"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Ban, Check, CircleDashed, Loader2, Lock, LockOpen, RotateCcw, Zap } from "lucide-react";
import { BASE, LASNA, RULE, UNI, VERDICT, chainMeta, txUrl, type ScenarioId } from "@/lib/config";
import { fmtUsd } from "@/lib/price";
import { useSystemState, type LiveState } from "@/hooks/useSystemState";
import { Witness } from "./Witness";

type Marks = { lasna: string; base: string; uni: string };
type Sent = { chainId: number; hash: string; blockTimestamp: number; reverted: boolean; label: string; reason?: string };
type Hop = { chainId: number; hash: string; blockTimestamp: number };
type Checked = Hop & { verdict: number; rule: number; fired: boolean; oracle: number; minMarket: number; maxMarket: number; freshVenues: number };
type Step = { id: string; label: string; status: "wait" | "live" | "done" | "skip" | "bad"; detail?: string; chainId?: number; hash?: string; ms?: number };

const PLAN: Record<ScenarioId, string[]> = {
  wrseth: ["Bad print on the Base feed", "Lasna judges: gross rule", "Base guardian pauses", "Unichain guardian pauses", "Attacker borrows: should revert"],
  resolv: ["Base pool dumps to $0.63", "Lasna: one pool is not enough, no veto", "Unichain pool dumps too", "Lasna judges: peg rule", "Both guardians pause", "Attacker posts YUSD: should revert"],
  cbeth: ["Feed prints $1.12 for LRT", "Lasna judges: gross rule, oracle below market", "Both guardians pause seize and LRT borrowing", "Liquidator tries: should revert"],
  wick: ["One pool wicks to $0.73", "Lasna judges: no veto, Checked recorded", "An ordinary borrow: should go through"],
  rearm: ["Bad print, both chains pause", "Admin lifts the borrow pause, print still bad", "The unpause makes Lasna judge again", "Both guardians pause again", "Borrow right after the unpause: should revert"],
};

const SCENARIOS: { id: ScenarioId; title: string; when: string; does: string; expect: string }[] = [
  { id: "wrseth", title: "Moonwell wrsETH", when: "Base, 4 Nov 2025", does: "The LRT feed prints 1,649,934x the market.", expect: "Gross rule: borrowing and new LRT collateral pause on both chains." },
  { id: "resolv", title: "Resolv wstUSR", when: "22 Mar 2026", does: "YUSD dumps to $0.63 on Base, then on Unichain. The oracle keeps $1.13.", expect: "The first pool alone does nothing. The second makes it a depeg: peg rule." },
  { id: "cbeth", title: "Moonwell cbETH", when: "Base, 15 Feb 2026", does: "The LRT feed prints $1.12 for a $3,000 asset.", expect: "Liquidations and borrowing of LRT pause. A liquidation then reverts." },
  { id: "wick", title: "Single-venue wick", when: "USDe on Binance, 10 Oct 2025", does: "YUSD wicks to $0.73 on one pool only.", expect: "No veto. A Checked event records the decision; a normal borrow goes through." },
  { id: "rearm", title: "Admin unpauses too early", when: "the guard can't be disarmed", does: "The wrsETH print, then the admin lifts the borrow pause while the print is still bad.", expect: "The unpause itself triggers a fresh judgment, and the market is paused again." },
];

async function post<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(d.error ?? `HTTP ${r.status}`), { data: d, status: r.status });
  return d as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function traceUntil(origin: string, m: Marks, wantVetoes: boolean, onChecked: (c: Checked) => void, timeoutMs = 60_000) {
  const t0 = Date.now();
  let checked: Checked | null = null;
  while (Date.now() - t0 < timeoutMs) {
    const q = new URLSearchParams({ origin, lasna: m.lasna, base: m.base, uni: m.uni });
    const r = await fetch(`/api/trace?${q}`, { cache: "no-store" });
    if (r.ok) {
      const d = (await r.json()) as { checked: Checked | null; vetoes: Hop[] };
      if (d.checked && !checked) {
        checked = d.checked;
        onChecked(d.checked);
      }
      if (checked && (!checked.fired || !wantVetoes)) return { checked, vetoes: [] as Hop[] };
      if (checked && d.vetoes.length >= 2) return { checked, vetoes: d.vetoes };
    }
    await sleep(450);
  }
  return { checked, vetoes: [] as Hop[] };
}

function Flags({ state }: { state: LiveState | null }) {
  const rows: [keyof LiveState["chains"][number]["flags"], string][] = [
    ["mintLRT", "Post LRT"],
    ["mintYUSD", "Post YUSD"],
    ["borrowUSDC", "Borrow USDC"],
    ["borrowLRT", "Borrow LRT"],
    ["seize", "Liquidate"],
  ];
  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[480px] text-sm">
        <caption className="sr-only">Pause state of each lending action on each chain, read live</caption>
        <thead>
          <tr className="border-b border-line text-left text-muted">
            <th scope="col" className="px-4 py-3 font-normal">Action</th>
            {[BASE, UNI].map((id) => (
              <th key={id} scope="col" className="px-4 py-3 font-normal">
                <span className="inline-flex items-center gap-2">
                  <Image src={chainMeta[id as keyof typeof chainMeta].logo} alt="" width={14} height={14} className="rounded-[3px]" />
                  {chainMeta[id as keyof typeof chainMeta].short}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, label]) => (
            <tr key={k} className="border-b border-line last:border-0">
              <th scope="row" className="px-4 py-3 text-left font-normal">
                {label}
              </th>
              {[BASE, UNI].map((id) => {
                const on = state?.chains.find((c) => c.chainId === id)?.flags[k];
                return (
                  <td key={id} className="px-4 py-3">
                    {on === undefined ? (
                      <span className="text-dim">...</span>
                    ) : on ? (
                      <motion.span initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="inline-flex items-center gap-1.5 font-medium text-veto">
                        <Lock size={14} aria-hidden /> paused
                      </motion.span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-muted">
                        <LockOpen size={14} aria-hidden /> open
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Activity = { hash: string; block: number; asset: number; verdict: number; rule: number; fired: boolean; oracle: number; minMarket: number; maxMarket: number; originChainId: number };

function ActivityFeed() {
  const [items, setItems] = useState<Activity[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/activity", { cache: "no-store" });
        const d = await r.json();
        if (alive && r.ok) setItems(d.items);
      } catch {}
      if (alive) setTimeout(load, 8000);
    };
    load();
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div>
      <h2 className="font-display text-xl font-semibold tracking-[-0.015em]">What Lasna decided</h2>
      <p className="mt-1 text-sm text-muted">Every evaluation emits Checked, including the ones that do nothing. Latest first, read from the chain.</p>
      <ol className="mt-4 divide-y divide-line border-y border-line">
        {items === null && <li className="py-4 text-sm text-dim">Reading Lasna...</li>}
        {items?.length === 0 && <li className="py-4 text-sm text-dim">No evaluations in the last 5,000 Lasna blocks. Run a replay.</li>}
        {items?.map((a) => (
          <li key={a.hash + a.asset} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-3 text-sm">
            <span className={`h-2 w-2 rounded-full ${a.fired ? "bg-veto" : a.verdict ? "bg-paper" : "bg-dim"}`} aria-hidden />
            <span>
              <span className="text-paper">{a.asset === 1 ? "LRT" : "YUSD"}</span>{" "}
              <span className="text-muted">
                {a.fired ? `veto: ${VERDICT[a.verdict].toLowerCase()} (${RULE[a.rule].toLowerCase()})` : a.verdict ? "already vetoed" : "no veto"}
              </span>
              <span className="tnum ml-2 font-mono text-xs text-dim">
                oracle {fmtUsd(a.oracle)} · pools {fmtUsd(a.minMarket)}
                {a.maxMarket !== a.minMarket ? `-${fmtUsd(a.maxMarket)}` : ""} · from {chainMeta[a.originChainId as 84532]?.short ?? a.originChainId}
              </span>
            </span>
            <a href={txUrl(LASNA, a.hash)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted hover:text-paper">
              #{a.block} <ArrowUpRight size={12} aria-hidden />
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

function StepRow({ s }: { s: Step }) {
  const icon =
    s.status === "done" ? <Check size={16} className="text-ok" aria-hidden /> : s.status === "live" ? <Loader2 size={16} className="animate-spin text-paper" aria-hidden /> : s.status === "bad" ? <Ban size={16} className="text-veto" aria-hidden /> : <CircleDashed size={16} className="text-dim" aria-hidden />;
  return (
    <motion.li layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} className="grid grid-cols-[20px_1fr_auto] items-start gap-3 py-3">
      <span className="mt-0.5">{icon}</span>
      <span>
        <span className={s.status === "wait" ? "text-dim" : "text-paper"}>{s.label}</span>
        {s.detail && <span className="mt-0.5 block text-sm text-muted">{s.detail}</span>}
        {s.hash && s.chainId && (
          <a href={txUrl(s.chainId, s.hash)} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-muted underline decoration-line-strong hover:text-paper">
            {chainMeta[s.chainId as keyof typeof chainMeta]?.short} {s.hash.slice(0, 10)}...{s.hash.slice(-6)} <ArrowUpRight size={12} aria-hidden />
          </a>
        )}
      </span>
      {s.ms !== undefined && <span className="tnum font-mono text-sm text-veto">+{(s.ms / 1000).toFixed(2)}s</span>}
    </motion.li>
  );
}

export function Console() {
  const { state, error, refresh } = useSystemState(2500);
  const [pick, setPick] = useState<ScenarioId>("wrseth");
  const [busy, setBusy] = useState<string | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [attempts, setAttempts] = useState<Sent[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const t0 = useRef(0);

  const upsert = useCallback((s: Step) => setSteps((xs) => (xs.some((x) => x.id === s.id) ? xs.map((x) => (x.id === s.id ? { ...x, ...s } : x)) : [...xs, s])), []);

  const reset = useCallback(async () => {
    setBusy("Putting feeds and pools back, unpausing as admin...");
    setErr(null);
    try {
      await post("/api/restore");
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [refresh]);

  const traceLeg = useCallback(
    async (prefix: string, origin: Sent, m: Marks, wantVeto: boolean) => {
      upsert({ id: `${prefix}-lasna`, label: "Lasna judges the disagreement", status: "live" });
      const r = await traceUntil(origin.hash, m, wantVeto, (c) => {
        upsert({
          id: `${prefix}-lasna`,
          label: c.fired ? `Lasna: ${VERDICT[c.verdict].toLowerCase()}, ${RULE[c.rule].toLowerCase()} rule. Veto requested on both chains.` : c.verdict ? "Lasna: still diverged, veto already in force" : "Lasna: no veto",
          status: "done",
          detail: `oracle ${fmtUsd(c.oracle)} · pools ${fmtUsd(c.minMarket)}${c.maxMarket !== c.minMarket ? ` to ${fmtUsd(c.maxMarket)}` : ""} · ${c.freshVenues} fresh pools`,
          chainId: LASNA,
          hash: c.hash,
          ms: Date.now() - t0.current,
        });
        if (c.fired) {
          upsert({ id: `${prefix}-v${BASE}`, label: "Base Sepolia guardian pauses", status: "live" });
          upsert({ id: `${prefix}-v${UNI}`, label: "Unichain Sepolia guardian pauses", status: "live" });
        }
      });
      for (const v of r.vetoes) {
        upsert({
          id: `${prefix}-v${v.chainId}`,
          label: `${chainMeta[v.chainId as 84532].name} guardian paused the market`,
          status: "done",
          detail: `+${v.blockTimestamp - origin.blockTimestamp}s between block timestamps`,
          chainId: v.chainId,
          hash: v.hash,
          ms: Date.now() - t0.current,
        });
      }
      if (!r.checked) throw new Error("Lasna did not report within 60s; the reactive contract may be out of lREACT.");
      return r;
    },
    [upsert],
  );

  const run = useCallback(async () => {
    setErr(null);
    setSteps([]);
    setAttempts([]);
    try {
      if (state && !state.calm) {
        setBusy("Resetting the markets first...");
        await post("/api/restore");
        await refresh();
      }
      setBusy("Sending the origin transaction...");
      let r: { marks: Marks; origins: Sent[] };
      try {
        r = await post("/api/run", { scenario: pick });
      } catch (e) {
        if ((e as { status?: number }).status === 409) {
          setBusy("Resetting the markets first...");
          await post("/api/restore");
          r = await post("/api/run", { scenario: pick });
        } else throw e;
      }
      t0.current = Date.now();
      setBusy("Watching Lasna and both guardians...");
      const o = r.origins[0];
      upsert({ id: "o1", label: o.label, status: "done", chainId: o.chainId, hash: o.hash, ms: 0 });
      await traceLeg("l1", o, r.marks, pick !== "wick" && pick !== "resolv");

      if (pick === "resolv" || pick === "rearm") {
        setBusy(pick === "resolv" ? "Dumping the second pool..." : "Admin lifts the pause while the print is still bad...");
        const r2 = await post<{ marks: Marks; origins: Sent[] }>("/api/run/second", { scenario: pick });
        const o2 = r2.origins[0];
        t0.current = Date.now();
        upsert({ id: "o2", label: o2.label, status: "done", chainId: o2.chainId, hash: o2.hash, ms: 0 });
        await traceLeg("l2", o2, r2.marks, true);
      }

      setBusy("The attacker tries anyway...");
      const a = await post<{ attempts: Sent[] }>("/api/attack", { scenario: pick });
      setAttempts(a.attempts);
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [pick, state, refresh, traceLeg, upsert]);

  const disabled = !!busy || state?.operator === false;
  const sc = SCENARIOS.find((s) => s.id === pick)!;

  return (
    <div className="mx-auto max-w-[1320px] px-5 pb-24 pt-10 sm:px-8">
      <h1 className="font-display text-[clamp(2.25rem,5vw,4rem)] font-bold leading-[0.98] tracking-[-0.035em]">Live console</h1>
      <p className="mt-3 max-w-[70ch] text-muted">
        Every button below sends real transactions on Base Sepolia, Unichain Sepolia and Reactive Lasna from a testnet key held by this server. Nothing on this page is simulated.
      </p>

      <div className="mt-10">
        <Witness state={state} error={error} />
      </div>

      <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.015em]">Pick an incident</h2>
          <div className="mt-4 space-y-2" role="radiogroup" aria-label="Scenario">
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={pick === s.id}
                disabled={!!busy}
                onClick={() => setPick(s.id)}
                className={`w-full rounded-xl border px-4 py-3 text-left transition-colors duration-200 disabled:opacity-60 ${
                  pick === s.id ? "border-paper bg-ink-2" : "border-line hover:border-line-strong"
                }`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{s.title}</span>
                  <span className="text-xs text-dim">{s.when}</span>
                </span>
                <span className="mt-1 block text-sm text-muted">{s.does}</span>
              </button>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">
            <span className="text-paper">Expect:</span> {sc.expect}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={run}
              disabled={disabled}
              className="inline-flex h-12 items-center gap-2 rounded-full bg-veto px-6 font-medium text-ink transition-transform duration-300 ease-out-expo hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Zap size={18} aria-hidden />} Run it on-chain
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={disabled}
              className="inline-flex h-12 items-center gap-2 rounded-full border border-line-strong px-5 text-paper transition-colors hover:border-paper disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw size={16} aria-hidden /> Reset markets
            </button>
          </div>
          {state?.operator === false && <p className="mt-3 text-sm text-veto">Replays are switched off on this deployment: the server has no operator key.</p>}
          {state && !state.calm && !busy && <p className="mt-3 text-sm text-muted">Markets are not at rest ({state.calmReasons.join("; ")}). Running will reset them first.</p>}
          <p className="tnum mt-6 font-mono text-xs text-dim">
            reactive contract {state ? `${state.reactive.balance.toFixed(2)} lREACT` : "..."} · guardians{" "}
            {state ? state.chains.map((c) => `${c.guardianBalance.toFixed(4)} ETH`).join(" / ") : "..."}
          </p>
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl font-semibold tracking-[-0.015em]">The loop</h2>
            <AnimatePresence>
              {busy && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-sm text-muted" aria-live="polite">
                  {busy}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          <ol className="mt-4 divide-y divide-line border-y border-line" aria-live="polite">
            {steps.length === 0 &&
              PLAN[pick].map((label, i) => (
                <li key={label} className="grid grid-cols-[20px_1fr] items-start gap-3 py-3 text-dim">
                  <span className="tnum mt-0.5 font-mono text-xs">{i + 1}</span>
                  <span>{label}</span>
                </li>
              ))}
            {steps.map((s) => (
              <StepRow key={s.id} s={s} />
            ))}
          </ol>
          {attempts.length > 0 && (
            <div className="mt-8">
              <h3 className="font-display text-lg font-semibold">Then the attacker tried</h3>
              <ul className="mt-3 space-y-2">
                {attempts.map((a) => (
                  <motion.li key={a.hash} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-line px-4 py-3">
                    <span className={`font-mono text-xs font-medium ${a.reverted ? "text-veto" : "text-ok"}`}>{a.reverted ? "REVERTED" : "WENT THROUGH"}</span>
                    <span>{a.label}</span>
                    {a.reverted && a.reason && <span className="font-mono text-xs text-muted">&quot;{a.reason}&quot;</span>}
                    <a href={txUrl(a.chainId, a.hash)} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 font-mono text-xs text-muted hover:text-paper">
                      {chainMeta[a.chainId as 84532].short} <ArrowUpRight size={12} aria-hidden />
                    </a>
                  </motion.li>
                ))}
              </ul>
            </div>
          )}
          {err && (
            <p role="alert" className="mt-6 rounded-xl border border-veto/50 bg-veto/10 px-4 py-3 text-sm text-paper">
              {err}
            </p>
          )}
        </div>
      </div>

      <div className="mt-16 grid gap-10 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.015em]">Lending markets, right now</h2>
          <p className="mt-1 mb-4 text-sm text-muted">Read from each Compound v2 comptroller every 2.5 seconds.</p>
          <Flags state={state} />
        </div>
        <ActivityFeed />
      </div>
    </div>
  );
}
