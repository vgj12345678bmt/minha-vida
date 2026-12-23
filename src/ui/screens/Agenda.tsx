import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, dayWord, longDate, monthName, parseYmd, ymd, h12, t12 } from '../../core/dates';
import { actionProgress } from '../../core/objplan';
import type { Category, DayPlan, PlanBlock, Settings } from '../../core/types';
import { visibleBlocks } from '../../core/plan';
import { CAT_COLOR } from '../colors';
import { blockColor, hoursText, IdxRow } from '../components/Book';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { IconBack, IconCheck } from '../icons';
import { useNow } from '../hooks';
import { useUI } from '../ui';
import { setMastheadSub } from '../ui';
import { JAR_COLOR } from '../components/TimeJar';
import { DayTimeline } from '../components/DayTimeline';
import { Challenges } from '../components/Challenges';
import { NumInput } from '../components/NumInput';

const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WDL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const mondayOf = (d: string) => addDays(d, -((parseYmd(d).getDay() + 6) % 7));

export function Semana({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? ui.day ?? today;
  const [editing, setEditing] = useState<string | null>(null);
  const setDate = (d: string) => { setPicked(d); setEditing(null); };
  const [month, setMonth] = useState(false);
  const week = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i));
  const editDay = editing === date || (ui.day === date && !picked);
  const plans = useLiveQuery(async () => {
    await db.plans.count();
    return Promise.all(week.map((d) => A.ensurePlan(d, false)));
  }, [week[0]]);
  const range = `${Number(week[0].slice(8))}${week[0].slice(5, 7) !== week[6].slice(5, 7) ? ` de ${monthName(parseYmd(week[0]).getMonth())}` : ''} a ${Number(week[6].slice(8))} de ${monthName(parseYmd(week[6]).getMonth())}`;


  useEffect(() => setMastheadSub('semana', range), [range]);
  return (
    <div>
      {month ? (
        <>
          <MonthView today={today} onPick={(d) => { setDate(d); setMonth(false); }} />
          <div className="linkrow" style={{ marginTop: 12 }}><button className="link" onClick={() => setMonth(false)}>Ver semana</button></div>
        </>
      ) : (
        <div className="cols">
          <div>
            <div className="shelf7" role="tablist" aria-label="Dias da semana">
              {week.map((d, i) => {
                const p = plans?.[i];
                const bl = p ? visibleBlocks(p).filter((b) => b.category !== 'sono' && !b.inside) : [];
                const tot = Math.max(1, bl.reduce((n, b) => n + b.duration, 0));
                return (
                  <button key={d} role="tab" aria-selected={d === date} className={`wkcol${d === date ? ' on' : ''}${d === today ? ' today' : ''}`} onClick={() => setDate(d)} aria-label={`${longDate(d)}${d === today ? ', hoje' : ''}`}>
                    <span className="books">{booksOf(bl).map((k) => (
                      <i key={k.cat} title={k.cat} style={{ flexGrow: k.min / tot, height: `${BOOK_H[k.cat] ?? 70}%`, background: JAR_COLOR[k.cat], opacity: k.done ? 0.45 : 1 }} />
                    ))}</span>
                    <span className="wd">{d === today ? 'Hoje' : WD[parseYmd(d).getDay()]}</span>
                    <span className="dn">{Number(d.slice(8))}</span>
                  </button>
                );
              })}
            </div>
            {week.map((d, i) => {
              const p = plans?.[i];
              const on = d === date;
              if (!on) return null;
              const free = p ? freeAll(p, settings) : 0;
              return (
                <div key={d} className={`wday on${d === today ? ' today' : ''}`}>
                  <div className="wopenhead">
                    <h2>{d === today ? 'Hoje, ' : ''}{WDL[parseYmd(d).getDay()]}{d === today ? '' : ` ${Number(d.slice(8))}`}</h2>
                    <span>{hoursText(free)} {free >= 60 && free < 120 ? 'livre' : 'livres'}</span>
                  </div>
                  {on && p && !editDay && (
                      <div className="idx wlist">
                        {visibleBlocks(p).filter((b) => b.category !== 'sono' && !b.inside).map((b) => (
                          <IdxRow key={b.id} color={blockColor(b)} name={b.title} end={h12(b.start)} done={b.status === 'done'}
                            onClick={() => (p.preview ? setEditing(d) : ui.open({ type: 'block', date: d, blockId: b.id }))}
                            after={<button className={`check${b.status === 'done' ? ' on' : ''}`} aria-label={b.status === 'done' ? `Desmarcar ${b.title}` : `Marcar ${b.title} como feito`}
                              onClick={() => ui.run(async () => { if (p.preview) await A.ensurePlan(d, true); return b.status === 'done' ? A.reopenBlock(d, b.id) : A.finishBlock(d, b.id); }, b.status === 'done' ? `Desmarcado: ${b.title}` : `Feito: ${b.title}`)}>
                              {b.status === 'done' && <IconCheck />}</button>} />
                        ))}
                        {!visibleBlocks(p).some((b) => b.category !== 'sono') && <p className="empty">Dia livre.</p>}
                        {d >= today && <button className="btn soft montarbtn" onClick={() => ui.open({ type: 'montar', date: d })}>{d === today ? 'Montar hoje' : d === addDays(today, 1) ? 'Montar amanhã' : 'Montar este dia'}</button>}
                        <div className="quietrow" style={{ justifyContent: 'flex-start', gap: 4 + 'px 22px' }}>
                          <button className="link" onClick={() => setEditing(d)}>Reorganizar este dia</button>
                          {d >= today && <button className="link" onClick={() => ui.open({ type: 'revisao', date: d > today ? d : addDays(today, 1) })}>Conferir {dayWord(d > today ? d : addDays(today, 1), today)}</button>}
                        </div>
                      </div>
                    )}
                </div>
              );
            })}
            <div className="row" style={{ justifyContent: 'space-between', margin: '10px 4px 0' }}>
              <button className="link" onClick={() => setDate(addDays(date, -7))}>‹ Semana anterior</button>
              <button className="link" onClick={() => setMonth(true)}>Mês</button>
              <button className="link" onClick={() => setDate(addDays(date, 7))}>Próxima ›</button>
            </div>
          </div>
          <div>
            {editDay && (
              <>
                <div className="pagehead" style={{ marginTop: 14 }}>
                  <button className="back" aria-label="Fechar" onClick={() => { setEditing(null); setPicked(date); }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
                  </button>
                  <h1 style={{ fontSize: 22 }}>{longDate(date)}</h1>
                </div>
                <DayView date={date} today={today} settings={settings} />
              </>
            )}
            <WeekGoals date={date} />
            {date === today && <Challenges date={date} />}
            <p className="meta" style={{ marginTop: 12 }}>Mudanças aqui valem só para este dia. Para mudar sempre, edite o modelo em Menu › Ajustes › Modelos de dia.</p>
          </div>
        </div>
      )}
    </div>
  );
}

