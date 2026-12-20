import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import type { ItemKind } from '../core/types';
import type { Undo } from '../db/actions';

export type Tab = 'hoje' | 'agenda' | 'piloto' | 'vida';

export type Overlay =
  | { type: 'capture'; kind?: ItemKind; context?: string; dump?: boolean }
  | { type: 'percebi' }
  | { type: 'ajuda'; mode?: 'travada' | 'entediada' | 'retomar' | 'arrumar' | 'recomecar' }
  | { type: 'revisao'; date: string }
  | { type: 'block'; date: string; blockId: string }
  | { type: 'priority'; date: string }
  | { type: 'water' }
  | null;

/** Páginas dentro de Minha Vida (ex.: 'financas', 'objetivos'). */
export type Page = string | null;

interface Ctx {
  tab: Tab;
  setTab: (t: Tab) => void;
  overlay: Overlay;
  open: (o: Overlay) => void;
  close: () => void;
  toast: (msg: string, undo?: Undo) => void;
  run: (fn: () => Promise<Undo | void>, msg?: string) => Promise<void>;
  page: Page;
  goPage: (p: Page) => void;
}

const UICtx = createContext<Ctx>(null as unknown as Ctx);
export const useUI = () => useContext(UICtx);

export function UIProvider({ children, tab, setTab, page, setPage }: { children: ReactNode; tab: Tab; setTab: (t: Tab) => void; page: Page; setPage: (p: Page) => void }) {
  const [overlay, setOverlay] = useState<Overlay>(null);
  const goPage = useCallback(
    (p: Page) => {
      setPage(p);
      if (p) setTab('vida');
      window.scrollTo(0, 0);
    },
    [setPage, setTab],
  );
  const [t, setT] = useState<{ msg: string; undo?: Undo; id: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const toast = useCallback((msg: string, undo?: Undo) => {
    window.clearTimeout(timer.current);
    const id = Date.now();
    setT({ msg, undo, id });
    timer.current = window.setTimeout(() => setT((cur) => (cur?.id === id ? null : cur)), undo ? 5000 : 2800);
  }, []);

  const run = useCallback(
    async (fn: () => Promise<Undo | void>, msg?: string) => {
      try {
        const u = await fn();
        if (msg) toast(msg, u || undefined);
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Algo deu errado. Nada foi perdido.');
      }
    },
    [toast],
  );

  return (
    <UICtx.Provider value={{ tab, setTab, overlay, open: setOverlay, close: () => setOverlay(null), toast, run, page, goPage }}>
      {children}
      {t && (
        <div className="toast" role="status">
          <span>{t.msg}</span>
          {t.undo && (
            <button
              onClick={async () => {
                const u = t.undo!;
                setT(null);
                await u();
              }}
            >
              Desfazer
            </button>
          )}
        </div>
      )}
    </UICtx.Provider>
  );
}
