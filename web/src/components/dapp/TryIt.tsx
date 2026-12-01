"use client";

import Image from "next/image";
import { useState } from "react";
import { BaseError, ContractFunctionRevertedError, parseAbi, parseUnits, type Address } from "viem";
import { Loader2, Send, ShieldQuestion } from "lucide-react";
import { BASE, UNI, chainDep, chainMeta } from "@/lib/config";
import { useToast } from "./Toasts";
import { useWallet } from "./Wallet";

const abi = parseAbi([
  "function borrow(uint256 borrowAmount) returns (uint256)",
  "function mint(uint256 mintAmount) returns (uint256)",
  "error BorrowComptrollerRejection(uint256 errorCode)",
  "error MintComptrollerRejection(uint256 errorCode)",
  "error BorrowCashNotAvailable()",
]);

type Action = { id: "borrow" | "post"; label: string; fn: "borrow" | "mint"; target: "cUSDC" | "cLRT"; amount: bigint };
const ACTIONS: Action[] = [
  { id: "borrow", label: "Borrow 1,000 USDC", fn: "borrow", target: "cUSDC", amount: parseUnits("1000", 6) },
  { id: "post", label: "Post 1 LRT as collateral", fn: "mint", target: "cLRT", amount: parseUnits("1", 18) },
];

function explain(e: unknown): { paused: boolean; text: string } {
  let reason = "";
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    reason = r instanceof ContractFunctionRevertedError ? (r.data?.errorName ?? r.reason ?? r.shortMessage) : e.shortMessage;
  } else reason = String(e);
  if (/is paused/.test(reason)) return { paused: true, text: `Refused by the comptroller: "${reason}". Gainsay paused this market.` };
  if (/BorrowComptrollerRejection/.test(reason)) return { paused: false, text: "Market open. Refused only because your wallet has no collateral here." };
  if (/MintComptrollerRejection/.test(reason)) return { paused: false, text: "Refused by the comptroller for another reason than a pause." };
  return { paused: false, text: `Market open. It fails later because your wallet holds none of the test tokens (${reason.slice(0, 80)}).` };
}

/** A visitor's own wallet against the live markets: the comptroller checks the pause before anything else. */
export function TryIt() {
  const w = useWallet();
  const toast = useToast();
  const [chain, setChain] = useState<typeof BASE | typeof UNI>(BASE);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<Record<string, { paused: boolean; text: string } | undefined>>({});

  const target = (a: Action) => chainDep[chain][a.target] as Address;

  const check = async (a: Action) => {
    if (!w.address) return w.connect();
    setBusy(a.id);
    try {
      await w.ensureChain(chain);
      const { pub } = w.clients(chain);
      await pub.simulateContract({ address: target(a), abi, functionName: a.fn, args: [a.amount], account: w.address });
      setResult((r) => ({ ...r, [a.id]: { paused: false, text: "The call would succeed." } }));
    } catch (e) {
      setResult((r) => ({ ...r, [a.id]: explain(e) }));
    } finally {
      setBusy(null);
    }
  };

  const send = async (a: Action) => {
    if (!w.address) return w.connect();
    setBusy(`${a.id}-send`);
    try {
      await w.ensureChain(chain);
      const { wallet, pub } = w.clients(chain);
      const hash = await wallet.writeContract({ address: target(a), abi, functionName: a.fn, args: [a.amount], account: w.address, chain: wallet.chain, gas: 400_000n });
      toast({ title: "Sent from your wallet", body: a.label, chainId: chain, hash, tone: "info" });
      const r = await pub.waitForTransactionReceipt({ hash });
      toast({ title: r.status === "success" ? "It went through" : "Reverted on-chain", body: r.status === "success" ? a.label : `${a.label}: refused by the market`, chainId: chain, hash, tone: r.status === "success" ? "ok" : "veto" });
    } catch (e) {
      toast({ title: "Not sent", body: e instanceof BaseError ? e.shortMessage : String(e), tone: "info" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl border border-line bg-ink-2 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-[-0.015em]">Try it from your wallet</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Ask the market yourself. A check is a free read from your address; sending needs a little testnet ETH for gas. When Gainsay has paused a market, the comptroller refuses before
            anything else.
          </p>
        </div>
        <ShieldQuestion size={20} className="shrink-0 text-dim" aria-hidden />
      </div>

      <div className="mt-4 inline-flex rounded-full border border-line p-1" role="radiogroup" aria-label="Chain">
        {([BASE, UNI] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={chain === id}
            onClick={() => {
              setChain(id);
              setResult({});
            }}
            className={`inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm transition-colors ${chain === id ? "bg-paper text-ink" : "text-muted hover:text-paper"}`}
          >
            <Image src={chainMeta[id].logo} alt="" width={14} height={14} className="h-3.5 w-auto rounded-[3px]" />
            {chainMeta[id].short}
          </button>
        ))}
      </div>

      <ul className="mt-4 space-y-3">
        {ACTIONS.map((a) => {
          const r = result[a.id];
          return (
            <li key={a.id} className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-paper">{a.label}</span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => check(a)}
                    disabled={!!busy}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3 text-sm text-paper transition-colors hover:border-paper disabled:opacity-50"
                  >
                    {busy === a.id && <Loader2 size={14} className="animate-spin" aria-hidden />}
                    {w.address ? "Check" : "Connect to check"}
                  </button>
                  <button
                    type="button"
                    onClick={() => send(a)}
                    disabled={!!busy || !w.address}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-paper px-3 text-sm font-medium text-ink transition-opacity disabled:opacity-40"
                  >
                    {busy === `${a.id}-send` ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Send size={14} aria-hidden />} Send
                  </button>
                </span>
              </div>
              {r && <p className={`mt-2 text-xs leading-relaxed ${r.paused ? "text-veto" : "text-muted"}`}>{r.text}</p>}
            </li>
          );
        })}
      </ul>
      {!w.available && <p className="mt-3 text-xs text-dim">No browser wallet found. Install one to try this.</p>}
    </div>
  );
}