const LEGEND: [Category[], string][] = [
  [['estudo', 'planejamento'], 'Estudo'],
  [['trabalho'], 'Trabalho'],
  [['alimentacao'], 'Comida'],
  [['autocuidado'], 'Cuidado'],
  [['treino'], 'Treino'],
  [['lazer', 'descanso'], 'Lazer'],
];

function freeAll(p: DayPlan, settings: Settings) {
  const ds = settings.dayStartHour;
  const sleep = p.blocks.find((b) => b.category === 'sono');
  const wake = dayMin(settings.wakeTime, ds);
  const end = dayMin(sleep?.start ?? settings.sleepTime, ds);
  const busy = visibleBlocks(p).filter((b) => b.category !== 'sono' && !b.inside && b.category !== 'descanso' && b.category !== 'lazer').reduce((n, b) => n + b.duration, 0);
  return Math.max(0, end - wake - busy);
}

/** Faixa do dia: cada atividade é um pedaço colorido, do acordar ao dormir. */
/** Manhã, tarde e noite: quais tipos de atividade há em cada parte. */
export function Cells({ plan, settings }: { plan: DayPlan; settings: Settings }) {
  const ds = settings.dayStartHour;
  const parts: [number, number][] = [[0, dayMin('12:00', ds)], [dayMin('12:00', ds), dayMin('18:00', ds)], [dayMin('18:00', ds), 24 * 60]];
  const bl = visibleBlocks(plan).filter((b) => b.category !== 'sono' && !b.inside && b.category !== 'alimentacao' && b.kind !== 'anchor');
  return (
    <>
      {parts.map(([a, z], i) => {
        const labs: [string, string][] = [];
        for (const b of bl) {
          const st = dayMin(b.start, ds);
          if (st < a || st >= z) continue;
          const lg = LEGEND.find(([c]) => c.includes(b.category));
          const lab = lg ? lg[1] : b.title.split(/[ :—-]/)[0];
          if (!labs.some(([l]) => l === lab)) labs.push([lab, CAT_COLOR[b.category]]);
        }
        return (
          <span key={i} className="wc">
            {labs.length ? labs.slice(0, 2).map(([l, c]) => <span key={l}><i style={{ background: c }} />{l}</span>) : <em>livre</em>}
          </span>
        );
      })}
    </>
  );
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function Band({ plan, settings }: { plan: DayPlan; settings: Settings }) {
  const ds = settings.dayStartHour;
  const sleep = plan.blocks.find((b) => b.category === 'sono');
  const a = dayMin(settings.wakeTime, ds);
  const z = Math.max(a + 60, dayMin(sleep?.start ?? settings.sleepTime, ds));
  const span = z - a;
  return (
    <span className="band" aria-hidden="true">
      {visibleBlocks(plan).filter((b) => b.category !== 'sono' && !b.inside).map((b) => {
        const s0 = Math.max(a, dayMin(b.start, ds));
        const e0 = Math.min(z, dayMin(b.start, ds) + b.duration);
        if (e0 <= s0) return null;
        return <i key={b.id} style={{ left: `${((s0 - a) / span) * 100}%`, width: `${Math.max(1.2, ((e0 - s0) / span) * 100 - 0.6)}%`, background: CAT_COLOR[b.category] }} />;
      })}
    </span>
  );
}

/** Esta semana pelos objetivos: quantas vezes cada um aconteceu de fato. */
function WeekGoals({ date }: { date: string }) {
  const ui = useUI();
  const monday = mondayOf(date);
  const objectives = useLiveQuery(() => db.objectives.filter((o) => o.state === 'active' && !!o.actions?.length).toArray(), [], []);
  const plans = useLiveQuery(() => db.plans.where('date').between(addDays(monday, -31), addDays(monday, 37), true, true).toArray(), [monday], []);
  if (!objectives.length) return null;
  return (
    <button className="card tap" style={{ marginBottom: 14, width: '100%' }} onClick={() => ui.setTab('objetivos')}>
      <span className="label" style={{ color: 'var(--accent)' }}>Esta semana pelos seus objetivos</span>
      {objectives.slice(0, 3).map((o) => {
        let exp = 0;
        let done = 0;
        for (const a of o.actions ?? []) {
          if (a.freq === 'mes') continue;
          const p = actionProgress(a, plans as DayPlan[], date);
          exp += p.expected;
          done += p.done;
        }
        if (!exp) return null;
        return (
          <div key={o.id} style={{ marginTop: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="ttl" style={{ fontSize: 14.5 }}>{o.title}</span>
              <span className="meta">{done} de {exp}</span>
            </div>
            <div className="progress"><div style={{ width: `${Math.min(100, (done / exp) * 100)}%` }} /></div>
          </div>
        );
      })}
    </button>
  );
}

/**
 * Conflito = duas atividades que se cruzam pela metade. Uma atividade marcada como "dentro de outra"
 * (comer no plantão) ou totalmente contida num plantão/compromisso não é conflito.
 */
export function findConflicts(blocks: PlanBlock[], dayStartHour: number): [PlanBlock, PlanBlock][] {
  const list = blocks
    .filter((b) => b.status === 'planned' && b.category !== 'sono' && !b.inside && b.duration > 0)
    .map((b) => ({ b, s: dayMin(b.start, dayStartHour), e: dayMin(b.start, dayStartHour) + b.duration }))
    .sort((x, y) => x.s - y.s);
  const out: [PlanBlock, PlanBlock][] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], c = list[j];
      if (c.s >= a.e) break;
      const contained = c.e <= a.e && a.b.kind === 'fixed';
      const prep = (a.b.apptId && a.b.apptId === c.b.apptId);
      if (!contained && !prep) out.push([a.b, c.b]);
    }
  return out.slice(0, 3);
}

function DayView({ date, today, settings }: { date: string; today: string; settings: Settings }) {
  const ui = useUI();
  const now = useNow(30000);
  const live = useLiveQuery(() => db.plans.get(date), [date]);
  const [plan, setPlan] = useState<DayPlan>();
  useEffect(() => {
    if (live) setPlan(live);
    else A.ensurePlan(date).then(setPlan);
  }, [live, date]);
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const [pickTemplate, setPickTemplate] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!plan || plan.date !== date) return null;
  const skipped = plan.blocks.filter((b) => b.status === 'skipped');
  const conflicts = findConflicts(plan.blocks, settings.dayStartHour);

  return (
    <div>
      {date !== today && (
        <button className={`priority${plan.priority ? '' : ' empty-p'}`} onClick={() => ui.open({ type: 'priority', date })}>
          <span className="label">Prioridade</span>
          <div className="ttl">{plan.priority?.text ?? 'Escolher'}</div>
        </button>
      )}
      <div className="section" style={{ marginTop: 4 }}>
        <span className="label">
          {plan.templateName}
          {plan.essentialMode && <span className="badge warn" style={{ marginLeft: 8 }}>modo essencial</span>}
        </span>
        <div className="row" style={{ gap: 14 }}>
          {date === today && <button className="link" style={{ whiteSpace: 'nowrap' }} onClick={() => ui.open({ type: 'late', date })}>Estou atrasada</button>}
          <button className="link" style={{ whiteSpace: 'nowrap' }} onClick={() => setPickTemplate(!pickTemplate)}>Trocar modelo</button>
        </div>
      </div>
      {pickTemplate && (
        <div className="chips" style={{ marginBottom: 12 }}>
          {templates.map((t) => (
            <button key={t.id} className={`chip${t.id === plan.templateId ? ' on' : ''}`} onClick={() => { setPickTemplate(false); ui.run(() => A.changeTemplate(date, t.id), `Dia agora segue: ${t.name}`); }}>{t.name}</button>
          ))}
        </div>
      )}
      {plan.preview && <div className="soft" style={{ marginBottom: 10 }}>Dia passado sem registros. Isto é só o modelo para consulta: não conta como planejado.</div>}
      {conflicts.map(([a, b]) => (
        <button key={a.id + b.id} className="soft warnline" onClick={() => ui.open({ type: 'move', date, blockId: b.id })}>
          Horários se cruzam: <b>{b.title}</b> ({h12(b.start)}) começa durante <b>{a.title}</b> (até {t12(dayMin(a.start, settings.dayStartHour) + a.duration)}). Toque para mudar.
        </button>
      ))}
      <p className="meta" style={{ margin: '0 2px 6px' }}>Segure e arraste para mudar o horário. Puxe a borda de baixo para mudar a duração.</p>
      <DayTimeline plan={plan} dayStartHour={settings.dayStartHour} now={now} isToday={date === today} />
      {skipped.length > 0 && (
        <div className="sub" style={{ marginTop: 4 }}>
          {skipped.length} {skipped.length === 1 ? 'atividade ficou' : 'atividades ficaram'} para outro dia:{' '}
          {skipped.map((b, i) => (
            <span key={b.id}>
              {i > 0 && ', '}
              <button className="link small" style={{ padding: 0 }} onClick={() => ui.open({ type: 'block', date, blockId: b.id })}>{b.title}</button>
            </span>
          ))}
        </div>
      )}
      {!adding ? (
        <button className="btn" style={{ width: '100%', marginTop: 12 }} onClick={() => setAdding(true)}>+ Adicionar neste dia</button>
      ) : (
        <AddBlock date={date} onDone={() => setAdding(false)} />
      )}
    </div>
  );
}

