"use client";

import Image from "next/image";
import Link from "next/link";
import { BASE, LASNA, UNI, chainMeta } from "@/lib/config";
import type { LiveState } from "@/hooks/useSystemState";
import { Wordmark } from "../Mark";
import { WalletButton } from "./Wallet";

function NetworkPill({ chainId, block, ok }: { chainId: number; block?: string; ok: boolean }) {
  const m = chainMeta[chainId as keyof typeof chainMeta];
  return (
    <span className="inline-flex h-8 items-center gap-2 rounded-full border border-line bg-ink-2 px-3 text-xs" title={`${m.name}, latest block`}>
      <Image src={m.logo} alt="" width={14} height={14} className="h-3.5 w-auto rounded-[3px]" />
      <span className="hidden text-muted lg:inline">{m.short}</span>
      <span className="tnum font-mono text-paper">{block ? `#${Number(block).toLocaleString("en-US")}` : "..."}</span>
      <span className={`h-1.5 w-1.5 rounded-full ${ok ? "animate-pulse bg-ok" : "bg-dim"}`} aria-hidden />
    </span>
  );
}

/** dApp shell: brand, sections, live network heights, wallet. */
export function AppBar({ state }: { state: LiveState | null }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="Gainsay home" className="shrink-0 rounded-md">
          <Wordmark size={24} />
        </Link>
        <nav aria-label="Console sections" className="ml-2 hidden items-center gap-1 text-sm md:flex">
          {[
            ["#markets", "Markets"],
            ["#replay", "Replay"],
            ["#wallet", "Your wallet"],
            ["#activity", "Activity"],
            ["/docs", "Docs"],
          ].map(([href, label]) => (
            <a key={href} href={href} className="rounded-full px-3 py-1.5 text-muted transition-colors hover:bg-ink-2 hover:text-paper">
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden items-center gap-2 sm:flex">
            {[BASE, UNI, LASNA].map((id) => (
              <NetworkPill key={id} chainId={id} block={state?.blocks?.[id]} ok={!!state} />
            ))}
          </div>
          <WalletButton />
        </div>
      </div>
    </header>
  );
}
