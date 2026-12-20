import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, hhmmOfTs, longDate, monthName, parseYmd, weekdayName, ymd } from '../../core/dates';
import { computeTimer } from '../../core/timer';
import { CATEGORY_LABEL, type DayPlan, type Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { IconBack, IconMic } from '../icons';
import { useDayEvents, useNow, usePersistent } from '../hooks';
import { useUI } from '../ui';

export function Agenda({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const [view, setView] = usePersistent<'dia' | 'semana' | 'mes'>('agendaView', 'dia');
  const [date, setDate] = useState(today);
  return (
    <div>
      <div className="top">
        <div><h1>Minha agenda</h1><div className="sub">{longDate(today)}</div></div>
        <button className="iconbtn" aria-label="Capturar por voz ou texto" onClick={() => ui.open({ type: 'capture' })}><IconMic /></button>
      </div>
      <div className="seg" style={{ marginBottom: 14 }}>
        {(['dia', 'semana', 'mes'] as const).map((v) => (
          <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v === 'dia' ? 'Dia' : v === 'semana' ? 'Semana' : 'Mês'}</button>
        ))}
      </div>
      {view === 'dia' && <DayView date={date} setDate={setDate} today={today} settings={settings} />}
      {view === 'semana' && <WeekView today={today} settings={settings} onPick={(d) => { setDate(d); setView('dia'); }} />}
      {view === 'mes' && <MonthView today={today} onPick={(d) => { setDate(d); setView('dia'); }} />}
    </div>
  );
}

function DayView({ date, setDate, today }: { date: string; setDate: (d: string) => void; today: string; settings: Settings }) {
  const ui = useUI();
  const now = useNow(30000);
  const live = useLiveQuery(() => db.plans.get(date), [date]);
  const [plan, setPlan] = useState<DayPlan>();
  useEffect(() => {
    if (live) setPlan(live);
    else A.ensurePlan(date).then(setPlan);
  }, [live, date]);
  const events = useDayEvents(date);
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const [pickTemplate, setPickTemplate] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!plan) return null;
  const skipped = plan.blocks.filter((b) => b.status === 'skipped');
  const shown = plan.blocks.filter((b) => b.status !== 'skipped' && (!plan.essentialMode || b.essential || b.kind === 'fixed'));

  return (
    <div>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="iconbtn plain" aria-label="Dia anterior" onClick={() => setDate(addDays(date, -1))}><IconBack /></button>
        <div className="grow" style={{ textAlign: 'center' }}>
          <b>{longDate(date)}</b>
          {date === today && <div className="sub">hoje</div>}
        </div>
        <button className="iconbtn plain" aria-label="Próximo dia" style={{ transform: 'scaleX(-1)' }} onClick={() => setDate(addDays(date, 1))}><IconBack /></button>
      </div>

      <button className={`priority${plan.priority ? '' : ' empty-p'}`} onClick={() => ui.open({ type: 'priority', date })}>
        <span className="label">Prioridade</span>
        <div className="ttl">{plan.priority?.text ?? 'Escolher'}</div>
      </button>

      <div className="section">
        <span className="label">
          {weekdayName(date)} · {plan.templateName}
          {plan.adjusted && <span className="badge" style={{ marginLeft: 8 }}>ajustado</span>}
          {plan.essentialMode && <span className="badge warn" style={{ marginLeft: 8 }}>modo essencial</span>}
        </span>
        <button className="link" style={{ whiteSpace: "nowrap" }} onClick={() => setPickTemplate(!pickTemplate)}>Editar dia</button>
      </div>
      {pickTemplate && (
        <div className="chips" style={{ marginBottom: 12 }}>
          {templates.map((t) => (
            <button key={t.id} className={`chip${t.id === plan.templateId ? ' on' : ''}`} onClick={() => { setPickTemplate(false); ui.run(() => A.changeTemplate(date, t.id), `Dia agora segue: ${t.name}`); }}>{t.name}</button>
          ))}
        </div>
      )}

      <div className="list">
        {shown.map((b) => {
          const t = b.timed || b.status !== 'planned' ? computeTimer(events, b.id, now) : undefined;
          const real = t?.startedAt ? `${hhmmOfTs(t.startedAt)}${t.endedAt ? `–${hhmmOfTs(t.endedAt)}` : ''}` : '';
          return (
            <button key={b.id} className={`li${b.status === 'done' || b.status === 'partial' ? ' done' : ''}`} onClick={() => ui.open({ type: 'block', date, blockId: b.id })}>
              <span className="time">{b.start}</span>
              <span className={`bar ${b.kind === 'anchor' ? 'anchor' : b.category}`} />
              <div className="grow">
                <div className="ttl">{b.title}</div>
                {(real || b.status === 'partial' || b.status === 'active' || b.status === 'paused') && (
                  <div className="meta">
                    {real && `real ${real}`}
                    {b.status === 'partial' && ' · parcial'}
                    {b.status === 'active' && ' · em andamento'}
                    {b.status === 'paused' && ' · pausado'}
                  </div>
                )}
              </div>
              <span className="tag">{b.kind === 'anchor' ? 'Âncora' : b.kind === 'fixed' ? 'Fixo' : b.kind === 'protected' ? CATEGORY_LABEL[b.category] : b.category === 'estudo' || b.category === 'pendencia' ? (b.category === 'pendencia' ? 'Pendência' : `${b.duration} min`) : CATEGORY_LABEL[b.category]}</span>
            </button>
          );
        })}
      </div>
      {skipped.length > 0 && <div className="sub" style={{ marginTop: 8 }}>{skipped.length} {skipped.length === 1 ? 'item ficou' : 'itens ficaram'} para outro dia.</div>}

      {!adding ? (
        <button className="btn" style={{ width: '100%', marginTop: 12 }} onClick={() => setAdding(true)}>+ Adicionar neste dia</button>
      ) : (
        <AddBlock date={date} onDone={() => setAdding(false)} />
      )}
      <button className="card tap" style={{ marginTop: 14 }} onClick={() => ui.open({ type: 'revisao', date: date > today ? date : addDays(today, 1) })}>
        <div className="ttl">{date > today ? 'Revisar este dia' : 'Planejamento de amanhã'}</div>
        <div className="row"><span className="meta grow">Modelo pronto · revisar, não reconstruir</span><span className="link">Abrir revisão ›</span></div>
      </button>
      <p className="sub" style={{ marginTop: 12 }}>Mudanças aqui valem só para este dia. Para mudar sempre, edite o modelo em Minha Vida › Rotinas.</p>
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
      <div className="btnrow">
        <button className="btn primary" disabled={!title.trim()} onClick={() => ui.run(async () => {
          if (fixed) {
            const a = await A.saveAppt({ title: title.trim(), date, start, duration, category: 'outro', prepMin: prep || undefined, source: { type: 'manual' } });
            onDone();
            return () => A.deleteAppt(a.id).then(() => undefined);
          }
          const u = await A.addBlock(date, { title: title.trim(), start, duration, category: 'outro', kind: 'flexible', timed: true });
          onDone();
          return u;
        }, fixed && prep ? `Adicionado, com aviso para se arrumar ${prep} min antes` : 'Adicionado')}>Adicionar</button>
        <button className="btn ghost" onClick={onDone}>Cancelar</button>
      </div>
    </div>
  );
}

