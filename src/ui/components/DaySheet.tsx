// "Ver o dia inteiro": o dia como o índice de um livro (manhã, tarde, noite), com água e remédio.
import { useLiveQuery } from 'dexie-react-hooks';
import { dayMin, h12, longDate, nowDayMin } from '../../core/dates';
import { visibleBlocks, waterToday } from '../../core/plan';
import type { Medication, PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { useDayEvents, useNow } from '../hooks';
import { IconCheck } from '../icons';
import { useUI } from '../ui';
import { blockColor, freeMinutes, hoursText, IdxRow } from './Book';

type Row =
  | { k: 'b'; at: number; b: PlanBlock }
  | { k: 'dose'; at: number; time: string; meds: Medication[]; taken: boolean };

export function DaySheet({ date, settings, onClose }: { date: string; settings: Settings; onClose: () => void }) {
  const ui = useUI();
  const now = useNow(30000);
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const meds = useLiveQuery(() => db.meds.toArray(), [], []);
  const events = useDayEvents(date);
  if (!plan) return null;
  const ds = settings.dayStartHour;
  const taken = new Set(events.filter((e) => e.type === 'med' && e.date === date && !e.undone).map((e) => `${e.data?.medId}@${e.data?.time}`));
  const slots = new Map<string, Medication[]>();
  for (const m of meds.filter((x) => x.active)) for (const t of m.times) slots.set(t, [...(slots.get(t) ?? []), m]);
  const rows: Row[] = [
    ...visibleBlocks(plan).filter((b) => !b.inside).map((b) => ({ k: 'b' as const, at: dayMin(b.start, ds), b })),
    ...[...slots.entries()].map(([time, list]) => ({ k: 'dose' as const, at: dayMin(time, ds), time, meds: list, taken: list.every((m) => taken.has(`${m.id}@${time}`)) })),
  ].sort((a, b) => a.at - b.at);
  const part = (at: number) => (at < 720 ? 'Manhã' : at < 1080 ? 'Tarde' : 'Noite');
  const water = waterToday(events, date);
  const cont = settings.waterContainers.find((c) => c.id === settings.defaultWaterId) ?? settings.waterContainers[0];
  const copos = cont ? Math.floor(water / cont.ml) : 0;
  const nm = nowDayMin(now, date, ds);
  const free = freeMinutes(plan, now, ds, settings.sleepTime);
  let last = '';

  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet full daysheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="O dia inteiro">
        <div className="pagehead">
          <button className="back" aria-label="Fechar" onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <h1>{longDate(date).split(' · ')[0]}, {Number(date.slice(8))}</h1>
          <span className="meta">{hoursText(free)} {free === 1 || (free >= 60 && free < 120) ? 'livre' : 'livres'}</span>
        </div>

        <button className="prio" onClick={() => ui.open({ type: 'priority', date })}>
          <i>O mais importante</i>
          <span>{plan.priority?.text ?? 'Escolher'}</span>
        </button>

        <div className="idx">
          {rows.map((r) => {
            const p = part(r.at);
            const head = p !== last ? <div className="idxhead" key={'h' + p}>{p}</div> : null;
            last = p;
            if (r.k === 'dose') {
              const name = r.meds.length === 1 ? r.meds[0].name : `Remédio (${r.meds.length})`;
              return (
                <div key={'d' + r.time}>
                  {head}
                  <IdxRow time={h12(r.time)} color="#A8CBE3" name={name} strong={!r.taken && r.at <= nm + 60} done={r.taken}
                    after={<button className={`check${r.taken ? ' on' : ''}`} aria-label={r.taken ? `${name}: tomado` : `Tomei ${name}`} disabled={r.taken}
                      onClick={() => ui.run(() => A.logDose({ time: r.time, meds: r.meds }), `Registrado: ${name} (${h12(r.time)})`)}>{r.taken && <IconCheck />}</button>} />
                </div>
              );
            }
            const b = r.b;
            const done = b.status === 'done';
            const active = b.status === 'active' || b.status === 'paused';
            return (
              <div key={b.id}>
                {head}
                <IdxRow time={h12(b.start)} color={blockColor(b)} name={b.title} done={done} strong={active}
                  onClick={() => ui.open({ type: 'block', date, blockId: b.id })}
                  after={<button className={`check${done ? ' on' : ''}`} aria-label={done ? `Desmarcar ${b.title}` : `Marcar ${b.title} como feito`}
                    onClick={() => ui.run(() => (done ? A.reopenBlock(date, b.id) : A.finishBlock(date, b.id)), done ? `Desmarcado: ${b.title}` : `Feito: ${b.title}`)}>{done && <IconCheck />}</button>} />
              </div>
            );
          })}
          {!rows.length && <p className="empty">Nada planejado. Toque em + para tirar algo da cabeça.</p>}
        </div>

        <div className="watercard">
          <svg width="18" height="22" viewBox="0 0 18 22" aria-hidden="true"><path d="M9 2C6 7 3 10 3 14a6 6 0 0012 0c0-4-3-7-6-12z" fill="none" stroke="#6F95B5" strokeWidth="1.8" /></svg>
          <span className="grow">{cont ? `${copos} ${copos === 1 ? 'copo' : 'copos'} de água` : `${(water / 1000).toLocaleString('pt-BR')} L de água`}</span>
          <button className="btn small" onClick={() => ui.open({ type: 'water' })}>Outra</button>
          <button className="btn primary small" onClick={() => (cont ? ui.run(() => A.logWater(cont.ml, cont.id), `+1 ${cont.name.toLowerCase()}`) : ui.open({ type: 'water' }))}>+ 1 {cont ? cont.name.toLowerCase() : 'copo'}</button>
        </div>

        <div className="linkrow" style={{ marginTop: 18 }}>
          <button className="link" onClick={() => { onClose(); ui.setTab('semana'); ui.openDay(date); }}>Reorganizar o dia</button>
          <button className="link" onClick={() => ui.open({ type: 'ajuda' })}>Preciso de ajuda</button>
        </div>
      </div>
    </div>
  );
}