function AddBlock({ date, onDone }: { date: string; onDone: () => void }) {
  const ui = useUI();
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('10:00');
  const [duration, setDuration] = useState(30);
  const [fixed, setFixed] = useState(false);
  const [prep, setPrep] = useState(0);
  const [travel, setTravel] = useState(0);
  const badDur = !(duration > 0 && duration <= 1440);
  return (
    <div className="card stack" style={{ marginTop: 12 }}>
      <input type="text" placeholder="O quê? Ex.: Consulta dermatologista" value={title} autoFocus onChange={(e) => setTitle(e.target.value)} />
      <div className="row">
        <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        <NumInput min={0} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="inline-num" />
        <span className="meta">min</span>
      </div>
      <label className="row meta"><input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} /> Compromisso com hora marcada (consulta, aula…)</label>
      {fixed && (
        <div className="row">
          <span className="grow meta">Tempo para me arrumar e sair</span>
          <div className="stepper"><button onClick={() => setPrep(Math.max(0, prep - 15))}>−</button><span>{prep}</span><button onClick={() => setPrep(prep + 15)}>+</button></div>
          <span className="meta">min</span>
        </div>
      )}
      {fixed && (
        <div className="row">
          <span className="grow meta">Deslocamento (para saber a hora de sair)</span>
          <div className="stepper"><button onClick={() => setTravel(Math.max(0, travel - 5))}>−</button><span>{travel}</span><button onClick={() => setTravel(travel + 5)}>+</button></div>
          <span className="meta">min</span>
        </div>
      )}
      {badDur && <p className="err">A duração precisa ser de 1 a 1440 minutos.</p>}
      <div className="btnrow">
        <button className="btn primary" disabled={!title.trim() || badDur || !start} onClick={() => ui.run(async () => {
          if (fixed) {
            const a = await A.saveAppt({ title: title.trim(), date, start, duration, category: 'outro', prepMin: prep || undefined, travelMin: travel || undefined, source: { type: 'manual' } });
            onDone();
            return () => A.deleteAppt(a.id).then(() => undefined);
          }
          const u = await A.addBlock(date, { title: title.trim(), start, duration, category: 'outro', kind: 'flexible', timed: true });
          onDone();
          return u;
        }, fixed && prep + travel ? `Adicionado, com aviso para se arrumar ${prep + travel} min antes` : 'Adicionado')}>Adicionar</button>
        <button className="btn ghost" onClick={onDone}>Cancelar</button>
      </div>
    </div>
  );
}

