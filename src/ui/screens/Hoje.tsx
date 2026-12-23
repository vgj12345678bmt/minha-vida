import { lowerFirst } from '../../core/text';
import { FaltaCompletar } from '../components/FaltaCompletar';
import { EnrolandoSheet, readSeen, writeSeen } from '../components/Enrolando';
import { RestartStudyCard, StudyCard, StudyNow } from '../components/Study';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { dayMin, formatMinutes, longDate, nowDayMin, h12, t12 } from '../../core/dates';
import { currentFocus, dueDose, visibleBlocks, type Focus } from '../../core/plan';
import type { DayPlan, PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { useDayEvents, useNow, usePersistent } from '../hooks';
import { freeMinutes, LineBar } from '../components/Book';
import { DaySheet } from '../components/DaySheet';
import { useUI } from '../ui';
import { Fazendo } from './Piloto';
import { computeJar, type JarLayer } from '../../core/jar';
import { TimeJar, dur as jdur } from '../components/TimeJar';
import { OrangeTree } from '../components/OrangeTree';
import { Sheet } from '../components/Sheet';
import { fromMin } from '../../core/dates';
import { setMastheadSub } from '../ui';

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function Hoje({ settings, date }: { settings: Settings; date: string }) {
  const ui = useUI();
  useRecordSeen(date);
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
  const [showDay, setShowDay] = usePersistent('hoje:dia', false);
  const [foco, setFoco] = usePersistent('hoje:foco', false);
  const [reg, setReg] = useState<number | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [tapped, setTapped] = useState<JarLayer | null>(null);
  const [seenKey, setSeenKey] = useState<string | null>(readSeen);
  useEffect(() => {
    const f = () => setShowDay(true);
    window.addEventListener('mv:open-day', f);
    return () => window.removeEventListener('mv:open-day', f);
  });

  if (!plan) return <div className="empty">Carregando…</div>;

  const wake = events.find((e) => e.type === 'wake' && !e.undone);
  const f = currentFocus(plan, now, settings.dayStartHour, wake?.ts);
  const busy = (f.kind === 'active' || f.kind === 'paused') && !!f.block;
  if (foco && !busy) queueMicrotask(() => setFoco(false));
  if (foco && busy) return <Fazendo settings={settings} date={date} />;

  const dose = dueDose(meds, events, date, now, settings.dayStartHour);
  const nm = nowDayMin(now, date, settings.dayStartHour);
  const hour = new Date(now).getHours();
  const touched = plan.blocks.some((b) => b.status !== 'planned' && b.status !== 'skipped');
  const needsWake = !wake && !touched && hour >= Math.max(4, settings.dayStartHour) && hour < 15 && f.kind !== 'night';

  const start = (b: PlanBlock) =>
    ui.run(async () => {
      if (b.kind === 'anchor' && b.category === 'autocuidado' && !wake) await A.logWake();
      return A.startBlock(date, b.id);
    }, `Começou: ${b.title}`);

  const greet = hour < 12 && hour >= 4 ? 'Bom dia' : hour < 18 && hour >= 12 ? 'Boa tarde' : 'Boa noite';
  const backupOld = !settings.lastBackupAt || now - settings.lastBackupAt > 7 * 86400_000;
  const usedFor3Days = events.some((e) => e.type !== 'seen');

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
  const taken = new Set(events.filter((e) => e.type === 'med' && !e.undone).map((e) => `${e.data?.medId}@${e.data?.time}`));
  const doseMap = new Map<string, string[]>();
  for (const m of meds.filter((x) => x.active)) for (const t of m.times) if (!taken.has(`${m.id}@${t}`) && dayMin(t, settings.dayStartHour) >= nm - 60) doseMap.set(t, [...(doseMap.get(t) ?? []), m.name]);
  const jar = computeJar({ plan, events, doses: [...doseMap].map(([time, names]) => ({ time, names })), now, sleepTime: settings.sleepTime, dayStartHour: settings.dayStartHour, wakeTs: Math.max(wake?.ts ?? 0, firstSeen(date, now, events)) });
  const cur = jar.current;
  const curB = cur?.block;
  const runLeft = cur?.running ? cur.remaining * 60000 : undefined;
  const promptKey = needsWake || !curB ? null : jar.overrunMs >= 5 * 60000 ? `over:${date}:${curB.id}` : jar.enrolandoMs >= 10 * 60000 && jar.enrolandoMs <= 90 * 60000 ? `en:${jar.enrolandoSince}` : null;
  const prompt = { open: !!promptKey && promptKey !== seenKey, dismiss: () => { if (promptKey) { writeSeen(promptKey); setSeenKey(promptKey); } } };
  void next; void free; void first;
  const jarTitle = jar.free >= 0 ? `Sobram ${jdur(jar.free).replace(' min', ' min')}` : 'Já não cabe tudo hoje';
  setTimeout(() => setMastheadSub('hoje', `${wd}, ${d.getDate()} · página ${doy}`, jarTitle), 0);
  const tree = (settings.hojeView ?? 'arvore') === 'arvore';
  const pickL = picking ? jar.layers.find((l) => l.key === picking) : undefined;
  const onPickTarget = (t?: JarLayer) => {
    const b = pickL?.block;
    setPicking(null);
    if (!b) return;
    const inside = jar.layers.filter((l) => !l.over && !l.dose && l.block !== b);
    const at = t ? t.planned - 1 : (inside[inside.length - 1]?.planned ?? jar.nowMin) + 1;
    const where = t ? `antes de ${lowerFirst(t.title)}` : 'por último';
    ui.run(() => A.moveBlockTo(date, b.id, fromMin(at)), `${b.title}: ${where}`);
  };
  const startPick = (l: JarLayer) => {
    setTapped(null);
    if (l.block?.kind === 'fixed') { ui.toast('Esta tem hora marcada. Para mudar, use Mudar horário.'); return; }
    setPicking(l.key);
  };
  const onLayer = (l: JarLayer) => {
    if (tree && !l.dose) { setTapped(l); return; }
    if (l.dose) { ui.run(async () => A.logDose({ time: l.dose!.time, meds: meds.filter((m) => l.dose!.names.includes(m.name) && m.times.includes(l.dose!.time)) }), `Tomei (${h12(l.dose.time)})`); return; }
    ui.open({ type: 'block', date, blockId: l.block!.id });
  };
  const main = (
    <>
      <span className="sr-only">{wd}, {d.getDate()} de {MONTHS[d.getMonth()]}, página {doy}</span>
      {needsWake && <div className="nowcard wake"><WakeCard date={date} now={now} /></div>}
      {fixedFact && <p className="jarfact">{fixedFact}</p>}
      {jar.layers.length > 0 && <p className="jarpace">Nesse ritmo, acaba às <b>{t12(jar.finishAt)}</b>{jar.atrasoMs >= 60000 && <span className="atraso">Tempo de atraso hoje: {jdur(Math.round(jar.atrasoMs / 60000))}</span>}{jar.free < 0 && <><br />{tree ? 'O que caiu pode ficar para outro dia. ' : 'O que passou da borda pode ficar para outro dia. '}<button className="link" onClick={() => ui.open({ type: 'ajuda', mode: 'recomecar' })}>Reorganizar</button></>}</p>}
      {tree && picking && pickL && (
        <div className="pickbar" role="status">
          <p><b>Mudar de lugar: {pickL.title}</b>Toque em quem vem logo depois. Dormir põe por último.</p>
          <button className="link" onClick={() => setPicking(null)}>Cancelar</button>
        </div>
      )}
      {tree
        ? <OrangeTree jar={jar} sleepLabel={h12(settings.sleepTime)} runningLeftMs={runLeft} picking={picking} onTap={onLayer} onPickTarget={onPickTarget} />
        : <TimeJar jar={jar} onLayer={onLayer} runningLeftMs={runLeft} />}
      {tapped && tapped.block && (() => { const b = tapped.block!; const fell = tapped.over; return (
        <Sheet onClose={() => setTapped(null)} title={b.title}>
          <p className="meta" style={{ margin: '0 0 12px' }}>{fell ? 'Caiu: não cabe mais hoje.' : `${t12(tapped.begin)} · ${jdur(tapped.duration)}`}</p>
          <div className="stack">
            {fell
              ? <button className="btn primary" onClick={() => startPick(tapped)}>Pôr de volta na árvore</button>
              : !tapped.running && <button className="btn primary" onClick={() => startPick(tapped)}>Mudar de lugar</button>}
            {!tapped.running && <button className="btn" onClick={() => { setTapped(null); ui.run(() => A.finishBlock(date, b.id), `Colhida: ${b.title}`); }}>Já fiz</button>}
            <button className="btn" onClick={() => { setTapped(null); ui.open({ type: 'move', date, blockId: b.id }); }}>{fell ? 'Plantar em outro dia' : 'Mudar horário ou deixar para outro dia'}</button>
            <button className="btn ghost" onClick={() => { setTapped(null); ui.open({ type: 'block', date, blockId: b.id }); }}>Mais opções</button>
          </div>
        </Sheet>
      ); })()}
      {prompt.open && curB && (
        <EnrolandoSheet curTitle={curB.title} overrun={jar.overrunMs >= 5 * 60000} onClose={prompt.dismiss}
          onBack={() => { prompt.dismiss(); if (cur?.running) setReg(curB.duration); else if (curB.timed || curB.duration >= 10) start(curB); else ui.run(() => A.finishBlock(date, curB.id), `Feito: ${curB.title}`); }} />
      )}
      {!needsWake && curB && (
        <div className="jarfoot nowcard">
          <span className="nowlabel">{cur.running ? 'Em andamento' : 'Agora'}</span>
          {(() => { const m = curB.studyId ? /^(.+ · Aula \d+) · (.+)$/.exec(curB.title) : null; return m
            ? <><span className="nowkicker">{m[1]}</span><h3 className="nowtitle">{m[2]}</h3></>
            : <h3 className="nowtitle">{curB.title}</h3>; })()}
          {!cur.running && curB.firstStep && <p className="nowstep">Comece por: {lowerFirst(curB.firstStep)}</p>}
          {cur.running && curB.studyId && <StudyNow id={curB.studyId} date={date} />}
          <div className="jarbtns">
            {cur.running
              ? <button className="btn primary big grow" onClick={() => { setReg(null); ui.run(() => A.finishBlock(date, curB.id), `Feito: ${curB.title}`); }}>Já terminei</button>
              : curB.timed || curB.duration >= 10
                ? <button className="btn primary big grow" onClick={() => start(curB)}>Comecei</button>
                : <button className="btn primary big grow" onClick={() => ui.run(() => A.finishBlock(date, curB.id), `Feito: ${curB.title}`)}>Feito</button>}
          </div>
          {cur.running && reg === null && <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => setReg(curB.duration)}>Registrar tempo</button>}
          {cur.running && reg !== null && (
            <div className="regtime">
              <p className="meta" style={{ margin: 0, textAlign: 'center' }}>Quanto tempo levou {lowerFirst(curB.title)}?</p>
              <div className="rtval" aria-live="polite">{jdur(reg)}</div>
              <div className="rtbtns">
                <button onClick={() => setReg(Math.max(5, reg - 5))}>−5</button>
                <button onClick={() => setReg(reg + 5)}>+5</button>
                <button onClick={() => setReg(reg + 15)}>+15</button>
                <button onClick={() => setReg(reg + 30)}>+30</button>
              </div>
              <button className="btn primary big" style={{ width: '100%' }} onClick={() => { const m = reg; setReg(null); ui.run(() => A.finishBlockAfter(date, curB.id, m), `Feito: ${curB.title} (${jdur(m)})`); }}>Registrar {jdur(reg)}</button>
              <div className="linkrow" style={{ justifyContent: 'center', marginTop: 6 }}><button className="link" onClick={() => setReg(null)}>Cancelar</button></div>
            </div>
          )}
          <div className="quietrow">
            {!cur.running && <button className="link" onClick={() => ui.run(() => A.finishBlock(date, curB.id), `Registrado como feito: ${curB.title}`)}>Já fiz</button>}
            {!cur.running && curB.studyId && <StudyNow id={curB.studyId} date={date} compact />}
            <button className="link" onClick={() => ui.open({ type: 'move', date, blockId: curB.id })}>Mudar horário</button>
            {!cur.running && <button className="link" onClick={() => ui.open({ type: 'ajuda', mode: 'travada' })}>Tá difícil</button>}
            {cur.running && <button className="link" onClick={() => setFoco(true)}>Tela de foco</button>}
            {f.kind === 'night' && <button className="link" onClick={() => ui.run(() => A.logSleepStart(), 'Boa noite. Registrado.')}>Vou dormir</button>}
          </div>
        </div>
      )}
      {!needsWake && !curB && (
        <div className="jarfoot">
          <p>{f.kind === 'night' ? `Dormir às ${h12(settings.sleepTime)}. O que ficou para trás espera amanhã.` : 'Nada mais planejado. Descanso também é parte do plano.'}</p>
          {f.kind === 'night' && <button className="btn primary big" onClick={() => ui.run(() => A.logSleepStart(), 'Boa noite. Registrado.')}>Vou dormir</button>}
        </div>
      )}
      <button className="rowlink" onClick={() => setShowDay(true)}>Ver o dia inteiro</button>
    </>
  );

  const side = (
    <>
      {!needsWake && f.missed.length > 0 && !curB && <RetomarCard date={date} missed={f.missed} />}

      <RestartStudyCard />
      {!needsWake && f.kind !== 'night' && <StudyCard date={date} onlyBehind={plan.blocks.some((b) => !!b.studyId)} />}


      <div className="linkrow">
        <button className="link" onClick={() => ui.open({ type: 'ajuda' })}>Preciso de ajuda</button>
      </div>

      <FaltaCompletar backupOld={backupOld && usedFor3Days} />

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

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function FocusCard({ date, settings, focus: f, onStart, now }: { date: string; settings: Settings; focus: Focus; onStart: (b: PlanBlock) => void; now: number }) {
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

/**
 * Primeira vez que ela abriu o app neste dia, em qualquer aparelho: o Enrolando não conta antes disso.
 * Cada aparelho registra a sua como evento 'seen' (sincronizado); vale a mais cedo.
 */
function firstSeen(date: string, now: number, events: { type: string; ts: number; undone?: boolean }[]): number {
  let local = now;
  try {
    const k = `mv:seen:${date}`;
    const v = Number(localStorage.getItem(k));
    if (v) local = v;
    else localStorage.setItem(k, String(now));
  } catch { /* sem armazenamento: conta pelo planejado */ }
  const synced = events.filter((e) => e.type === 'seen' && !e.undone).map((e) => e.ts);
  return Math.min(local, ...synced);
}

/** Guarda (uma vez por aparelho e por dia) a primeira abertura, para o outro aparelho usar o mesmo início. */
export function useRecordSeen(date: string) {
  useEffect(() => {
    void (async () => {
      let ts = Date.now();
      let device = 'web';
      try {
        ts = Number(localStorage.getItem(`mv:seen:${date}`)) || ts;
        device = localStorage.getItem('mv:device') ?? '';
        if (!device) { device = Math.random().toString(36).slice(2, 10); localStorage.setItem('mv:device', device); }
      } catch { /* */ }
      const id = `seen-${date}-${device}`;
      if (!(await db.events.get(id))) await db.events.put({ id, ts, date, type: 'seen' });
    })();
  }, [date]);
}