function WeekView({ today, settings, onPick }: { today: string; settings: Settings; onPick: (d: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const plans = useLiveQuery(() => db.plans.where('date').anyOf(days).toArray(), [today], []);
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  return (
    <div className="list">
      {days.map((d) => {
        const p = plans.find((x) => x.date === d);
        const tName = p?.templateName ?? templates.find((t) => t.id === (settings.weekdayTemplate[parseYmd(d).getDay()] ?? settings.defaultTemplateId))?.name;
        const fixed = p?.blocks.filter((b) => b.kind === 'fixed' && b.status !== 'skipped') ?? [];
        return (
          <button key={d} className="li" onClick={() => onPick(d)}>
            <div style={{ width: 64 }}>
              <b style={{ textTransform: 'capitalize' }}>{weekdayName(d).slice(0, 3)}</b>
              <div className="meta">{parseYmd(d).getDate()}/{parseYmd(d).getMonth() + 1}</div>
            </div>
            <div className="grow">
              <div style={{ fontWeight: 600 }}>{tName}</div>
              <div className="meta">
                {p?.priority ? `Prioridade: ${p.priority.text}` : 'Sem prioridade'}
                {fixed.length ? ` · ${fixed.map((b) => `${b.start} ${b.title}`).join(', ')}` : ''}
              </div>
            </div>
            {p?.reviewed && <span className="badge">revisado</span>}
          </button>
        );
      })}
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
