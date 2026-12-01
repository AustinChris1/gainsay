"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Ban, Check, CircleDashed, Loader2, RotateCcw, Zap } from "lucide-react";
import { BASE, LASNA, RULE, UNI, VERDICT, chainMeta, txUrl, type ScenarioId } from "@/lib/config";
import { fmtUsd } from "@/lib/price";
import { useSystemState } from "@/hooks/useSystemState";
import { AppBar } from "./dapp/AppBar";
import { MarketsTable } from "./dapp/MarketsTable";
import { ToastProvider, useToast } from "./dapp/Toasts";
import { TryIt } from "./dapp/TryIt";
import { WalletProvider } from "./dapp/Wallet";
import { Spine } from "./Witness";

type Marks = { lasna: string; base: string; uni: string };
type Sent = { chainId: number; hash: string; blockTimestamp: number; reverted: boolean; label: string; reason?: string };
type Hop = { chainId: number; hash: string; blockTimestamp: number };
type Checked = Hop & { verdict: number; rule: number; fired: boolean; oracle: number; minMarket: number; maxMarket: number; freshVenues: number };
type Step = { id: string; label: string; status: "wait" | "live" | "done" | "bad"; detail?: string; chainId?: number; hash?: string; ms?: number };

const SCENARIOS: { id: ScenarioId; title: string; when: string; does: string; expect: string }[] = [
  { id: "wrseth", title: "Moonwell wrsETH", when: "Base · 4 Nov 2025", does: "The LRT feed prints 1,649,934x the market.", expect: "Gross rule. Borrowing and new LRT collateral pause on both chains." },
  { id: "resolv", title: "Resolv wstUSR", when: "22 Mar 2026", does: "YUSD dumps to $0.63 on Base, then on Unichain. The oracle keeps $1.13.", expect: "The first pool alone does nothing. The second makes it a depeg: peg rule." },
  { id: "cbeth", title: "Moonwell cbETH", when: "Base · 15 Feb 2026", does: "The LRT feed prints $1.12 for a $3,000 asset.", expect: "Liquidations and LRT borrowing pause. A liquidation then reverts." },
  { id: "wick", title: "Single-venue wick", when: "USDe on Binance · 10 Oct 2025", does: "YUSD wicks to $0.73 on one pool only.", expect: "No veto. A Checked event records the decision; a normal borrow goes through." },
  { id: "rearm", title: "Admin unpauses too early", when: "the guard can't be disarmed", does: "The wrsETH print, then the admin lifts the borrow pause while the print is still bad.", expect: "The unpause itself makes Lasna judge again, and the market pauses again." },
];

const PLAN: Record<ScenarioId, string[]> = {
  wrseth: ["Bad print on the Base feed", "Lasna judges: gross rule", "Base guardian pauses", "Unichain guardian pauses", "Attacker borrows: should revert"],
  resolv: ["Base pool dumps to $0.63", "Lasna: one pool is not enough, no veto", "Unichain pool dumps too", "Lasna judges: peg rule", "Both guardians pause", "Attacker posts YUSD: should revert"],
  cbeth: ["Feed prints $1.12 for LRT", "Lasna judges: gross rule, oracle below market", "Both guardians pause liquidations and LRT borrowing", "Liquidator tries: should revert"],
  wick: ["One pool wicks to $0.73", "Lasna judges: no veto, Checked recorded", "An ordinary borrow: should go through"],
  rearm: ["Bad print, both chains pause", "Admin lifts the borrow pause, print still bad", "The unpause makes Lasna judge again", "Both guardians pause again", "Borrow right after the unpause: should revert"],
};

class HttpError extends Error {
  constructor(message: string, readonly status: number, readonly data: Record<string, unknown>) {
    super(message);
  }
}

