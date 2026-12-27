// Peças da Hoje no visual "Livro com carimbo": o título do mês e da semana, a faixa do desafio
// e a prévia de "Passar para outros dias" (ela vê como cada dia fica e aprova).
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, parseYmd } from '../../core/dates';
import { taskTitle } from '../../core/study';
import * as A from '../../db/actions';
import * as M from '../../db/modules';
import * as S from '../../db/study';
import { db } from '../../db/db';
import { useUI } from '../ui';
import { Sheet } from './Sheet';
import { dur } from './TimeJar';

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** Segunda-feira da semana de `date` (a semana começa na segunda). */
export function mondayOf(date: string): string {
  const wd = parseYmd(date).getDay();
  return addDays(date, -((wd + 6) % 7));
}
/** Parte = linha do calendário do mês (semanas começando na segunda). */
export function partOfMonth(date: string): number {
  const d = parseYmd(date);
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const off = (first.getDay() + 6) % 7;
  return Math.floor((d.getDate() - 1 + off) / 7) + 1;
}
export const monthKey = (date: string) => `m:${date.slice(0, 7)}`;
export const weekKey = (date: string) => `w:${mondayOf(date)}`;

export function BookTitle({ date }: { date: string }) {
  const s = useLiveQuery(() => db.settings.get('main'), []);
  const [edit, setEdit] = useState(false);
  const names = s?.bookNames ?? {};
  const month = names[monthKey(date)];
  const week = names[weekKey(date)];
  const d = parseYmd(date);
  return (
    <>
      <button className="booktitle" onClick={() => setEdit(true)} aria-label="Dar nome ao mês e à semana">
        <span className="bt-m">{month || MONTHS[d.getMonth()]}</span>
        <span className="bt-w"><small>Parte {partOfMonth(date)}</small> {week || <em>dar nome à semana</em>}</span>
      </button>
      {edit && <NamesSheet date={date} month={month ?? ''} week={week ?? ''} onClose={() => setEdit(false)} />}
    </>
  );
}

function NamesSheet({ date, month, week, onClose }: { date: string; month: string; week: string; onClose: () => void }) {
  const ui = useUI();
  const [m, setM] = useState(month);
  const [w, setW] = useState(week);
  const d = parseYmd(date);
  const mon = mondayOf(date);
  const save = () => ui.run(async () => {
    const s = await db.settings.get('main');
    const before = s?.bookNames;
    const next = { ...(before ?? {}) };
    if (m.trim()) next[monthKey(date)] = m.trim().slice(0, 40); else delete next[monthKey(date)];
    if (w.trim()) next[weekKey(date)] = w.trim().slice(0, 40); else delete next[weekKey(date)];
    await A.saveSettings({ bookNames: next });
    onClose();
    return async () => { await A.saveSettings({ bookNames: before }); };
  }, 'Nomes guardados');
  return (
    <Sheet onClose={onClose} title="Títulos do seu livro">
      <p className="meta" style={{ margin: '0 0 10px' }}>O mês é o capítulo; cada semana é uma parte. Dê nomes que lembrem os seus objetivos.</p>
      <label>Nome de {MONTHS[d.getMonth()].toLowerCase()}<input type="text" value={m} placeholder={MONTHS[d.getMonth()]} onChange={(e) => setM(e.target.value)} /></label>
      <label style={{ marginTop: 10 }}>Parte {partOfMonth(date)}: semana de {WD[1]}, {parseYmd(mon).getDate()}<input type="text" value={w} placeholder="Ex.: A primeira aula" onChange={(e) => setW(e.target.value)} /></label>
      <button className="go wide" style={{ marginTop: 14 }} onClick={save}>Guardar</button>
    </Sheet>
  );
}

