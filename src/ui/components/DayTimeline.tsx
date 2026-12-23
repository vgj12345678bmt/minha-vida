import { useEffect, useRef, useState } from 'react';
import { dayMin, fromMin, nowDayMin, h12, t12 } from '../../core/dates';
import type { DayPlan, PlanBlock } from '../../core/types';
import * as A from '../../db/actions';
import { CAT_COLOR, CAT_SOFT } from '../colors';
import { IconLock } from '../icons';
import { useUI } from '../ui';

const PX = 1.3; // pixels por minuto (78 px por hora)
const SNAP = 5;
const LONG_PRESS = 450;
const LEFT = 46;

type Drag = { id: string; mode: 'move' | 'resize'; y0: number; s0: number; d0: number; s: number; d: number };

const lockedOf = (b: PlanBlock) => !!b.apptId || b.category === 'sono';
const movable = (b: PlanBlock) => !lockedOf(b) && (b.status === 'planned' || b.status === 'skipped');

/**
 * O dia como linha do tempo: segurar e arrastar muda o horário; puxar a borda de baixo muda a duração.
 * Só compromissos (consulta, plantão) e o sono ficam travados.
 */
export function DayTimeline({ plan, dayStartHour, now, isToday }: { plan: DayPlan; dayStartHour: number; now: number; isToday: boolean }) {
  const ui = useUI();
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const touch0 = useRef<{ x: number; y: number; id: string } | null>(null);
  const moved = useRef(false);

  const shown = plan.blocks.filter((b) => b.status !== 'skipped' && (!plan.essentialMode || b.essential || b.kind === 'fixed' || b.apptId));
  const sleep = shown.find((b) => b.category === 'sono');
  const others = shown.filter((b) => b !== sleep);
  const starts = others.map((b) => dayMin(b.start, dayStartHour));
  const ends = others.map((b) => dayMin(b.start, dayStartHour) + b.duration);
  const from = Math.floor(Math.min(...starts, 8 * 60) / 60) * 60;
  const to = Math.ceil(Math.max(...ends, sleep ? dayMin(sleep.start, dayStartHour) + 30 : 22 * 60) / 60) * 60;
  const y = (m: number) => (m - from) * PX;

  // faixas lado a lado quando duas atividades se sobrepõem
  const ordered = [...shown].sort((a, b) => dayMin(a.start, dayStartHour) - dayMin(b.start, dayStartHour));
  const lane = new Map<string, { i: number; n: number }>();
  let cluster: PlanBlock[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const laneEnds: number[] = [];
    const idx = new Map<string, number>();
    for (const b of cluster) {
      const s = dayMin(b.start, dayStartHour);
      let i = laneEnds.findIndex((e) => e <= s);
      if (i < 0) i = laneEnds.push(0) - 1;
      laneEnds[i] = s + Math.max(b.duration, 20);
      idx.set(b.id, i);
    }
    for (const b of cluster) lane.set(b.id, { i: idx.get(b.id)!, n: laneEnds.length });
    cluster = [];
  };
  for (const b of ordered) {
    const s = dayMin(b.start, dayStartHour);
    if (cluster.length && s >= clusterEnd) flush();
    cluster.push(b);
    clusterEnd = Math.max(clusterEnd, s + Math.max(b.duration, 20));
  }
  flush();

  const commit = (d: Drag) => {
    if (d.s === d.s0 && d.d === d.d0) return;
    const start = fromMin(d.s);
    ui.run(() => A.updateBlock(plan.date, d.id, { start, duration: d.d }), d.mode === 'move' ? `Movido para ${start}` : `Duração: ${d.d} min`);
  };

  const update = (clientY: number) => {
    const d = dragRef.current;
    if (!d) return;
    const delta = Math.round((clientY - d.y0) / PX / SNAP) * SNAP;
    const next = d.mode === 'move' ? { ...d, s: Math.max(from, d.s0 + delta) } : { ...d, d: Math.max(5, d.d0 + delta) };
    dragRef.current = next;
    setDrag(next);
  };
  const end = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    document.removeEventListener('touchmove', onTouchMoveDoc);
    if (d) commit(d);
  };
  // precisa ser estável e não-passivo para impedir a rolagem enquanto arrasta
  const onTouchMoveDoc = useRef((e: TouchEvent) => {
    if (!dragRef.current) return;
    e.preventDefault();
    update(e.touches[0].clientY);
  }).current;

  useEffect(() => () => document.removeEventListener('touchmove', onTouchMoveDoc), [onTouchMoveDoc]);

  const begin = (b: PlanBlock, mode: Drag['mode'], clientY: number) => {
    const s0 = dayMin(b.start, dayStartHour);
    const d: Drag = { id: b.id, mode, y0: clientY, s0, d0: b.duration, s: s0, d: b.duration };
    dragRef.current = d;
    moved.current = true;
    setDrag(d);
    navigator.vibrate?.(10);
  };

  return (
    <div className="dayline" style={{ height: y(to) + 16 }}>
      {Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60).map((m) => (
        <div key={m} className="hr" style={{ top: y(m) }}>
          <span>{t12(m)}</span>
        </div>
      ))}
      {isToday && (() => {
        const nm = nowDayMin(now, plan.date, dayStartHour);
        return nm >= from && nm <= to ? <div className="now" style={{ top: y(nm) }} aria-hidden="true" /> : null;
      })()}
      {drag && <div className="dragghost" style={{ top: y(drag.s0) + 1, height: Math.max(drag.d0 * PX - 2, 24), left: LEFT + 6, right: 2 }} />}
      {shown.map((b) => {
        const isDrag = drag?.id === b.id;
        const s = isDrag ? drag.s : dayMin(b.start, dayStartHour);
        const dur = isDrag ? drag.d : b.duration;
        const L = lane.get(b.id) ?? { i: 0, n: 1 };
        const h = b.category === 'sono' ? 30 : Math.max(dur * PX - 2, 24);
        const done = b.status === 'done' || b.status === 'partial';
        const can = movable(b);
        const width = `calc((100% - ${LEFT + 8}px) / ${L.n} - 2px)`;
        const left = `calc(${LEFT + 6}px + (100% - ${LEFT + 8}px) / ${L.n} * ${L.i})`;
        return (
          <button
            key={b.id}
            className={`blk${done ? ' done' : ''}${isDrag ? ' drag' : ''}`}
            style={{ top: y(s) + 1, height: h, left: isDrag ? LEFT : left, width: isDrag ? `calc(100% - ${LEFT}px)` : width, background: CAT_SOFT[b.category], color: '#2e3a35', boxShadow: `inset 3px 0 0 ${CAT_COLOR[b.category]}` }}
            aria-label={`${h12(b.start)} ${b.title}${lockedOf(b) ? ', horário fixo' : ''}`}
            onClick={() => {
              if (moved.current) {
                moved.current = false;
                return;
              }
              ui.open({ type: 'block', date: plan.date, blockId: b.id });
            }}
            onPointerDown={(e) => {
              if (!can || e.pointerType !== 'mouse' || (e.target as HTMLElement).classList.contains('grip')) return;
              moved.current = false;
              const y0 = e.clientY;
              const onMove = (ev: PointerEvent) => {
                if (!dragRef.current && Math.abs(ev.clientY - y0) > 4) begin(b, 'move', y0);
                if (dragRef.current) update(ev.clientY);
              };
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                if (dragRef.current) end();
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            onTouchStart={(e) => {
              if (!can || (e.target as HTMLElement).classList.contains('grip')) return;
              moved.current = false;
              const t = e.touches[0];
              touch0.current = { x: t.clientX, y: t.clientY, id: b.id };
              window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => {
                if (!touch0.current) return;
                begin(b, 'move', touch0.current.y);
                document.addEventListener('touchmove', onTouchMoveDoc, { passive: false });
              }, LONG_PRESS);
            }}
            onTouchMove={(e) => {
              const t0 = touch0.current;
              if (!t0 || dragRef.current) return;
              const t = e.touches[0];
              if (Math.abs(t.clientY - t0.y) > 8 || Math.abs(t.clientX - t0.x) > 8) {
                window.clearTimeout(timer.current);
                touch0.current = null; // é rolagem
              }
            }}
            onTouchEnd={() => {
              window.clearTimeout(timer.current);
              touch0.current = null;
              if (dragRef.current) end();
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <span className="t">{t12(s)}</span>
            <span className="n">{b.title}</span>
            {lockedOf(b) && b.category !== 'sono' && <span className="lk"><IconLock /></span>}
            {can && dur >= 30 && (
              <span
                className="grip"
                aria-hidden="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (e.pointerType !== 'mouse') return; // no toque, só depois de segurar
                  (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                  begin(b, 'resize', e.clientY);
                }}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  const t = e.touches[0];
                  touch0.current = { x: t.clientX, y: t.clientY, id: b.id };
                  window.clearTimeout(timer.current);
                  timer.current = window.setTimeout(() => {
                    if (!touch0.current) return;
                    begin(b, 'resize', touch0.current.y);
                    document.addEventListener('touchmove', onTouchMoveDoc, { passive: false });
                  }, LONG_PRESS);
                }}
                onPointerMove={(e) => dragRef.current && update(e.clientY)}
                onPointerUp={() => dragRef.current && end()}
                onPointerCancel={() => dragRef.current && end()}
                onClick={(e) => e.stopPropagation()}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
