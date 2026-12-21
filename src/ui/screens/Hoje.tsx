import { lowerFirst } from '../../core/text';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, longDate, nowDayMin, toMin } from '../../core/dates';
import { currentFocus, dueDose, visibleBlocks, waterToday } from '../../core/plan';
import type { DayPlan, PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { useDayEvents, useNow } from '../hooks';
import { useUI } from '../ui';
import { CAT_COLOR } from '../colors';
import { Fazendo } from './Piloto';

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function Hoje({ settings, date }: { settings: Settings; date: string }) {
  const ui = useUI();
  const now = useNow(1000);
  const [plan, setPlan] = useState<DayPlan>();
  const live = useLiveQuery(() => db.plans.get(date), [date]);
  useEffect(() => {
    if (live) setPlan(live);
    else A.ensurePlan(date).then(setPlan);
  }, [live, date]);
  const events = useDayEvents(date);
  const meds = useLiveQuery(() => db.meds.toArray(), [], []);
  const tomorrow = addDays(date, 1);
  const tomorrowPlan = useLiveQuery(() => db.plans.get(tomorrow), [tomorrow]);

  if (!plan) return <div className="empty">Carregando…</div>;

  const f = currentFocus(plan, now, settings.dayStartHour);
  if ((f.kind === 'active' || f.kind === 'paused') && f.block) return <Fazendo settings={settings} date={date} />;

  const dose = dueDose(meds, events, date, now, settings.dayStartHour);
  const water = waterToday(events, date);
  const defaultWater = settings.waterContainers.find((c) => c.id === settings.defaultWaterId) ?? settings.waterContainers[0];
  const nm = nowDayMin(now, date, settings.dayStartHour);
  const reviewDue = nm >= dayMin(settings.reviewTime, settings.dayStartHour) && !tomorrowPlan?.reviewed;

  const start = (b: PlanBlock) =>
    ui.run(async () => {
      if (b.kind === 'anchor' && b.category === 'autocuidado') await A.logWake();
      return A.startBlock(date, b.id);
    }, `Começou: ${b.title}`);

  const hour = new Date(now).getHours();
  const greet = hour < 12 && hour >= 4 ? 'Bom dia' : hour < 18 && hour >= 12 ? 'Boa tarde' : 'Boa noite';
  const waterGoal = settings.waterGoalMl ?? 2000;
  const litros = (ml: number) => (ml / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  const main = (
    <>
      <button className={`priority${plan.priority ? '' : ' empty-p'}`} onClick={() => ui.open({ type: 'priority', date })}>
        <span className="label">Prioridade de hoje</span>
        <div className="ttl">{plan.priority?.text ?? 'Escolher uma prioridade'}</div>
      </button>

      <ClockRow plan={plan} now={now} settings={settings} focus={f} />

      <FocusCard date={date} settings={settings} focus={f} onStart={start} />
    </>
  );

  const side = (
    <>
      <div className="grid2" style={{ marginBottom: 12 }}>
        <button
          className="tile"
          onClick={() => (defaultWater ? ui.run(() => A.logWater(defaultWater.ml, defaultWater.id), `+${defaultWater.ml} ml de água`) : ui.open({ type: 'water' }))}
          onContextMenu={(e) => {
            e.preventDefault();
            ui.open({ type: 'water' });
          }}
        >
          <span>Água · {litros(water)} de {litros(waterGoal)} L</span>
          <b>+ {defaultWater ? defaultWater.name : 'Água'}</b>
        </button>
        {dose ? (
          <button className="tile" onClick={() => ui.run(() => A.logDose(dose), `Registrado: ${dose.meds.map((m) => m.name).join(', ')} (${dose.time})`)}>
            <span>Remédio das {dose.time}</span>
            <b>Tomei</b>
          </button>
        ) : (
          <button className="tile" onClick={() => ui.goPage('saude-meds')}>
            <span>Remédios</span>
            <b>{meds.length ? 'Em dia' : 'Cadastrar'}</b>
          </button>
        )}
      </div>
      {water > 0 && (
        <div className="row" style={{ justifyContent: 'flex-end', margin: '-4px 2px 10px' }}>
          <button className="link small" onClick={() => ui.open({ type: 'water' })}>Água: outra quantidade ou corrigir</button>
        </div>
      )}

      {reviewDue && (
        <button className="card tap" style={{ marginBottom: 12 }} onClick={() => ui.open({ type: 'revisao', date: tomorrow })}>
          <span className="label">Planejar amanhã</span>
          <div className="ttl" style={{ marginTop: 4 }}>Seu amanhã já está montado. Revise em poucos minutos.</div>
          <div className="meta" style={{ marginTop: 2 }}>Se não revisar, ele segue o modelo padrão.</div>
        </button>
      )}

      <div className="linkrow">
        <button className="link" onClick={() => ui.openDay(date)}>Ver e reorganizar o dia</button>
        <button className="link" onClick={() => ui.open({ type: 'ajuda' })}>Preciso de ajuda</button>
      </div>

      {!isStandalone() && (
        <p className="meta" style={{ marginTop: 18, textAlign: 'center' }}>
          Dica: no Safari, toque em Compartilhar → “Adicionar à Tela de Início” para usar como app.
        </p>
      )}
    </>
  );

  return (
    <div>
      <div className="top">
        <div>
          <div className="sub" style={{ marginTop: 0, marginBottom: 2 }}>{longDate(date)}</div>
          <h1>{greet}{settings.name ? `, ${settings.name}` : ''}</h1>
        </div>
        <span className="meta" style={{ paddingTop: 26, textAlign: 'right' }}>{plan.templateName}</span>
      </div>
      <div className="cols">
        <div>{main}</div>
        <div>{side}</div>
      </div>
    </div>
  );
}

/* ---------- relógio de 12 h ---------- */

const C = 90;
const R = 68;
function pt(min: number, r: number): [number, number] {
  const a = ((min % 720) / 720) * Math.PI * 2 - Math.PI / 2;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}
function arc(m1: number, m2: number, r: number) {
  const [x1, y1] = pt(m1, r);
  const [x2, y2] = pt(m2, r);
  const large = m2 - m1 > 360 ? 1 : 0;
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

/** Relógio de 12 horas: a parte que já passou fica colorida, e cada atividade aparece com a sua cor. */
function ClockRow({ plan, now, settings, focus: f }: { plan: DayPlan; now: number; settings: Settings; focus: ReturnType<typeof currentFocus> }) {
  const d = new Date(now);
  const clockMin = d.getHours() * 60 + d.getMinutes();
  const halfStart = clockMin < 720 ? 0 : 720;
  const nowIn = clockMin - halfStart;
  const blocks = visibleBlocks(plan).filter((b) => b.status !== 'skipped' && b.category !== 'sono');
  const arcs = blocks
    .map((b) => {
      const s = toMin(b.start);
      const e = s + b.duration;
      const a1 = Math.max(s, halfStart) - halfStart;
      const a2 = Math.min(e, halfStart + 720) - halfStart;
      return { b, a1, a2 };
    })
    .filter((x) => x.a2 - x.a1 >= 3);
  const [hx, hy] = pt(nowIn, R - 8);
  const [ex, ey] = pt(nowIn, R + 13);
  const elapsed = nowIn > 1 ? `M${C} ${C} L${C} ${C - R - 13} A${R + 13} ${R + 13} 0 ${nowIn > 360 ? 1 : 0} 1 ${ex.toFixed(1)} ${ey.toFixed(1)} Z` : '';
  const upcoming = visibleBlocks(plan)
    .filter((b) => (b.status === 'planned' || b.status === 'paused') && b.category !== 'sono' && dayMin(b.start, settings.dayStartHour) + b.duration > nowDayMin(now, plan.date, settings.dayStartHour))
    .slice(0, 3);
  const label = (b: PlanBlock) => (f.block?.id === b.id && f.kind !== 'upcoming' ? 'Agora' : b.start);
  const hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const labelLow = nowIn < 150 || nowIn > 570;
  return (
    <div className="clockrow">
      <svg width="172" height="172" viewBox="0 0 180 180" role="img" aria-label={`Relógio do dia. Agora ${hh}.`}>
        <circle cx={C} cy={C} r={R + 13} fill="#fff" />
        {elapsed && <path d={elapsed} fill="#e9f0eb" />}
        <circle cx={C} cy={C} r={R} fill="none" stroke="#efece5" strokeWidth={13} />
        {arcs.map(({ b, a1, a2 }) => (
          <path key={b.id} d={arc(a1 + 1, a2 - 1, R)} fill="none" stroke={CAT_COLOR[b.category]} strokeWidth={13} opacity={b.status === 'done' || b.status === 'partial' ? 0.45 : 1} />
        ))}
        {Array.from({ length: 12 }, (_, h) => {
          const [x1, y1] = pt(h * 60, R + 18);
          const [x2, y2] = pt(h * 60, R + 13);
          return <line key={h} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#b9c2bc" strokeWidth={h % 3 === 0 ? 2 : 1.2} />;
        })}
        <line x1={C} y1={C} x2={hx} y2={hy} stroke="#2e3a35" strokeWidth={2.5} strokeLinecap="round" />
        <circle cx={C} cy={C} r={4} fill="#2e3a35" />
        <text x={C} y={labelLow ? C + 34 : C - 24} textAnchor="middle" fontSize="15" fontWeight="700" fill="#2e3a35">{hh}</text>
      </svg>
      <div className="clocklist">
        {upcoming.map((b) => (
          <div key={b.id}>
            <i style={{ background: CAT_COLOR[b.category] }} />
            <div>
              <span>{label(b)}</span>
              <b>{b.title}</b>
            </div>
          </div>
        ))}
        {!upcoming.length && <div className="meta">Nada mais planejado hoje.</div>}
      </div>
    </div>
  );
}

/* ---------- o cartão grande do agora ---------- */

function FocusCard({ date, settings, focus: f, onStart }: { date: string; settings: Settings; focus: ReturnType<typeof currentFocus>; onStart: (b: PlanBlock) => void }) {
  const ui = useUI();
  const b = f.block;

  if (f.kind === 'ended' || !b) {
    return (
      <div className="focus">
        <span className="pill">Agora</span>
        <h2>Seu dia planejado terminou.</h2>
        <p>Dormir às {settings.sleepTime}. Descanso também é parte do plano.</p>
      </div>
    );
  }

  const late = f.kind === 'late';
  const short = late && b.duration >= 10;
  return (
    <div className="focus on">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className={`pill${late ? ' warn' : ''}`}>{f.kind === 'upcoming' ? `A seguir · ${b.start}` : late ? `Era às ${b.start}` : `Agora · ${b.start}`}</span>
        <span className="meta">{b.duration} min</span>
      </div>
      <h2>{b.title}</h2>
      {b.firstStep && <p>Primeiro passo: {lowerFirst(b.firstStep)}</p>}
      {f.kind === 'upcoming' && f.minutesUntil !== undefined && <p className="meta" style={{ marginTop: 4 }}>Em {f.minutesUntil} min. Pode começar antes, se quiser.</p>}
      {late && <p className="meta" style={{ marginTop: 4 }}>Ainda cabe. {short ? 'Pode fazer a versão curta.' : ''}</p>}
      {b.timed || late ? (
        <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => onStart(b)}>Comecei</button>
      ) : (
        <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => ui.run(() => A.finishBlock(date, b.id), `Feito: ${b.title}`)}>Feito</button>
      )}
      <div className="linkrow" style={{ marginTop: 6 }}>
        {short && <button className="link" onClick={() => ui.run(() => A.startShort(date, b.id), 'Versão curta: metade do tempo')}>Versão curta</button>}
        <button className="link" onClick={() => ui.openDay(date)}>Mudar horário</button>
      </div>
    </div>
  );
}
