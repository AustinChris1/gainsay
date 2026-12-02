"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

export type TocItem = { id: string; label: string; group: string };

/** Left navigation and right "on this page" rail, both following the section in view. */
export function DocsNav({ items }: { items: TocItem[] }) {
  const active = useActive(items.map((i) => i.id));
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <nav aria-label="Documentation" className="text-sm">
      {groups.map((g) => (
        <div key={g} className="mb-6">
          <p className="mb-2 px-3 text-xs font-medium uppercase tracking-[0.08em] text-dim">{g}</p>
          <ul className="space-y-0.5">
            {items
              .filter((i) => i.group === g)
              .map((i) => (
                <li key={i.id}>
                  <a
                    href={`#${i.id}`}
                    aria-current={active === i.id ? "location" : undefined}
                    className={`block rounded-lg px-3 py-1.5 transition-colors ${active === i.id ? "bg-ink-3 text-paper" : "text-muted hover:text-paper"}`}
                  >
                    {i.label}
                  </a>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function OnThisPage({ items }: { items: TocItem[] }) {
  const active = useActive(items.map((i) => i.id));
  return (
    <nav aria-label="On this page" className="text-sm">
      <p className="mb-3 text-xs font-medium uppercase tracking-[0.08em] text-dim">On this page</p>
      <ul className="space-y-1.5 border-l border-line">
        {items.map((i) => (
          <li key={i.id}>
            <a href={`#${i.id}`} className={`-ml-px block border-l py-0.5 pl-3 transition-colors ${active === i.id ? "border-veto text-paper" : "border-transparent text-muted hover:text-paper"}`}>
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function useActive(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-80px 0px -70% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [ids]);
  return active;
}

/** A code block with a copy button. */
export function Code({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="group relative my-5 overflow-hidden rounded-xl border border-line bg-ink-2">
      <div className="flex items-center justify-between border-b border-line px-4 py-2">
        <span className="font-mono text-[11px] text-dim">{lang}</span>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-paper"
          aria-label="Copy code"
        >
          {copied ? <Check size={13} className="text-ok" aria-hidden /> : <Copy size={13} aria-hidden />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-paper/90">
        <code>{code}</code>
      </pre>
    </div>
  );
}
