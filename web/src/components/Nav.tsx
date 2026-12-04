import Link from "next/link";
import { ArrowUpRight, Radio } from "lucide-react";
import { Wordmark } from "./Mark";
import { REPO, VIDEO } from "@/lib/config";

export function Nav({ active }: { active?: "home" | "live" }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/85 backdrop-blur-md">
      <nav className="mx-auto flex h-16 max-w-[1320px] items-center justify-between px-5 sm:px-8" aria-label="Main">
        <Link href="/" aria-label="Gainsay home" className="rounded-md">
          <Wordmark size={26} />
        </Link>
        <div className="flex items-center gap-1 text-sm sm:gap-2">
          <Link
            href="/#proof"
            className="hidden rounded-full px-3 py-2 text-muted transition-colors hover:text-paper sm:inline-flex"
          >
            Proof
          </Link>
          <Link href="/docs" className="hidden rounded-full px-3 py-2 text-muted transition-colors hover:text-paper sm:inline-flex">
            Docs
          </Link>
          <a
            href={VIDEO}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1 rounded-full px-3 py-2 text-muted transition-colors hover:text-paper md:inline-flex"
          >
            Video <ArrowUpRight size={14} aria-hidden />
          </a>
          <a
            href={REPO}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1 rounded-full px-3 py-2 text-muted transition-colors hover:text-paper sm:inline-flex"
          >
            GitHub <ArrowUpRight size={14} aria-hidden />
          </a>
          <Link
            href="/live"
            aria-current={active === "live" ? "page" : undefined}
            className="group inline-flex h-10 items-center gap-2 rounded-full bg-paper px-4 font-medium text-ink transition-transform duration-300 ease-out-expo hover:-translate-y-px active:translate-y-0"
          >
            <Radio size={15} className="text-veto-deep" aria-hidden />
            Launch app
          </Link>
        </div>
      </nav>
    </header>
  );
}