async function post<T>(url: string, body?: unknown, token?: string): Promise<T> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "x-run-token": token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json();
  if (!r.ok) throw new HttpError(d.error ?? `HTTP ${r.status}`, r.status, d);
  return d as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function traceUntil(origin: string, m: Marks, wantVetoes: boolean, onChecked: (c: Checked) => void, timeoutMs = 75_000) {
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
    <div id="activity" className="scroll-mt-20 rounded-2xl border border-line bg-ink-2">
      <div className="border-b border-line px-5 py-4">
        <h2 className="font-display text-lg font-semibold tracking-[-0.015em]">What Lasna decided</h2>
        <p className="text-xs text-muted">Every evaluation emits Checked, including the ones that do nothing. Latest first, from the chain.</p>
      </div>
      <ol className="divide-y divide-line">
        {items === null && <li className="px-5 py-4 text-sm text-dim">Reading Lasna...</li>}
        {items?.length === 0 && <li className="px-5 py-4 text-sm text-dim">No evaluations in the last 5,000 Lasna blocks. Run a replay.</li>}
        {items?.map((a) => (
          <li key={a.hash + a.asset} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 px-5 py-3 text-sm">
            <span className={`h-2 w-2 rounded-full ${a.fired ? "bg-veto" : a.verdict ? "bg-paper" : "bg-dim"}`} aria-hidden />
            <span className="min-w-0">
              <span className="text-paper">{a.asset === 1 ? "LRT" : "YUSD"}</span>{" "}
              <span className={a.fired ? "text-veto" : "text-muted"}>{a.fired ? `veto: ${VERDICT[a.verdict].toLowerCase()} (${RULE[a.rule].toLowerCase()})` : a.verdict ? "already vetoed" : "no veto"}</span>
              <span className="tnum block truncate font-mono text-xs text-dim">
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
    <motion.li layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} className="grid grid-cols-[20px_1fr_auto] items-start gap-3 px-5 py-3">
      <span className="mt-0.5">{icon}</span>
      <span className="min-w-0">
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

function ConsoleInner() {
  const { state, refresh } = useSystemState(2500);
  const toast = useToast();
  const [pick, setPick] = useState<ScenarioId>("wrseth");
  const [busy, setBusy] = useState<string | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [attempts, setAttempts] = useState<Sent[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const t0 = useRef(0);
  const token = useRef<string | undefined>(undefined);

  const upsert = useCallback((s: Step) => setSteps((xs) => (xs.some((x) => x.id === s.id) ? xs.map((x) => (x.id === s.id ? { ...x, ...s } : x)) : [...xs, s])), []);

  /** Returns false when another visitor's replay is still live. */
  const reset = useCallback(async () => {
    setBusy("Putting feeds and pools back, unpausing as admin...");
    setErr(null);
    try {
      const r = await post<{ sent: Sent[] }>("/api/restore", undefined, token.current);
      if (r.sent.length) toast({ title: "Markets reset", body: `${r.sent.length} admin transactions`, tone: "info" });
      await refresh();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(null);
    }
  }, [refresh, toast]);

  const traceLeg = useCallback(
    async (prefix: string, origin: Sent, m: Marks, wantVeto: boolean) => {
      upsert({ id: `${prefix}-lasna`, label: "Lasna judges the disagreement", status: "live" });
      const r = await traceUntil(origin.hash, m, wantVeto, (c) => {
        upsert({
          id: `${prefix}-lasna`,
          label: c.fired ? `Lasna: ${VERDICT[c.verdict].toLowerCase()}, ${RULE[c.rule].toLowerCase()} rule. Veto sent to both chains.` : c.verdict ? "Lasna: still diverged, veto already in force" : "Lasna: no veto",
          status: "done",
          detail: `oracle ${fmtUsd(c.oracle)} · pools ${fmtUsd(c.minMarket)}${c.maxMarket !== c.minMarket ? ` to ${fmtUsd(c.maxMarket)}` : ""} · ${c.freshVenues} fresh pools`,
          chainId: LASNA,
          hash: c.hash,
          ms: Date.now() - t0.current,
        });
        toast({ title: c.fired ? "Lasna: veto" : "Lasna: no veto", body: c.fired ? `${VERDICT[c.verdict]}, ${RULE[c.rule].toLowerCase()} rule` : `${c.freshVenues} fresh pools; the witnesses do not disagree enough to veto`, chainId: LASNA, hash: c.hash, tone: c.fired ? "veto" : "info" });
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
        toast({ title: `${chainMeta[v.chainId as 84532].short}: market paused`, chainId: v.chainId, hash: v.hash, tone: "veto" });
      }
      if (!r.checked) throw new Error("Lasna did not report within 75 s. It occasionally stalls; reset and run again.");
      return r;
    },
    [upsert, toast],
  );

  const run = useCallback(async () => {
    setErr(null);
    setSteps([]);
    setAttempts([]);
    try {
      setBusy("Sending the origin transaction...");
      let r: { marks: Marks; origins: Sent[]; token: string };
      try {
        r = await post("/api/run", { scenario: pick });
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          if (!(await reset())) return;
          setBusy("Sending the origin transaction...");
          r = await post("/api/run", { scenario: pick });
        } else throw e;
      }
      token.current = r.token;
      t0.current = Date.now();
      setBusy("Watching Lasna and both guardians...");
      const o = r.origins[0];
      upsert({ id: "o1", label: o.label, status: "done", chainId: o.chainId, hash: o.hash, ms: 0 });
      toast({ title: "Origin transaction mined", body: o.label, chainId: o.chainId, hash: o.hash, tone: "info" });
      await traceLeg("l1", o, r.marks, pick !== "wick" && pick !== "resolv");

      if (pick === "resolv" || pick === "rearm") {
        setBusy(pick === "resolv" ? "Dumping the second pool..." : "Admin lifts the pause while the print is still bad...");
        const r2 = await post<{ marks: Marks; origins: Sent[] }>("/api/run/second", { scenario: pick }, token.current);
        const o2 = r2.origins[0];
        t0.current = Date.now();
        upsert({ id: "o2", label: o2.label, status: "done", chainId: o2.chainId, hash: o2.hash, ms: 0 });
        toast({ title: "Second transaction mined", body: o2.label, chainId: o2.chainId, hash: o2.hash, tone: "info" });
        await traceLeg("l2", o2, r2.marks, true);
      }

      setBusy("The attacker tries anyway...");
      const a = await post<{ attempts: Sent[] }>("/api/attack", { scenario: pick }, token.current);
      setAttempts(a.attempts);
      for (const x of a.attempts) toast({ title: x.reverted ? "Attack reverted" : "Went through", body: x.reverted && x.reason ? `${x.label}: "${x.reason}"` : x.label, chainId: x.chainId, hash: x.hash, tone: x.reverted ? "veto" : "ok" });
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [pick, refresh, reset, traceLeg, upsert, toast]);

  const veto = !!state?.chains.some((c) => Object.values(c.flags).some(Boolean));
  const disabled = !!busy || state?.operator === false;
  const sc = SCENARIOS.find((s) => s.id === pick)!;

  return (
    <>
      <AppBar state={state} />
      <main className="mx-auto max-w-[1440px] px-4 pb-24 pt-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-ink-2 px-5 py-4">
          <div className="flex items-center gap-4">
            <Spine veto={veto} className="h-10" />
            <div>
              <p className="font-display text-lg font-semibold tracking-[-0.015em]">{veto ? "Veto in force" : "Markets at rest"}</p>
              <p className="text-xs text-muted">{veto ? "A market on Base or Unichain is paused right now." : "The oracle and the pools agree on both chains."}</p>
            </div>
          </div>
          <dl className="tnum flex flex-wrap gap-x-8 gap-y-2 font-mono text-xs">
            <div>
              <dt className="text-dim">Reactive contract</dt>
              <dd className="text-paper">{state ? `${state.reactive.balance.toFixed(2)} lREACT` : "..."}</dd>
            </div>
            {state?.chains.map((c) => (
              <div key={c.chainId}>
                <dt className="text-dim">Guardian, {chainMeta[c.chainId as 84532].short}</dt>
                <dd className="text-paper">{c.guardianBalance.toFixed(4)} ETH</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,8fr)_minmax(340px,4fr)]">
          <div className="min-w-0 space-y-6">
            <div id="markets" className="scroll-mt-20">
              <MarketsTable state={state} />
            </div>

            <div className="rounded-2xl border border-line bg-ink-2">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                <h2 className="font-display text-lg font-semibold tracking-[-0.015em]">The loop</h2>
                <AnimatePresence>
                  {busy && (
                    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-sm text-muted" aria-live="polite">
                      {busy}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
              <ol className="divide-y divide-line" aria-live="polite">
                {steps.length === 0 &&
                  PLAN[pick].map((label, i) => (
                    <li key={label} className="grid grid-cols-[20px_1fr] items-start gap-3 px-5 py-3 text-dim">
                      <span className="tnum mt-0.5 font-mono text-xs">{i + 1}</span>
                      <span>{label}</span>
                    </li>
                  ))}
                {steps.map((s) => (
                  <StepRow key={s.id} s={s} />
                ))}
              </ol>
              {attempts.length > 0 && (
                <div className="border-t border-line px-5 py-4">
                  <h3 className="font-display font-semibold">Then the attacker tried</h3>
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
                <p role="alert" className="mx-5 mb-5 rounded-xl border border-veto/50 bg-veto/10 px-4 py-3 text-sm text-paper">
                  {err}
                </p>
              )}
            </div>
          </div>

          <aside className="space-y-6">
            <div id="replay" className="scroll-mt-20 rounded-2xl border border-line bg-ink-2 p-5">
              <h2 className="font-display text-lg font-semibold tracking-[-0.015em]">Replay an incident</h2>
              <p className="mt-1 text-xs text-muted">Real transactions on Base Sepolia, Unichain Sepolia and Reactive Lasna from a testnet key held by this server. Nothing is simulated.</p>
              <div className="mt-4 space-y-2" role="radiogroup" aria-label="Incident">
                {SCENARIOS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={pick === s.id}
                    disabled={!!busy}
                    onClick={() => setPick(s.id)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors duration-200 disabled:opacity-60 ${pick === s.id ? "border-paper bg-ink-3" : "border-line hover:border-line-strong"}`}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium">{s.title}</span>
                      <span className="text-[11px] text-dim">{s.when}</span>
                    </span>
                    {pick === s.id && <span className="mt-1 block text-xs text-muted">{s.does}</span>}
                  </button>
                ))}
              </div>
              <p className="mt-4 rounded-xl bg-ink-3 px-3.5 py-2.5 text-xs text-muted">
                <span className="text-paper">Expect:</span> {sc.expect}
              </p>
              <button
                type="button"
                onClick={run}
                disabled={disabled}
                className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-veto font-medium text-ink transition-transform duration-300 ease-out-expo hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Zap size={18} aria-hidden />} Run it on-chain
              </button>
              <button
                type="button"
                onClick={reset}
                disabled={disabled}
                className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line-strong text-sm text-paper transition-colors hover:border-paper disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw size={15} aria-hidden /> Reset markets
              </button>
              {state?.operator === false && <p className="mt-3 text-xs text-veto">Replays are switched off on this deployment: the server has no operator key.</p>}
              {state && !state.calm && !busy && <p className="mt-3 text-xs text-muted">Not at rest: {state.calmReasons.join("; ")}.</p>}
            </div>
            <div id="wallet" className="scroll-mt-20">
              <TryIt />
            </div>
          </aside>
        </div>

        <div className="mt-6">
          <ActivityFeed />
        </div>
      </main>
    </>
  );
}

export function Console() {
  return (
    <WalletProvider>
      <ToastProvider>
        <ConsoleInner />
      </ToastProvider>
    </WalletProvider>
  );
}
