import { lowerFirst } from '../../core/text';
import { StudyCard } from '../components/Study';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, formatMinutes, longDate, nowDayMin, h12, t12 } from '../../core/dates';
import { currentFocus, dueDose, visibleBlocks, type Focus } from '../../core/plan';
import type { DayPlan, PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { useDayEvents, useNow, usePersistent } from '../hooks';
import { DayClock, freeMinutes, hoursText, LineBar, Stairs } from '../components/Book';
import { DaySheet } from '../components/DaySheet';
import { useUI } from '../ui';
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
  const [showDay, setShowDay] = usePersistent('hoje:dia', false);
  useEffect(() => {
    const f = () => setShowDay(true);
    window.addEventListener('mv:open-day', f);
    return () => window.removeEventListener('mv:open-day', f);
  });

  if (!plan) return <div className="empty">Carregando…</div>;

  const wake = events.find((e) => e.type === 'wake' && !e.undone);
  const f = currentFocus(plan, now, settings.dayStartHour, wake?.ts);
  if ((f.kind === 'active' || f.kind === 'paused') && f.block) return <Fazendo settings={settings} date={date} />;

  const dose = dueDose(meds, events, date, now, settings.dayStartHour);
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
  const backupOld = !settings.lastBackupAt || now - settings.lastBackupAt > 7 * 86400_000;
  const usedFor3Days = events.length > 0;

  const st = (b: PlanBlock) => dayMin(b.start, settings.dayStartHour);
  const cands = [f.block, ...f.after].filter((b): b is PlanBlock => !!b && b.status === 'planned' && b.category !== 'sono');
  let nextB: PlanBlock | undefined = needsWake ? cands.find((b) => !/acordar|levantar/i.test(b.title)) : f.after.find((b) => b.status === 'planned' && b.category !== 'sono');
  if (!needsWake && !f.block) nextB = undefined;
  const doseAt = dose ? dayMin(dose.time, settings.dayStartHour) : undefined;
  const doseFirst = dose && (!nextB || doseAt! <= st(nextB));
  const sleepB = plan.blocks.find((b) => b.category === 'sono');
  const next = doseFirst
    ? { title: 'Remédio', time: h12(dose!.time) }
    : nextB
      ? { title: nextB.title, time: h12(nextB.start) }
      : { title: 'Dormir', time: h12(sleepB?.start ?? settings.sleepTime) };
  const free = freeMinutes(plan, now, settings.dayStartHour, settings.sleepTime);
  const nextFixed = visibleBlocks(plan).find((b) => b.kind === 'fixed' && b.status === 'planned' && !b.title.startsWith('Arrumar-se e sair') && st(b) > nm);
  const appt = nextFixed?.apptId ? appts.find((a) => a.id === nextFixed.apptId) : undefined;
  const prep = nextFixed && appt ? st(nextFixed) - (appt.prepMin ?? 0) - (appt.travelMin ?? 0) : undefined;
  const fixedFact = nextFixed
    ? prep !== undefined && prep > nm
      ? `Arrumar-se às ${t12(prep)} para ${lowerFirst(nextFixed.title)} às ${h12(nextFixed.start)}`
      : `${nextFixed.title} às ${h12(nextFixed.start)}`
    : undefined;
  const d = new Date(`${date}T12:00:00`);
  const wd = longDate(date).split(' · ')[0];
  const doy = Math.round((d.getTime() - new Date(d.getFullYear(), 0, 1, 12).getTime()) / 86400000) + 1;
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  void greet;

  const first = f.missed.find((b) => b.kind === 'anchor' || b.essential) ?? f.missed[0];
  const main = (
    <>
      <span className="sr-only">{wd}, {d.getDate()} de {MONTHS[d.getMonth()]}, página {doy}</span>
      <section className="front">
        <div className="frontleft">
          <div className="fl-clock">
            <DayClock now={now} plan={plan} dayStartHour={settings.dayStartHour} />
            <div className="freetext">
              {free > 0 ? <>Começando agora, {free >= 60 && free < 120 ? 'sobra' : 'sobram'}<b>{hoursText(free)}</b></> : <>Começando agora,<b className="full">o dia está cheio</b></>}
              {fixedFact && <span className="meta">{fixedFact}</span>}
            </div>
          </div>
          {!needsWake && first && (
            <button className="fl-retomar" onClick={() => document.getElementById('retomar')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
              Vamos retomar?<u>{first.title}</u>
            </button>
          )}
        </div>
        <div className="nowcard">
          {needsWake ? <WakeCard date={date} now={now} /> : <FocusCard date={date} settings={settings} focus={f} onStart={start} now={now} />}
        </div>
      </section>
      <figure className="pathbox">
        <Stairs plaque next={next.title} time={next.time} onNext={() => setShowDay(true)} />
        <figcaption>O caminho de hoje</figcaption>
      </figure>
      <button className="rowlink" onClick={() => setShowDay(true)}>Ver o dia inteiro</button>
    </>
  );

  const side = (
    <>
      {!needsWake && f.missed.length > 0 && <RetomarCard date={date} missed={f.missed} />}

      {!needsWake && f.kind !== 'night' && <StudyCard date={date} />}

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
          <div className="ttl" style={{ marginTop: 4 }}>{settings.lastBackupAt ? `Última cópia há ${Math.floor((now - settings.lastBackupAt) / 86400_000)} dias.` : 'Você ainda não fez uma cópia de segurança.'} Leva 10 segundos.</div>
        </button>
      )}

      <div className="linkrow">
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
    <div className="hoje">
      <div className="cols">
        <div>{main}</div>
        <div>{side}</div>
      </div>
      {showDay && <DaySheet date={date} settings={settings} onClose={() => setShowDay(false)} />}
    </div>
  );
}

