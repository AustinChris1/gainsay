"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Ban, Check, Info, X } from "lucide-react";
import { chainMeta, txUrl } from "@/lib/config";

type Tone = "ok" | "veto" | "info";
type Toast = { id: number; title: string; body?: string; chainId?: number; hash?: string; tone: Tone };
type Push = (t: Omit<Toast, "id">) => void;

const Ctx = createContext<Push>(() => {});
export const useToast = () => useContext(Ctx);

/** Transaction toasts, bottom right, each with its explorer link. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback<Push>((t) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-3), { ...t, id }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 9000);
  }, []);
  const icon = { ok: <Check size={16} className="text-ok" />, veto: <Ban size={16} className="text-veto" />, info: <Info size={16} className="text-muted" /> };
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto rounded-xl border border-line-strong bg-ink-2/95 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.5)] backdrop-blur"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5" aria-hidden>
                  {icon[t.tone]}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-paper">{t.title}</p>
                  {t.body && <p className="mt-0.5 text-xs text-muted">{t.body}</p>}
                  {t.hash && t.chainId && (
                    <a href={txUrl(t.chainId, t.hash)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-muted underline decoration-line-strong hover:text-paper">
                      {chainMeta[t.chainId as keyof typeof chainMeta]?.short} {t.hash.slice(0, 10)}... <ArrowUpRight size={11} aria-hidden />
                    </a>
                  )}
                </div>
                <button type="button" aria-label="Dismiss" onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))} className="rounded p-1 text-dim hover:text-paper">
                  <X size={14} />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}
