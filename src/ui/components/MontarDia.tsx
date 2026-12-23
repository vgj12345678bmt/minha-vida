// Montar o dia: começa só com acordar, banho, dormir e os estudos do dia.
// Ela escolhe o resto com toques (sem horário) e depois arrasta para a hora que quiser.
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, fromMin, h12, logicalDate, toMin } from '../../core/dates';
import { newId } from '../../core/ids';
import type { Category, PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { useUI } from '../ui';
import { buildIcs } from '../../core/ics';
import { openCalendarFile } from '../share';
import { dur } from './TimeJar';
import { NumInput } from './NumInput';

interface Sug { title: string; duration: number; category: Category }

const FIXED = /^(acordar|banho da manhã|dormir)$/i;

/** Sugestões de dia saudável: concretas, para só tocar. */
const HEALTHY: Sug[] = [
  { title: 'Academia', duration: 60, category: 'treino' },
  { title: 'Café da manhã de verdade', duration: 20, category: 'alimentacao' },
  { title: 'Almoço saudável', duration: 45, category: 'alimentacao' },
  { title: 'Jantar com a comida do almoço', duration: 30, category: 'alimentacao' },
  { title: 'Lanche com fruta', duration: 10, category: 'alimentacao' },
  { title: 'Caminhada ao ar livre', duration: 30, category: 'treino' },
  { title: 'Alongar 10 min', duration: 10, category: 'treino' },
  { title: 'Preparar a marmita de amanhã', duration: 30, category: 'alimentacao' },
  { title: 'Ler um livro (não é estudo)', duration: 30, category: 'lazer' },
  { title: 'Desligar a tela 30 min antes de dormir', duration: 30, category: 'descanso' },
];

export function MontarSheet({ date, settings }: { date: string; settings: Settings }) {
  const ui = useUI();
  const today = logicalDate(Date.now(), settings.dayStartHour);
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const [blocks, setBlocks] = useState<PlanBlock[] | null>(null);
  const [wake, setWake] = useState(settings.wakeTime);
  const [sleep, setSleep] = useState(settings.sleepTime);
  const [other, setOther] = useState('');
  const [otherMin, setOtherMin] = useState('30');
  useEffect(() => {
    void A.ensurePlan(date, true).then((p) => {
      setBlocks(p.blocks.filter((b) => b.status !== 'skipped').map((b) => ({ ...b })));
      const w = p.blocks.find((b) => /^banho da manhã$/i.test(b.title.trim()));
      const s = p.blocks.find((b) => b.category === 'sono');
      if (w) setWake(w.start);
      if (s) setSleep(s.start);
    });
  }, [date]);

  const sugs = useMemo(() => {
    const m = new Map<string, Sug & { n: number }>();
    for (const t of templates) for (const b of t.blocks) {
      if (b.category === 'sono' || FIXED.test(b.title.trim()) || b.inside || b.duration > 240 || /estudo efetivo|pendência do dia|^estudo\b/i.test(b.title)) continue;
      const k = b.title.trim().toLowerCase();
      const cur = m.get(k);
      if (cur) cur.n += 1; else m.set(k, { title: b.title.trim(), duration: b.duration, category: b.category, n: 1 });
    }
    const healthy = new Set(HEALTHY.map((h) => h.title.toLowerCase()));
    return [...m.values()].filter((x) => !healthy.has(x.title.toLowerCase())).sort((a, b) => b.n - a.n || a.title.localeCompare(b.title));
  }, [templates]);

  if (!blocks) return null;
  const ds = settings.dayStartHour;
  const has = (t: string) => blocks.some((b) => b.title.trim().toLowerCase() === t.toLowerCase());
  const nextStart = () => {
    const ends = blocks.filter((b) => b.category !== 'sono').map((b) => dayMin(b.start, ds) + b.duration);
    return fromMin(Math.max(dayMin(wake, ds) + 30, ...ends) + 5);
  };
  const add = (s: Sug) => setBlocks([...blocks, { id: newId(), title: s.title, start: nextStart(), duration: s.duration, category: s.category, kind: 'flexible', status: 'planned' }]);
  const remove = (id: string) => setBlocks(blocks.filter((b) => b.id !== id));
  const toggle = (s: Sug) => {
    const b = blocks.find((x) => x.title.trim().toLowerCase() === s.title.toLowerCase() && !x.studyId);
    if (b) remove(b.id); else add(s);
  };
  const shown = blocks.filter((b) => b.category !== 'sono').sort((a, b) => dayMin(a.start, ds) - dayMin(b.start, ds));
  const total = shown.reduce((n, b) => n + b.duration, 0);
  const room = dayMin(sleep, ds) - dayMin(wake, ds);
  const word = date === today ? 'hoje' : date === addDays(today, 1) ? 'amanhã' : date.split('-').reverse().slice(0, 2).join('/');
  const save = (thenArrange: boolean) =>
    ui.run(async () => {
      const u = await A.setDayBlocks(date, blocks, wake, sleep);
      ui.close();
      if (thenArrange) ui.openDay(date);
      return u;
    }, thenArrange ? 'Agora arraste cada coisa para a hora que quiser' : `Dia de ${word} montado`);
  const fresh = async () => {
    const s = await db.settings.get('main');
    if (!s) return;
    const p = A.zeroPlan(date, { ...s, wakeTime: wake, sleepTime: sleep });
    await A.syncStudyBlocks(p, s);
    setBlocks(p.blocks);
  };

  return (
    <div className="sheet-bg" onClick={ui.close}>
      <div className="sheet montar" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Montar ${word}`}>
        <div className="sheet-head">
          <h3>Montar {word}</h3>
          <button className="btn ghost small" onClick={ui.close}>Fechar</button>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <label className="grow">Acordar<input type="time" value={wake} onChange={(e) => setWake(e.target.value)} /></label>
          <label className="grow">Dormir<input type="time" value={sleep} onChange={(e) => setSleep(e.target.value)} /></label>
        </div>

        <div className="label" style={{ margin: '16px 0 6px' }}>Sugestões para um dia saudável</div>
        <div className="pickgrid">
          {HEALTHY.map((s) => (
            <button key={s.title} className={has(s.title) ? 'on' : ''} aria-pressed={has(s.title)} onClick={() => toggle(s)}>
              <span>{s.title}</span><small>{dur(s.duration)}</small>
            </button>
          ))}
        </div>
        <div className="label" style={{ margin: '16px 0 6px' }}>Outras coisas que você costuma fazer</div>
        <div className="pickgrid">
          {sugs.map((s) => (
            <button key={s.title} className={has(s.title) ? 'on' : ''} aria-pressed={has(s.title)} onClick={() => toggle(s)}>
              <span>{s.title}</span><small>{dur(s.duration)}</small>
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
          <input type="text" className="grow" placeholder="Outra coisa" value={other} onChange={(e) => setOther(e.target.value)} />
          <NumInput inputMode="numeric" style={{ width: 76 }} aria-label="Minutos" value={otherMin} onChange={(e) => setOtherMin(e.target.value)} />
          <button className="btn" disabled={!other.trim()} onClick={() => { add({ title: other.trim(), duration: Math.max(5, Number(otherMin) || 30), category: 'outro' }); setOther(''); }}>Pôr</button>
        </div>

        <div className="label" style={{ margin: '16px 0 6px' }}>No seu dia ({dur(total)} de {dur(Math.max(0, room))})</div>
        <div className="mlist">
          {shown.map((b) => (
            <div key={b.id} className="mrow">
              <span className="t">{h12(b.start)}</span>
              <span className="name">{b.title}</span>
              <span className="d">{dur(b.duration)}</span>
              {b.studyId || /banho da manhã/i.test(b.title) ? <span className="lock" aria-label="fica no dia">•</span> : <button className="x" aria-label={`Tirar ${b.title}`} onClick={() => remove(b.id)}>×</button>}
            </div>
          ))}
          {!shown.length && <p className="empty">Nada ainda além de acordar e dormir.</p>}
        </div>

        <button className="btn primary big" style={{ width: '100%', marginTop: 16 }} onClick={() => save(true)}>Arrumar os horários</button>
        <button className="btn soft" style={{ width: '100%', marginTop: 10 }} onClick={async () => {
          await A.setDayBlocks(date, blocks, wake, sleep);
          const p = await A.ensurePlan(date, true);
          openCalendarFile(buildIcs(p, undefined, settings.dayStartHour), `minha-vida-${date}.ics`);
        }}>Avisos no Calendário do iPhone</button>
        <div className="quietrow">
          <button className="link" onClick={() => save(false)}>Salvar assim</button>
          <button className="link" onClick={() => void fresh()}>Começar do zero</button>
        </div>
        <p className="meta" style={{ marginTop: 6 }}>Aulas e temas do dia já vêm no dia, cada um com o seu tempo. Para mudar a hora, segure e arraste em "Arrumar os horários". Os avisos tocam 10 min antes de cada coisa e 45 min antes de dormir.</p>
      </div>
    </div>
  );
}
void toMin;