/* ---------- Acordei ---------- */

function WakeCard({ date, now }: { date: string; now: number }) {
  const ui = useUI();
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const [t0] = useState(() => Date.now());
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
    }, msg ?? `Bom dia. Acordou às ${t12(new Date().getHours() * 60 + new Date().getMinutes())}`);
  const left = Math.max(0, 2 - (now - t0) / 60000);
  return (
    <div className="nowin">
      <div className="nowtop"><span>Agora</span><span>{left > 0 ? `falta ${Math.max(1, Math.ceil(left))} min` : ''}</span></div>
      <h2>Sente na cama</h2>
      <div className="nowsub"><span>Pés no chão, banheiro.</span></div>
      <LineBar frac={(now - t0) / 120000} />
      <button className="btn primary big" onClick={() => wake()}>Levantei</button>
      {pos && (
        <div className="quietrow">
          <button className="link" onClick={() => wake(() => A.changeTemplate(date, pos.id), 'Dia de pós-plantão')}>Hoje é pós-plantão</button>
        </div>
      )}
    </div>
  );
}

/* ---------- Vamos retomar? ---------- */

function RetomarCard({ date, missed }: { date: string; missed: PlanBlock[] }) {
  const ui = useUI();
  const first = missed.find((b) => b.kind === 'anchor' || b.essential) ?? missed[0];
  const names = missed.slice(0, 3).map((b) => lowerFirst(b.title)).join(', ') + (missed.length > 3 ? ` e mais ${missed.length - 3}` : '');
  return (
    <div className="card retomar" id="retomar">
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

const dur = (m: number) => (m < 60 ? `${Math.max(1, Math.round(m))} min` : formatMinutes(Math.round(m)));

/* ---------- o cartão grande do agora ---------- */

function FocusCard({ date, settings, focus: f, onStart, now }: { date: string; settings: Settings; focus: Focus; onStart: (b: PlanBlock) => void; now: number }) {
  const ui = useUI();
  const b = f.block;
  const sleepNow = () => ui.run(() => A.logSleepStart(), 'Boa noite. Registrado.');

  if (f.kind === 'night' && !b) {
    return (
      <div className="nowin">
        <div className="nowtop"><span>Agora</span></div>
        <h2>Hora de desacelerar</h2>
        <div className="nowsub"><span>Dormir às {h12(settings.sleepTime)}. O que ficou para trás espera amanhã.</span></div>
        <button className="btn primary big" onClick={sleepNow}>Vou dormir</button>
      </div>
    );
  }
  if (f.kind === 'ended' || !b) {
    return (
      <div className="nowin">
        <div className="nowtop"><span>Agora</span></div>
        <h2>Nada mais planejado</h2>
        <div className="nowsub"><span>Tempo livre até dormir às {h12(settings.sleepTime)}. Descanso também é parte do plano.</span></div>
      </div>
    );
  }

  const late = f.kind === 'late';
  const short = late && b.duration >= 10;
  const nm = nowDayMin(now, date, settings.dayStartHour);
  const s0 = dayMin(b.start, settings.dayStartHour);
  const inWindow = nm >= s0 && nm < s0 + b.duration;
  const right = f.kind === 'upcoming' && f.minutesUntil !== undefined
    ? `em ${dur(f.minutesUntil)}`
    : late && !inWindow
      ? `era às ${h12(b.start)}`
      : inWindow
        ? `${s0 + b.duration - nm < 120 ? 'faltam' : 'falta'} ${dur(s0 + b.duration - nm)}`.replace(/^faltam (1 min)$/, 'falta $1')
        : `${b.duration} min`;
  const subLeft = b.firstStep ? `Primeiro passo: ${lowerFirst(b.firstStep)}` : f.kind === 'night' ? 'Antes de dormir' : late ? 'Ainda dá tempo.' : `${h12(b.start)} · ${b.duration} min`;
  return (
    <div className="nowin">
      <div className="nowtop"><span>{f.kind === 'upcoming' ? 'Daqui a pouco' : 'Agora'}</span><span>{right}</span></div>
      <h2>{b.title}</h2>
      <div className="nowsub"><span>{subLeft}</span></div>
      <LineBar frac={inWindow ? (nm - s0) / b.duration : late ? 1 : 0} />
      {b.timed || late ? (
        <button className="btn primary big" onClick={() => onStart(b)}>Comecei</button>
      ) : (
        <button className="btn primary big" onClick={() => ui.run(() => A.finishBlock(date, b.id), `Feito: ${b.title}`)}>Feito</button>
      )}
      <div className="quietrow">
        {(b.timed || late) && <button className="link" onClick={() => ui.run(() => A.finishBlock(date, b.id), `Registrado como feito: ${b.title}`)}>Já fiz</button>}
        {short && <button className="link" onClick={() => ui.run(() => A.startShort(date, b.id), 'Versão curta: metade do tempo')}>Versão curta</button>}
        <button className="link" onClick={() => ui.open({ type: 'move', date, blockId: b.id })}>Mudar horário</button>
        {f.kind === 'night' && <button className="link" onClick={sleepNow}>Vou dormir</button>}
      </div>
    </div>
  );
}
