import { lowerFirst } from '../../core/text';
import { StudyCard } from '../components/Study';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, formatMinutes, fromMin, longDate, nowDayMin, toMin } from '../../core/dates';
import { currentFocus, dueDose, visibleBlocks, waterToday, type Focus } from '../../core/plan';
import type { Appt, DayPlan, PlanBlock, Settings } from '../../core/types';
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
  const appts = useLiveQuery(() => db.appts.where('date').equals(date).toArray(), [date], []);
  const tomorrow = addDays(date, 1);
  const tomorrowPlan = useLiveQuery(() => db.plans.get(tomorrow), [tomorrow]);

  if (!plan) return <div className="empty">Carregando…</div>;

  const wake = events.find((e) => e.type === 'wake' && !e.undone);
  const f = currentFocus(plan, now, settings.dayStartHour, wake?.ts);
  if ((f.kind === 'active' || f.kind === 'paused') && f.block) return <Fazendo settings={settings} date={date} />;

  const dose = dueDose(meds, events, date, now, settings.dayStartHour);
  const water = waterToday(events, date);
  const defaultWater = settings.waterContainers.find((c) => c.id === settings.defaultWaterId) ?? settings.waterContainers[0];
  const nm = nowDayMin(now, date, settings.dayStartHour);
  const reviewDue = nm >= dayMin(settings.reviewTime, settings.dayStartHour) && !tomorrowPlan?.reviewed;
  const hour = new Date(now).getHours();
  const touched = plan.blocks.some((b) => b.status !== 'planned' && b.status !== 'skipped');
  const needsWake = !wake && !touched && hour >= settings.dayStartHour && hour < 15 && f.kind !== 'night';

  const start = (b: PlanBlock) =>
    ui.run(async () => {
      if (b.kind === 'anchor' && b.category === 'autocuidado' && !wake) await A.logWake();
      return A.startBlock(date, b.id);
    }, `Começou: ${b.title}`);

  const greet = hour < 12 && hour >= 4 ? 'Bom dia' : hour < 18 && hour >= 12 ? 'Boa tarde' : 'Boa noite';
  const waterGoal = settings.waterGoalMl ?? 2000;
  const litros = (ml: number) => (ml / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const backupOld = !settings.lastBackupAt || now - settings.lastBackupAt > 7 * 86400_000;
  const usedFor3Days = events.length > 0;

  const main = (
    <>
      <button className={`priority${plan.priority ? '' : ' empty-p'}`} onClick={() => ui.open({ type: 'priority', date })}>
        <span className="label">Prioridade de hoje</span>
        <div className="ttl">{plan.priority?.text ?? 'Escolher uma prioridade'}</div>
      </button>

      <ClockRow plan={plan} now={now} settings={settings} focus={f} appts={appts} />

      {needsWake ? <WakeCard date={date} /> : <FocusCard date={date} settings={settings} focus={f} onStart={start} />}

      {!needsWake && f.after.length > 0 && (
        <div className="after">
          <span className="label">Depois</span>
          {f.after.map((b) => (
            <button key={b.id} className="afteritem" onClick={() => ui.open({ type: 'move', date, blockId: b.id })}>
              <i style={{ background: CAT_COLOR[b.category] }} />
              <span className="time">{b.start}</span>
              <span className="grow">{b.title}</span>
            </button>
          ))}
        </div>
      )}

      {!needsWake && f.missed.length > 0 && <RetomarCard date={date} missed={f.missed} />}

      {!needsWake && f.kind !== 'night' && <StudyCard date={date} />}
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
          <span className="label">Amanhã</span>
          <div className="ttl" style={{ marginTop: 4 }}>Seu amanhã já está pronto. Confira em 1 minuto.</div>
          <div className="meta" style={{ marginTop: 2 }}>Se não conferir, ele segue o modelo padrão.</div>
        </button>
      )}

      {backupOld && usedFor3Days && (
        <button className="card tap" style={{ marginBottom: 12 }} onClick={() => ui.goPage('ajustes')}>
          <span className="label">Seus dados</span>
          <div className="ttl" style={{ marginTop: 4 }}>{settings.lastBackupAt ? `Último backup há ${Math.floor((now - settings.lastBackupAt) / 86400_000)} dias.` : 'Você ainda não fez backup.'} Leva 10 segundos.</div>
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

/* ---------- Acordei ---------- */

function WakeCard({ date }: { date: string }) {
  const ui = useUI();
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const pos = templates.find((t) => t.name === 'Pós-plantão');
  const wake = (extra?: () => Promise<unknown>, msg?: string) =>
    ui.run(async () => {
      const u = await A.wokeUp();
      let u2: (() => Promise<void>) | undefined;
      if (extra) u2 = (await extra()) as typeof u2;
      return async () => {
        if (u2) await u2();
        await u();
      };
    }, msg ?? `Bom dia. Acordou às ${fromMin(new Date().getHours() * 60 + new Date().getMinutes())}`);
  return (
    <div className="focus on">
      <span className="pill">Agora</span>
      <h2>Acordou?</h2>
      <p>Toque assim que levantar. O primeiro passo vem em seguida.</p>
      <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => wake()}>Acordei</button>
      <div className="chips" style={{ marginTop: 10 }}>
        <button className="chip" onClick={() => wake(() => A.setEssentialMode(date, true), 'Dia leve: só o essencial')}>Dormi mal · dia leve</button>
        {pos && <button className="chip" onClick={() => wake(() => A.changeTemplate(date, pos.id), 'Dia de pós-plantão')}>Pós-plantão</button>}
      </div>
    </div>
  );
}

/* ---------- Vamos retomar? ---------- */

function RetomarCard({ date, missed }: { date: string; missed: PlanBlock[] }) {
  const ui = useUI();
  const first = missed.find((b) => b.kind === 'anchor' || b.essential) ?? missed[0];
  const names = missed.slice(0, 3).map((b) => lowerFirst(b.title)).join(', ') + (missed.length > 3 ? ` e mais ${missed.length - 3}` : '');
  return (
    <div className="card retomar">
      <span className="label">Vamos retomar?</span>
      <p style={{ margin: '4px 0 12px' }}>Ficou para trás: {names}. Sem problema.</p>
      <div className="stack">
        <button className="btn" onClick={() => ui.run(() => A.startShort(date, first.id), `Começou: ${first.title} (versão curta)`)}>Fazer agora: {lowerFirst(first.title)}</button>
        <button className="btn" onClick={() => ui.run(async () => { const u1 = await A.setEssentialMode(date, true); const u2 = await A.letGo(date, missed.filter((b) => !b.essential).map((b) => b.id)); return async () => { await u2(); await u1(); }; }, 'Só o essencial hoje')}>Fazer só o essencial</button>
        <button className="btn" onClick={() => ui.open({ type: 'ajuda', mode: 'recomecar' })}>Reorganizar a partir de agora</button>
      </div>
      <button className="link small" style={{ marginTop: 8 }} onClick={() => ui.run(() => A.letGo(date, missed.map((b) => b.id)), 'Ficaram para outro dia')}>Deixar para outro dia</button>
    </div>
  );
}

/* ---------- relógio de 12 h ---------- */

const C = 90;
const R = 66;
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
function wedge(m1: number, m2: number, r: number) {
  const [x1, y1] = pt(m1, r);
  const [x2, y2] = pt(m2, r);
  return `M${C} ${C} L${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 ${m2 - m1 > 360 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}
const dur = (m: number) => (m < 60 ? `${Math.max(1, Math.round(m))} min` : formatMinutes(Math.round(m)));

/**
 * Relógio de 12 horas para PERCEBER o tempo: o que já passou fica colorido, a fatia escura
 * é o tempo que ainda resta da atividade de agora, e o ponto marca o próximo compromisso.
 * Ao lado, só fatos de tempo (o "o quê" fica no cartão grande, sem repetir).
 */
function ClockRow({ plan, now, settings, focus: f, appts }: { plan: DayPlan; now: number; settings: Settings; focus: Focus; appts: Appt[] }) {
  const d = new Date(now);
  const clockMin = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  const halfStart = clockMin < 720 ? 0 : 720;
  const nowIn = clockMin - halfStart;
  const nm = nowDayMin(now, plan.date, settings.dayStartHour);
  const st = (b: PlanBlock) => dayMin(b.start, settings.dayStartHour);
  const blocks = visibleBlocks(plan).filter((b) => b.status !== 'skipped' && b.category !== 'sono' && !b.inside);
  const arcs = blocks
    .map((b) => {
      const s0 = toMin(b.start);
      const a1 = Math.max(s0, halfStart) - halfStart;
      const a2 = Math.min(s0 + b.duration, halfStart + 720) - halfStart;
      return { b, a1, a2 };
    })
    .filter((x) => x.a2 - x.a1 >= 3);

  // atividade de agora (horário em curso) e quanto falta
  const cur = f.block && (f.kind === 'now' || f.kind === 'late' || f.kind === 'night') && st(f.block) <= nm && st(f.block) + f.block.duration > nm ? f.block : undefined;
  const curLeft = cur ? st(cur) + cur.duration - nm : 0;
  // próximo compromisso fixo (consulta, plantão...) e a hora de se arrumar/sair
  const nextFixed = visibleBlocks(plan).find((b) => b.kind === 'fixed' && b.status === 'planned' && !b.title.startsWith('Arrumar-se e sair') && st(b) > nm);
  const appt = nextFixed?.apptId ? appts.find((a) => a.id === nextFixed.apptId) : undefined;
  const prepStart = nextFixed && appt ? st(nextFixed) - (appt.prepMin ?? 0) - (appt.travelMin ?? 0) : undefined;
  const leave = nextFixed && appt?.travelMin ? st(nextFixed) - appt.travelMin : undefined;
  const sleep = plan.blocks.find((b) => b.category === 'sono');
  const toSleep = sleep ? st(sleep) - nm : undefined;
  const nextB = !cur && !(f.block && (f.kind === 'now' || f.kind === 'late' || f.kind === 'night')) ? [f.block, ...f.after].find((b) => b && st(b) > nm) : undefined;
  const nextStart = nextB ? st(nextB) : undefined;

  const hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const [hx, hy] = pt(nowIn, R - 10);
  const [ex, ey] = pt(nowIn, R + 12);
  const elapsed = nowIn > 1 ? `M${C} ${C} L${C} ${C - R - 12} A${R + 12} ${R + 12} 0 ${nowIn > 360 ? 1 : 0} 1 ${ex.toFixed(1)} ${ey.toFixed(1)} Z` : '';
  const curEnd = cur ? Math.min(nowIn + curLeft, 720) : 0;
  const fixedAt = nextFixed ? toMin(nextFixed.start) - halfStart : undefined;
  const fixedDot = fixedAt !== undefined && fixedAt >= 0 && fixedAt < 720 ? pt(fixedAt, R + 12) : undefined;

  const facts: [string, string][] = [];
  const lateFocus = !cur && f.block && (f.kind === 'now' || f.kind === 'late' || f.kind === 'night') ? f.block : undefined;
  if (lateFocus) facts.push([`Se começar agora`, `termina às ${fromMin(Math.ceil(nm) + lateFocus.duration)}`]);
  else if (cur) facts.push([`Faltam ${dur(curLeft)}`, `${lowerFirst(cur.title)} vai até ${fromMin(st(cur) + cur.duration)}`]);
  else if (nextB && nextStart !== undefined) facts.push([`Próxima às ${fromMin(nextStart)}`, `${lowerFirst(nextB.title)} · em ${dur(nextStart - nm)}`]);
  if (nextFixed) facts.push([`${nextFixed.title} às ${nextFixed.start}`, `em ${dur(st(nextFixed) - nm)}`]);
  if (prepStart !== undefined && prepStart > nm) facts.push([`Arrumar-se às ${fromMin(prepStart)}`, leave !== undefined ? `sair de casa às ${fromMin(leave)}` : `para chegar às ${nextFixed!.start}`]);
  if (toSleep !== undefined && facts.length < 3) facts.push(toSleep > 0 ? [`Dormir às ${sleep!.start}`, `em ${dur(toSleep)}`] : ['Hora de dormir', `era às ${sleep!.start}`]);

  return (
    <div className="clockrow">
      <svg width="150" height="150" viewBox="0 0 180 180" role="img" aria-label={`Relógio do dia. Agora ${hh}.${cur ? ` Faltam ${dur(curLeft)} de ${cur.title}.` : ''}`}>
        <circle cx={C} cy={C} r={R + 14} fill="#fff" />
        {elapsed && <path d={elapsed} fill="#e9f0eb" />}
        {cur && <path d={wedge(nowIn, curEnd, R - 7)} fill={CAT_COLOR[cur.category]} opacity={0.22} />}
        <circle cx={C} cy={C} r={R} fill="none" stroke="#efece5" strokeWidth={12} />
        {arcs.map(({ b, a1, a2 }) => {
          const past = a2 <= nowIn;
          return <path key={b.id} d={arc(a1 + 1, a2 - 1, R)} fill="none" stroke={CAT_COLOR[b.category]} strokeWidth={cur?.id === b.id ? 16 : 12} opacity={past ? 0.3 : 1} />;
        })}
        {[0, 3, 6, 9].map((h) => {
          const [x, y] = pt(h * 60, R - 22);
          return <text key={h} x={x} y={y + 4} textAnchor="middle" fontSize="11" fill="#9aa59f">{h === 0 ? 12 : h}</text>;
        })}
        {fixedDot && <circle cx={fixedDot[0]} cy={fixedDot[1]} r={5} fill="#2e3a35" stroke="#fff" strokeWidth={2} />}
        <line x1={C} y1={C} x2={hx} y2={hy} stroke="#2e3a35" strokeWidth={2.5} strokeLinecap="round" />
        <circle cx={C} cy={C} r={4} fill="#2e3a35" />
        <text x={C} y={C + 30} textAnchor="middle" fontSize="15" fontWeight="700" fill="#2e3a35">{hh}</text>
      </svg>
      <div className="clockfacts">
        {facts.map(([a, b]) => (
          <div key={a}>
            <b>{a}</b>
            <span>{b}</span>
          </div>
        ))}
        {!facts.length && <div><b>Nada marcado agora</b><span>tempo livre</span></div>}
      </div>
    </div>
  );
}

/* ---------- o cartão grande do agora ---------- */

function FocusCard({ date, settings, focus: f, onStart }: { date: string; settings: Settings; focus: Focus; onStart: (b: PlanBlock) => void }) {
  const ui = useUI();
  const b = f.block;
  const sleepNow = () => ui.run(() => A.logSleepStart(), 'Boa noite. Registrado.');

  if (f.kind === 'night' && !b) {
    return (
      <div className="focus on">
        <span className="pill">Fim do dia</span>
        <h2>Hora de desacelerar.</h2>
        <p>Dormir às {settings.sleepTime}. O que ficou para trás espera amanhã.</p>
        <button className="btn primary big" style={{ marginTop: 14 }} onClick={sleepNow}>Vou dormir</button>
      </div>
    );
  }
  if (f.kind === 'ended' || !b) {
    return (
      <div className="focus">
        <span className="pill">Agora</span>
        <h2>Nada mais planejado agora.</h2>
        <p>Tempo livre até dormir às {settings.sleepTime}. Descanso também é parte do plano.</p>
      </div>
    );
  }

  const late = f.kind === 'late';
  const short = late && b.duration >= 10;
  const pill = f.kind === 'night' ? 'Antes de dormir' : f.kind === 'upcoming' ? `A seguir · ${b.start}` : late ? `Era às ${b.start}` : `Agora · ${b.start}`;
  return (
    <div className="focus on">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className={`pill${late ? ' warn' : ''}`}>{pill}</span>
        <span className="meta">{b.duration} min</span>
      </div>
      <h2>{b.title}</h2>
      {b.firstStep && <p>Primeiro passo: {lowerFirst(b.firstStep)}</p>}
      {f.kind === 'upcoming' && f.minutesUntil !== undefined && <p className="meta" style={{ marginTop: 4 }}>Em {dur(f.minutesUntil)}. Pode começar antes, se quiser.</p>}
      {late && <p className="meta" style={{ marginTop: 4 }}>Ainda dá tempo.{short ? ' Se preferir, faça a versão curta.' : ''}</p>}
      {b.timed || late ? (
        <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => onStart(b)}>Comecei</button>
      ) : (
        <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => ui.run(() => A.finishBlock(date, b.id), `Feito: ${b.title}`)}>Feito</button>
      )}
      <div className="actions3">
        {(b.timed || late) && <button className="btn small" onClick={() => ui.run(() => A.finishBlock(date, b.id), `Registrado como feito: ${b.title}`)}>Já fiz</button>}
        {short && <button className="btn small" onClick={() => ui.run(() => A.startShort(date, b.id), 'Versão curta: metade do tempo')}>Versão curta</button>}
        <button className="btn small" onClick={() => ui.open({ type: 'move', date, blockId: b.id })}>Mudar horário</button>
        {f.kind === 'night' && <button className="btn small" onClick={sleepNow}>Vou dormir</button>}
      </div>
    </div>
  );
}
