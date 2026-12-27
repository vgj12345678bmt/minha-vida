import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import type { ItemKind } from '../core/types';
import type { Undo } from '../db/actions';

export type Tab = 'hoje' | 'semana' | 'objetivos' | 'mais';
export const TABS: Tab[] = ['hoje', 'semana', 'objetivos', 'mais'];

export type Overlay =
  | { type: 'capture'; kind?: ItemKind; context?: string; dump?: boolean; money?: boolean }
  | { type: 'late'; date: string }
  | { type: 'move'; date: string; blockId: string }
  | { type: 'done'; date: string; blockId: string }
  | { type: 'ajuda'; mode?: 'travada' | 'entediada' | 'retomar' | 'arrumar' | 'recomecar' }
  | { type: 'revisao'; date: string }
  | { type: 'block'; date: string; blockId: string }
  | { type: 'priority'; date: string }
  | { type: 'water' }
  | { type: 'montar'; date: string; step?: number }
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
  /** volta para a página anterior (ou para o menu) */
  back: () => void;
  day: string | null;
  openDay: (date: string | null) => void;
}

const UICtx = createContext<Ctx>(null as unknown as Ctx);
export const useUI = () => useContext(UICtx);

export function UIProvider({ children, tab, setTab, page, setPage }: { children: ReactNode; tab: Tab; setTab: (t: Tab) => void; page: Page; setPage: (p: Page) => void }) {
  const [overlay, setOverlay] = useState<Overlay>(null);
  // pilha de páginas: "Voltar" retorna para onde você estava (ex.: revisão semanal), não para o menu
  const readStack = (): string[] => {
    try {
      return JSON.parse(localStorage.getItem('mv:pageStack') ?? '[]');
    } catch {
      return [];
    }
  };
  const writeStack = (st: string[]) => localStorage.setItem('mv:pageStack', JSON.stringify(st.slice(-10)));
  const goPage = useCallback(
    (p: Page) => {
      if (p === 'objetivos') {
        setPage(null);
        setTab('objetivos');
      } else {
        if (p && page && page !== p) writeStack([...readStack(), page]);
        if (!p) writeStack([]);
        setPage(p);
        if (p) setTab('mais');
      }
      window.scrollTo(0, 0);
    },
    [setPage, setTab, page],
  );
  const back = useCallback(() => {
    const st = readStack();
    const prev = st.pop() ?? null;
    writeStack(st);
    setPage(prev);
    window.scrollTo(0, 0);
  }, [setPage]);
  const [day, setDay] = useState<string | null>(null);
  const openDay = useCallback(
    (d: string | null) => {
      setDay(d);
      setTab('semana');
      window.scrollTo(0, 0);
    },
    [setTab],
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
    <UICtx.Provider value={{ tab, setTab, overlay, open: setOverlay, close: () => setOverlay(null), toast, run, page, goPage, back, day, openDay }}>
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

/** Subtítulo que uma tela pode escolher (ex.: Semana manda o intervalo de datas). */
export function setMastheadSub(key: string, sub: string, title?: string) {
  window.dispatchEvent(new CustomEvent('mv:sub', { detail: { key, sub, title } }));
}