function MonthView({ today, onPick }: { today: string; onPick: (d: string) => void }) {
  const [offset, setOffset] = useState(0);
  const base = parseYmd(today);
  const first = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const dates = Array.from({ length: daysIn }, (_, i) => ymd(new Date(first.getFullYear(), first.getMonth(), i + 1)));
  const plans = useLiveQuery(() => db.plans.where('date').between(dates[0], dates[dates.length - 1], true, true).toArray(), [dates[0]], []);
  return (
    <div>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="iconbtn" aria-label="Mês anterior" onClick={() => setOffset(offset - 1)}><IconBack /></button>
        <b className="grow" style={{ textAlign: 'center', textTransform: 'capitalize' }}>{monthName(first.getMonth())} {first.getFullYear()}</b>
        <button className="iconbtn" aria-label="Próximo mês" style={{ transform: 'scaleX(-1)' }} onClick={() => setOffset(offset + 1)}><IconBack /></button>
      </div>
      <div className="monthgrid">
        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((w, i) => <div key={i} className="sub">{w}</div>)}
        {Array.from({ length: first.getDay() }, (_, i) => <div key={'e' + i} />)}
        {dates.map((d) => {
          const p = plans.find((x) => x.date === d);
          return (
            <button key={d} className={d === today ? 'today' : ''} onClick={() => onPick(d)}>
              {parseYmd(d).getDate()}
              {p?.priority && <span className="dot" />}
            </button>
          );
        })}
      </div>
      <p className="sub" style={{ marginTop: 10 }}>O ponto indica dias com prioridade definida.</p>
    </div>
  );
}

/** Na estante, cada tipo de atividade do dia vira um livro em pé: mais largo quanto mais tempo. */
const BOOK_H: Partial<Record<Category, number>> = { estudo: 100, planejamento: 92, treino: 84, autocuidado: 76, alimentacao: 68, lazer: 88, descanso: 80 };
function booksOf(bl: PlanBlock[]) {
  const m = new Map<Category, { cat: Category; min: number; done: boolean }>();
  for (const b of bl) {
    const k = m.get(b.category);
    if (k) { k.min += b.duration; k.done = k.done && b.status === 'done'; }
    else m.set(b.category, { cat: b.category, min: b.duration, done: b.status === 'done' });
  }
  return [...m.values()];
}
