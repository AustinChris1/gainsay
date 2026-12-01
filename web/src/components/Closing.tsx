import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { LIMITS } from "@/lib/evidence";
import { REPO } from "@/lib/config";
import { Mark } from "./Mark";

export function Limits() {
  return (
    <section aria-labelledby="limits-h" className="paper bg-paper text-ink">
      <div className="mx-auto grid max-w-[1320px] gap-12 px-5 py-24 sm:px-8 sm:py-32 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <h2 id="limits-h" className="font-display text-[clamp(2.25rem,5vw,4.25rem)] font-bold leading-[0.98] tracking-[-0.035em] text-balance">
          What it does not do.
        </h2>
        <ul className="divide-y divide-ink/15 border-y border-ink/15">
          {LIMITS.map((l) => (
            <li key={l.title} className="py-6">
              <p className="font-display text-xl font-semibold tracking-[-0.015em]">{l.title}</p>
              <p className="mt-2 max-w-[62ch] leading-relaxed text-ink/70">{l.body}</p>
            </li>
          ))}
          <li className="py-6">
            <p className="font-display text-xl font-semibold tracking-[-0.015em]">It pauses with the levers Compound v2 has.</p>
            <p className="mt-2 max-w-[62ch] leading-relaxed text-ink/70">
              A guardian can pause mint and borrow per market and seize for the whole protocol. So an overpriced asset pauses borrowing on every market that lends against it, and an
              underpriced one pauses every liquidation until an admin lifts it. Protocols with per-collateral controls could narrow this.
            </p>
          </li>
        </ul>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto max-w-[1320px] px-5 py-24 sm:px-8">
        <div className="flex flex-col items-start justify-between gap-10 md:flex-row md:items-end">
          <div>
            <Mark size={56} />
            <p className="mt-6 max-w-[16ch] font-display text-[clamp(2rem,4.5vw,3.5rem)] font-bold leading-[0.98] tracking-[-0.035em]">Watch it veto, live.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/live"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-veto px-6 font-medium text-ink transition-transform duration-300 ease-out-expo hover:-translate-y-0.5"
            >
              Open the live console <ArrowRight size={18} aria-hidden />
            </Link>
            <a
              href={REPO}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-line-strong px-6 text-paper transition-colors hover:border-paper"
            >
              Source on GitHub <ArrowUpRight size={18} aria-hidden />
            </a>
          </div>
        </div>
        <div className="mt-20 flex flex-col gap-6 border-t border-line pt-8 text-sm text-dim md:flex-row md:items-center md:justify-between">
          <p>Built for the Reactive Omni Buildathon, Every Second Counts. Testnet only, unaudited.</p>
          <ul className="flex items-center gap-5" aria-label="Runs on">
            {[
              ["/logos/reactive-mark.svg", "Reactive Network"],
              ["/logos/base.svg", "Base"],
              ["/logos/unichain.svg", "Unichain"],
              ["/logos/compound.svg", "Compound v2"],
            ].map(([src, name]) => (
              <li key={name} className="flex items-center gap-2">
                <Image src={src} alt="" width={18} height={18} className="h-[18px] w-auto" />
                <span>{name}</span>
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span className="inline-block h-[18px] w-[18px] text-[#ff37c7]" aria-hidden>
                <Image src="/logos/uniswap.svg" alt="" width={18} height={18} className="invert" />
              </span>
              <span>Uniswap v4</span>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
