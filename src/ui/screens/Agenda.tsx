import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, dayWord, fromMin, longDate, monthName, parseYmd, ymd } from '../../core/dates';
import { actionProgress } from '../../core/objplan';
import type { DayPlan, PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { IconBack } from '../icons';
import { useNow } from '../hooks';
import { useUI } from '../ui';
import { DayTimeline } from '../components/DayTimeline';
import { Challenges } from '../components/Challenges';

const WD = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const mondayOf = (d: string) => addDays(d, -((parseYmd(d).getDay() + 6) % 7));

export function Semana({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? ui.day ?? today;
  const setDate = (d: string) => setPicked(d);
  const [month, setMonth] = useState(false);
  const week = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i));
  return (
    <div>
      <div className="top">
        <div><h1>Minha semana</h1><div className="sub">{longDate(date)}{date === today ? ' · hoje' : ''}</div></div>
        <button className="link" style={{ paddingTop: 10 }} onClick={() => setMonth(!month)}>{month ? 'Ver semana' : 'Ver mês'}</button>
      </div>
      {month ? (
        <MonthView today={today} onPick={(d) => { setDate(d); setMonth(false); }} />
      ) : (
        <>
          <div className="row" style={{ gap: 4, alignItems: 'center' }}>
            <button className="iconbtn plain" aria-label="Semana anterior" onClick={() => setDate(addDays(date, -7))}><IconBack /></button>
            <div className="weekstrip grow" style={{ marginBottom: 0 }}>
              {week.map((d) => (
                <button key={d} className={`${d === date ? 'on' : ''}${d === today ? ' today' : ''}`} onClick={() => setDate(d)} aria-label={longDate(d)}>
                  <span>{WD[parseYmd(d).getDay()]}</span>
                  <b>{Number(d.slice(8))}</b>
                </button>
              ))}
            </div>
            <button className="iconbtn plain" aria-label="Próxima semana" style={{ transform: 'scaleX(-1)' }} onClick={() => setDate(addDays(date, 7))}><IconBack /></button>
          </div>
          <div className="cols" style={{ marginTop: 14 }}>
            <div>
              <WeekGoals date={date} />
              <DayView date={date} today={today} settings={settings} />
            </div>
            <div>
              {date === today && <Challenges date={date} />}
              <button className="card tap" style={{ marginTop: 14 }} onClick={() => ui.open({ type: 'revisao', date: date > today ? date : addDays(today, 1) })}>
                <div className="ttl">Conferir {dayWord(date > today ? date : addDays(today, 1), today)}</div>
                <div className="row"><span className="meta grow">Já vem montado · leva 1 minuto</span><span className="link">Abrir ›</span></div>
              </button>
              <p className="sub" style={{ marginTop: 12 }}>Mudanças aqui valem só para este dia. Para mudar sempre, edite o modelo em Mais › Revisões e ajustes › Modelos de dia.</p>
            </div>
          </div>
        </>
      )}
    </div>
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
          Horários se cruzam: <b>{b.title}</b> ({b.start}) começa durante <b>{a.title}</b> (até {fromMin(dayMin(a.start, settings.dayStartHour) + a.duration)}). Toque para mudar.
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
        <input type="number" min={0} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="inline-num" />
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