/** Faixa verde fixa embaixo da Hoje, acima da barra: o desafio que ela escolheu. */
export function DesafioBand({ date, onPick }: { date: string; onPick: () => void }) {
  const ui = useUI();
  const list = useLiveQuery(() => db.challenges.where('date').equals(date).toArray(), [date], []);
  const c = list.find((x) => x.state === 'open') ?? list.find((x) => x.state === 'done');
  return (
    <div className="desafio" role="region" aria-label="Desafio de hoje">
      <span className="dz-t">Desafio de hoje</span>
      {c ? (
        <button className={`dz-c${c.state === 'done' ? ' fe' : ''}`} onClick={() => ui.run(() => M.setChallengeState(c.id, c.state === 'done' ? 'open' : 'done'), c.state === 'done' ? 'Desmarcado' : `Feito: ${c.text}`)}>
          <span className="ck" aria-hidden="true">{c.state === 'done' && <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6.2l2.3 2.3L9.5 3.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}</span>
          <span>{c.text}</span>
        </button>
      ) : (
        <button className="dz-c" onClick={onPick}><span className="ck" aria-hidden="true" /><span className="q">Escolher um desafio</span></button>
      )}
    </div>
  );
}

const shortDay = (d: string) => { const x = parseYmd(d); return `${WD[x.getDay()].replace(/^./, (c) => c.toUpperCase())}, ${x.getDate()}`; };

/** "Passar para outros dias": mostra antes como cada dia fica, e ela aprova. */
export function PassOnSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const ui = useUI();
  const [pv, setPv] = useState<Awaited<ReturnType<typeof S.previewPassOn>> | undefined>();
  const meta = useLiveQuery(() => db.studyMeta.get('main'), []);
  useEffect(() => { void S.previewPassOn(date).then(setPv); }, [date]);
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const others = (plan?.blocks ?? []).filter((b) => b.status === 'planned' && !b.studyId && b.kind !== 'fixed' && b.kind !== 'anchor' && b.category !== 'sono');
  const movedIds = new Set(pv?.moved.map((m) => m.id) ?? []);
  const days = pv ? [...new Set(pv.items.filter((i) => movedIds.has(i.id)).map((i) => i.date))].sort().slice(0, 6) : [];
  return (
    <Sheet onClose={onClose} title="Passar para outros dias">
      {!meta && <p className="meta">Sem plano de estudos: só as outras atividades saem de hoje.</p>}
      {pv && meta && (
        <>
          <p className="meta" style={{ margin: '0 0 10px' }}>Estudo é sequência: o que faltou vai para o começo de amanhã e o resto anda, na mesma ordem, até {parseYmd(meta.deadline).getDate()}/{String(parseYmd(meta.deadline).getMonth() + 1).padStart(2, '0')}. {pv.moved.length} {pv.moved.length === 1 ? 'tarefa muda' : 'tarefas mudam'} de dia.</p>
          <div className="pvdays">
            {days.map((d) => {
              const list = pv.items.filter((i) => i.date === d).sort((a, b) => a.order - b.order);
              const tot = list.reduce((n, i) => n + (i.status === 'feito' ? 0 : i.minutesLeft ?? i.minutes), 0);
              return (
                <section key={d} className="pvd">
                  <div className="dt"><b>{shortDay(d)}</b><span>{dur(tot)}</span></div>
                  {list.slice(0, 6).map((i) => <div key={i.id} className={`pvr${i.originalDate !== d ? ' mv' : ''}`}><span>{taskTitle(i)}</span><small>{dur(i.minutesLeft ?? i.minutes)}</small></div>)}
                  {list.length > 6 && <div className="pvr q">e mais {list.length - 6}</div>}
                </section>
              );
            })}
            {pv.leftover.length > 0 && <p className="meta">{pv.leftover.length} não cabem até o prazo e ficam no último dia, à vista.</p>}
          </div>
        </>
      )}
      {others.length > 0 && <p className="meta">Banho, refeições e descanso não passam: {others.length === 1 ? 'a outra atividade sai' : `as outras ${others.length} atividades saem`} de hoje.</p>}
      <div className="pe">
        <button className="go wide" disabled={!pv && !!meta} onClick={() => { onClose(); ui.run(async () => { const r = await A.leaveRestForOtherDays(date); ui.toast(`${r.moved} ${r.moved === 1 ? 'tarefa passou' : 'tarefas passaram'} para outros dias`, r.undo); }); }}>Aprovar</button>
        <button className="go2 wide" onClick={onClose}>Agora não</button>
      </div>
    </Sheet>
  );
}
