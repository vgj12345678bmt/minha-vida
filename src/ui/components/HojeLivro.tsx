import { StudyNow } from './Study';
// Hoje no visual "Livro com carimbo": o dia dividido em Manhã, Tarde, Noite e Não cabe.
// Os cartões das partes do dia são o relógio: começam cheios da cor e esvaziam da direita para a esquerda.
// Toda atividade é o mesmo cartão branco; a de agora só ganha cor depois de "Comecei".
// Abrir e fechar: o título nunca muda de tamanho nem de lugar; o conteúdo abre embaixo.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { fromMin, t12 } from '../../core/dates';
import type { Jar, JarLayer } from '../../core/jar';
import type { DayPlan, PlanBlock } from '../../core/types';
import { splitTitle } from '../../core/study';
import { db } from '../../db/db';
import { dur } from './TimeJar';

export type PartKey = 'manha' | 'tarde' | 'noite' | 'naocabe';
export const PARTS: { key: PartKey; name: string; range: string; from: number; to: number }[] = [
  { key: 'manha', name: 'Manhã', range: '6 ao meio-dia', from: 360, to: 720 },
  { key: 'tarde', name: 'Tarde', range: 'meio-dia às 6', from: 720, to: 1080 },
  { key: 'noite', name: 'Noite', range: '6 à meia-noite', from: 1080, to: 1440 },
  { key: 'naocabe', name: 'Não cabe', range: 'meia-noite às 6', from: 1440, to: 1800 },
];

/** Em que parte do dia cai um minuto do dia (antes das 6 conta como manhã). */
export function partOf(min: number): PartKey {
  if (min >= 1440) return 'naocabe';
  if (min >= 1080) return 'noite';
  if (min >= 720) return 'tarde';
  return 'manha';
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
};

/** Abre de 0 à altura inteira (~0,3 s) e recolhe do mesmo jeito; o que está acima não se move. */
export function Collapse({ open, children, id }: { open: boolean; children: ReactNode; id?: string }) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) setMounted(true);
    else { const t = setTimeout(() => setMounted(false), 320); return () => clearTimeout(t); }
  }, [open]);
  return (
    <div className={`clp${open ? ' on' : ''}`} id={id} aria-hidden={!open}>
      <div className="clp-in">{(open || mounted) && children}</div>
    </div>
  );
}

export interface HojeActions {
  start: (b: PlanBlock) => void;
  finish: (b: PlanBlock) => void;
  doseTaken: (l: JarLayer) => void;
  doNow: (b: PlanBlock) => void;
  doLater: (b: PlanBlock) => void;
  otherDay: (b: PlanBlock) => void;
  minutes: (b: PlanBlock, delta: number) => void;
  register: (b: PlanBlock) => void;
  more: (b: PlanBlock) => void;
  undoDone: (b: PlanBlock) => void;
  montar: () => void;
  passOn: () => void;
  reorderTo: (blockId: string, part: PartKey, beforeId: string | null) => void;
}

