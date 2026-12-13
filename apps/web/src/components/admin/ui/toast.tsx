"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { FaCircleCheck, FaCircleExclamation } from "react-icons/fa6";

type Toast = { id: number; tone: "success" | "error"; text: string };
const ToastContext = createContext<(tone: Toast["tone"], text: string) => void>(() => undefined);

/** Short confirmations ("Saved", "Published") announced to screen readers. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((tone: Toast["tone"], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, tone, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-3 bottom-[92px] z-[70] grid justify-items-center gap-2 lg:bottom-[18px]">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-[min(420px,calc(100vw-36px))] items-center gap-2.5 rounded-full bg-primary py-2.5 pe-4 ps-2.5 text-[13.5px] font-semibold text-primary-foreground shadow-[var(--glass-shadow-pop)]">
            {t.tone === "success" ? (
              <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-[var(--tile-mint)] text-[#16175c]"><FaCircleCheck aria-hidden="true" /></span>
            ) : (
              <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-[var(--tile-coral)] text-[#8f2a1c]"><FaCircleExclamation aria-hidden="true" /></span>
            )}
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