export function HojeLivro({ plan, jar, runningLeftMs, empty, act, onDragging }: {
  plan: DayPlan; jar: Jar; now: number; runningLeftMs?: number; empty: boolean; act: HojeActions; onDragging?: (on: boolean) => void;
}) {
  const nowMin = jar.nowMin;
  const curPart = partOf(Math.max(nowMin, 360));
  const [open, setOpen] = useState<Record<PartKey, boolean>>(() => { const wide = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1100px)').matches; return { manha: !!wide, tarde: !!wide, noite: !!wide, naocabe: !!wide, [curPart]: true }; });
  const [sel, setSel] = useState<string | null>(null);
  const studyIds = useMemo(() => plan.blocks.map((b) => b.studyId).filter(Boolean) as string[], [plan]);
  const studies = useLiveQuery(() => db.studyItems.bulkGet(studyIds), [studyIds.join()], []);
  const subject = (b?: PlanBlock) => {
    if (!b?.studyId) return undefined;
    const it = studies.find((x) => x?.id === b.studyId);
    if (!it) return undefined;
    // caso do cronograma curto: só o nome no dia (os subtópicos ficam ao abrir); entrega do projeto: o grupo
    if (it.noReflow) return it.topicos?.length ? `${it.topicos.length} subtópicos` : undefined;
    if (it.kind === 'projeto' && it.group) return it.group;
    return splitTitle(it.title).subject ?? it.note ?? (it.topicos?.length ? it.topicos.join(' · ') : undefined);
  };

  // arrastar: segurar ~0,4 s; toque curto e rolagem não arrastam
  const [drag, setDrag] = useState<{ id: string; y: number; x: number; part: PartKey; before: string | null } | null>(null);
  const hold = useRef<{ t: number; id: string; x: number; y: number } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  useEffect(() => { onDragging?.(!!drag); }, [!!drag]); // eslint-disable-line react-hooks/exhaustive-deps

  const layersBy = (k: PartKey) => jar.layers.filter((l) => (l.over || l.begin >= 1440 ? 'naocabe' : partOf(l.begin)) === k);
  const doneBy = (k: PartKey) => plan.blocks.filter((b) => b.status === 'done' && b.category !== 'sono' && k !== 'naocabe' && partOf(dayMinOf(b.start)) === k)
    .sort((a, b) => dayMinOf(a.start) - dayMinOf(b.start));
  const openPart = (drag ? drag.part : null);

  const onDown = (e: React.PointerEvent, l: JarLayer) => {
    if (!l.block || l.dose || l.running || l.block.kind === 'fixed') return;
    const id = l.block.id;
    const p = { t: window.setTimeout(() => {
      hold.current = null;
      try { navigator.vibrate?.(15); } catch { /* */ }
      setSel(null);
      setDrag({ id, x: e.clientX, y: e.clientY, part: l.over || l.begin >= 1440 ? 'naocabe' : partOf(l.begin), before: null });
    }, 420), id, x: e.clientX, y: e.clientY };
    hold.current = p;
  };
  const cancelHold = (e?: React.PointerEvent) => {
    const h = hold.current;
    if (!h) return;
    if (e && Math.hypot(e.clientX - h.x, e.clientY - h.y) < 8) return;
    clearTimeout(h.t);
    hold.current = null;
  };
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      e.preventDefault();
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const partEl = el?.closest('[data-part]') as HTMLElement | null;
      const card = el?.closest('[data-bid]') as HTMLElement | null;
      const d = dragRef.current!;
      let part = d.part, before = d.before;
      if (partEl) part = partEl.dataset.part as PartKey;
      if (card && card.dataset.bid !== d.id) {
        const r = card.getBoundingClientRect();
        before = e.clientY < r.top + r.height / 2 ? card.dataset.bid! : (card.nextElementSibling as HTMLElement | null)?.closest('[data-bid]')?.getAttribute('data-bid') ?? null;
      } else if (partEl && !card) before = null;
      setDrag({ ...d, x: e.clientX, y: e.clientY, part, before });
      const s = document.scrollingElement;
      if (s) { if (e.clientY < 90) s.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 140) s.scrollBy(0, 12); }
    };
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (d) act.reorderTo(d.id, d.part, d.before);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', () => setDrag(null));
    const stop = (e: TouchEvent) => e.preventDefault();
    window.addEventListener('touchmove', stop, { passive: false });
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('touchmove', stop); };
  }, [!!drag]); // eslint-disable-line react-hooks/exhaustive-deps

  const card = (l: JarLayer, part: PartKey) => {
    const b = l.block;
    const isCur = l === jar.current;
    const running = l.running;
    const open1 = sel === l.key;
    const sub = subject(b);
    const time = l.dose ? l.dose.time : fromMin(l.begin);
    const right = running ? (l.duration <= 0 ? clock(Math.abs(runningLeftMs ?? 0)) : runningLeftMs !== undefined && jar.overrunMs === 0 ? clock(runningLeftMs) : `+${clock(jar.overrunMs)}`) : dur(l.duration);
    const fill = running ? Math.max(0, Math.min(1, (runningLeftMs ?? 0) / Math.max(1, l.duration * 60000))) : 0;
    const name = b ? b.title.replace(/^(.+ · Aula \d+) · (.+)$/, '$1 · $2') : l.title;
    const enrolando = isCur && !running && jar.enrolandoMs > 0;
    const dragging = drag?.id === b?.id;
    return (
      <div key={l.key} className={`acw${dragging ? ' dragging' : ''}`} data-bid={b?.id}>
        <div className={`ac${isCur ? ' cur' : ''}${running ? ' run' : ''}${l.dose ? ' dose' : ''}${part === 'naocabe' ? ' off' : ''}`}>
          <button className="acb" style={running ? { ['--fill' as string]: `${fill * 100}%`, ['--pc' as string]: `var(--p-${partOf(Math.max(360, nowMin))})` } : undefined}
            onPointerDown={(e) => onDown(e, l)} onPointerMove={cancelHold} onPointerUp={() => cancelHold()} onPointerLeave={() => cancelHold()}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => { if (drag) return; if (l.dose) { act.doseTaken(l); return; } setSel(open1 ? null : l.key); }}
            aria-expanded={l.dose ? undefined : open1}>
            <span className="ach">{t12h(time)}</span>
            <span className="acn">
              <span className="nm">{l.dose ? `Remédio: ${l.dose.names.join(', ')}` : name}</span>
              {sub && <span className="sj">{sub}</span>}
              {enrolando && <span className="enr" role="timer">Enrolando {clock(jar.enrolandoMs)}</span>}
              {running && jar.overrunMs > 0 && <span className="enr" role="timer">Passou do previsto</span>}
            </span>
            <span className="acm">{right}</span>
          </button>
          {isCur && b && !l.dose && part !== 'naocabe' && (
            <div className="acside">
              {running ? (
                <button className="go" onClick={() => act.finish(b)}>Terminei</button>
              ) : (
                <>
                  <button className="go" onClick={() => act.start(b)}>Comecei</button>
                  <button className="go2" onClick={() => act.finish(b)}>Já fiz</button>
                </>
              )}
            </div>
          )}
          {l.dose && part !== 'naocabe' && (
            <div className="acside"><button className="go2" aria-label={`Tomei ${l.dose.names.join(', ')}`} onClick={() => act.doseTaken(l)}>Tomei</button></div>
          )}
        </div>
        {b && !l.dose && (
          <Collapse open={open1}>
            <div className="acop">
              {!isCur && part !== 'naocabe' && <button className="li" onClick={() => { setSel(null); act.doNow(b); }}>Fazer agora</button>}
              {isCur && !running && <button className="li" onClick={() => { setSel(null); act.doLater(b); }}>Fazer depois</button>}
              {!isCur && <button className="li" onClick={() => { setSel(null); act.finish(b); }}>Já fiz</button>}
              {running && <button className="li" onClick={() => { setSel(null); act.register(b); }}>Registrar o tempo</button>}
              <button className="li" onClick={() => { setSel(null); act.otherDay(b); }}>Outro dia</button>
              <span className="pm">
                <button aria-label="Menos 5 minutos" onClick={() => act.minutes(b, -5)}>−5</button>
                <b>{dur(b.duration) || 'sem tempo'}</b>
                <button aria-label="Mais 5 minutos" onClick={() => act.minutes(b, +5)}>+5</button>
              </span>
              {b.studyId && !running && <StudyNow id={b.studyId} date={plan.date} compact />}
              <button className="li q" onClick={() => { setSel(null); act.more(b); }}>Mais</button>
              <p className="hint">Para mudar de lugar, segure e arraste.</p>
            </div>
          </Collapse>
        )}
      </div>
    );
  };

  const head = (k: PartKey) => {
    const P = PARTS.find((p) => p.key === k)!;
    // cheio até a parte começar; esvazia da direita para a esquerda; vazio (só a borda) depois
    const frac = k === 'naocabe'
      ? (nowMin < 1440 && nowMin >= 360 ? 1 : nowMin < 360 ? Math.max(0, (360 - nowMin) / 360) : Math.max(0, (1800 - nowMin) / 360))
      : nowMin < P.from ? 1 : nowMin >= P.to ? 0 : (P.to - nowMin) / (P.to - P.from);
    const ls = layersBy(k);
    const done = doneBy(k);
    const hasCur = ls.some((l) => l === jar.current);
    const en = hasCur && !jar.current?.running && jar.enrolandoMs > 0;
    const count = ls.length
      ? `${ls.length} ${ls.length === 1 ? 'atividade' : 'atividades'}`
      : done.length ? `${done.length} ${done.length === 1 ? 'feita' : 'feitas'}` : k === 'naocabe' ? 'nada' : 'livre';
    const isOpen = drag ? openPart === k : open[k];
    return { P, frac, ls, done, en, count, isOpen };
  };

  const curLayer = jar.current;
  return (
    <div className={`livro${drag ? ' arrastando' : ''}`}>
      {PARTS.map((P0) => {
        const { P, frac, ls, done, en, count, isOpen } = head(P0.key);
        const k = P.key;
        const toggle = () => { if (!drag) setOpen((o) => ({ ...o, [k]: !o[k] })); };
        const showPace = curLayer && ls.includes(curLayer) && jar.layers.length > 0;
        return (
          <section key={k} className={`bd p-${k}${isOpen ? ' ab' : ''}`} data-part={k}>
            <button className="tt" onClick={toggle} aria-expanded={isOpen} style={{ ['--fr' as string]: `${frac * 100}%` }}>
              <b>{P.name}</b>
              <small>{P.range}</small>
              <span className={en && !isOpen ? 'en' : ''}>{en && !isOpen ? `Enrolando ${clock(jar.enrolandoMs)}` : count}</span>
            </button>
            <Collapse open={isOpen}>
              <div className="ct">
                {k === curPart && empty && (
                  <div className="vazio">
                    <p className="vz1">O dia ainda é seu.</p>
                    <p className="vz2">Nada entra sozinho. Você monta em 6 passos, e o plano de estudos só dá sugestões.</p>
                    <button className="go wide" onClick={act.montar}>Montar meu dia</button>
                  </div>
                )}
                {ls.map((l) => card(l, k))}
                {drag && openPart === k && !ls.length && <div className="dropzone">Soltar aqui</div>}
                {showPace && <p className="pace">Acaba às {t12(jar.finishAt)}{jar.atrasoMs >= 60000 ? ` · Atraso ${dur(Math.round(jar.atrasoMs / 60000))}` : ''}</p>}
                {k === 'naocabe' && ls.length > 0 && <button className="li strong" onClick={act.passOn}>Passar para outros dias</button>}
                {k === curPart && !empty && <button className="li strong" onClick={act.montar}>Acrescentar ou mudar o dia</button>}
                {done.map((b) => (
                  <button key={b.id} className="dn" onClick={() => act.undoDone(b)} aria-label={`${b.title}, feito. Tocar para desmarcar`}>
                    <span className="ck" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6.2l2.3 2.3L9.5 3.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                    <span className="nm">{b.title}</span>
                  </button>
                ))}
                {!ls.length && !done.length && !(k === curPart && empty) && !drag && <p className="quiet">{k === 'naocabe' ? 'Tudo cabe no dia.' : 'Nada aqui.'}</p>}
              </div>
            </Collapse>
          </section>
        );
      })}
      {drag && (() => {
        const l = jar.layers.find((x) => x.block?.id === drag.id);
        return l ? <div className="ghost" style={{ top: drag.y - 24 }}>{l.block?.title}</div> : null;
      })()}
    </div>
  );
}

const dayMinOf = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
/** 3:30, nunca 15:30 */
function t12h(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, '0')}`;
}
