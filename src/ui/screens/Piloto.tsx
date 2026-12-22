import { useEffect, useRef, useState } from 'react';
import { StudyCard } from '../components/Study';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatDuration, formatMinutes, h12, tsOf } from '../../core/dates';
import { currentFocus } from '../../core/plan';
import { computeTimer } from '../../core/timer';
import type { PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { Sheet } from '../components/Sheet';
import { IconCheck } from '../icons';
import { useDayEvents, useNow, usePersistent } from '../hooks';
import { useUI } from '../ui';
import { IdxRow, LineBar, MinuteSteps } from '../components/Book';
import { allPhrases, drawPhrase, momentOf, phraseText } from '../../core/phrases';
import { markSeen } from '../../db/phrases';

type WakeLockSentinelLike = { release: () => Promise<void> };

/** Fazendo agora: a tela Hoje vira isto quando uma atividade começa. Silenciosa, com o essencial. */
export function Fazendo({ settings, date }: { settings: Settings; date: string }) {
  const ui = useUI();
  const now = useNow(1000);
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const events = useDayEvents(date);
  const [pauseSheet, setPauseSheet] = useState<string | null>(null);
  const [keepAwake, setKeepAwake] = usePersistent('keepAwake', false);
  const lock = useRef<WakeLockSentinelLike | null>(null);

  const f = plan ? currentFocus(plan, now, settings.dayStartHour) : undefined;
  const running = f?.kind === 'active';

  useEffect(() => {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
    if (keepAwake && running && wl && !lock.current) {
      wl.request('screen').then((l) => (lock.current = l)).catch(() => {});
    }
    if ((!keepAwake || !running) && lock.current) {
      lock.current.release().catch(() => {});
      lock.current = null;
    }
  }, [keepAwake, running]);

  if (!plan || !f || !f.block) return <div className="empty">Carregando…</div>;
  const b = f.block;

  const t = computeTimer(events, b.id, now);
  const plannedMs = b.duration * 60000;
  const frac = Math.min(1, t.activeMs / Math.max(plannedMs, 1));
  const over = t.activeMs - plannedMs;
  const paused = f.kind === 'paused';
  const units = b.units;
  const unitAlert = (() => {
    if (!units || units.marks.length < 3 || paused) return null;
    const marks = [t.startedAt ?? units.marks[0], ...units.marks];
    const gaps = marks.slice(1).map((m, i) => m - marks[i]);
    const avg = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    const sinceLast = now - units.marks[units.marks.length - 1];
    return sinceLast > Math.max(avg * 3, 3 * 60000) ? Math.round(sinceLast / 60000) : null;
  })();
  const startedAt = t.startedAt ? new Date(t.startedAt).toTimeString().slice(0, 5) : b.start;
  void IconCheck;

  const elapsedMin = t.activeMs / 60000;
  const leftMin = Math.max(0, Math.ceil((plannedMs - t.activeMs) / 60000));
  const sub = b.category === 'estudo' && b.courseId ? undefined : b.firstStep;

  return (
    <div className="fazendo">
      <div className="fzhead">
        <i>{paused ? 'Pausado' : 'Fazendo agora'}</i>
        <span>{paused ? `há ${formatMinutes((now - (t.lastPauseAt ?? now)) / 60000)}` : `começou ${h12(startedAt)}`}</span>
      </div>
      <button className="fztitle" onClick={() => ui.open({ type: 'block', date, blockId: b.id })}>{b.title}</button>
      {sub && <p className="fzsub">{sub}</p>}

      <div className="cols">
        <div>
          <MinuteSteps total={b.duration} elapsed={elapsedMin} />
          <div className="nowcard fzcard">
            <div className="nowsub" style={{ color: 'var(--ink)', fontSize: 22 }}>
              <span style={{ fontFamily: 'var(--title)' }}>{over > 0 ? `${formatMinutes(over / 60000)} além do previsto` : leftMin <= 1 ? 'Falta 1 min' : `Faltam ${formatMinutes(leftMin)}`}</span>
              <span className="meta" style={{ fontSize: 16 }}>de {b.duration}</span>
            </div>
            <LineBar frac={frac} />
            {units && <p className="meta" style={{ margin: '-6px 0 10px' }}>{capital(units.label)}: {units.done}{units.target ? ` de ${units.target}` : ''}</p>}
            <div className="btnrow two" style={{ marginTop: 0 }}>
              {paused ? (
                <button className="btn primary" onClick={() => ui.run(() => A.resumeBlock(date, b.id), 'Voltou')}>Voltei</button>
              ) : (
                <button className="btn" onClick={() => ui.run(async () => { const u = await A.pauseBlock(date, b.id); setPauseSheet(b.id); return u; })}>Pausar</button>
              )}
              <button className="btn primary" onClick={() => ui.run(async () => { const u = await A.finishBlock(date, b.id); ui.open({ type: 'done', date, blockId: b.id }); return u; }, `Concluído: ${b.title}`)}>
                Concluí
              </button>
            </div>
            <span className="meta" style={{ display: 'block', textAlign: 'center', marginTop: 8 }}>{formatDuration(t.activeMs)} até agora</span>
          </div>

          <PhraseLine settings={settings} block={b} restart={!!t.startedAt && t.startedAt - tsOf(date, b.start, settings.dayStartHour) > 20 * 60000} />

          {over > 0 && !paused && (
            <div className="note" style={{ marginBottom: 12 }}>
              O tempo previsto acabou. Você decide:
              <div className="row wrap" style={{ marginTop: 10 }}>
                <button className="btn small" onClick={() => ui.run(() => A.extendBlock(date, b.id, 10), '+10 min, por decisão sua')}>Mais 10 min</button>
                <button className="btn small" onClick={() => ui.run(async () => { await A.finishBlock(date, b.id); await A.markPartial(date, b.id); }, 'Guardado. Seguindo para a próxima.')}>Guardar e seguir</button>
              </div>
            </div>
          )}

          {unitAlert && (
            <div className="note" style={{ marginBottom: 12 }}>
              Esta {units?.label === 'questões' ? 'questão' : 'unidade'} já levou {unitAlert} min, bem acima da sua média.
              <div className="row wrap" style={{ marginTop: 10 }}>
                <button className="btn small" onClick={() => { ui.open({ type: 'capture', kind: 'duvida', context: b.title }); }}>Guardar dúvida e seguir</button>
                <button className="btn small" onClick={() => ui.run(() => A.addUnit(date, b.id, units?.label), 'Ok, valeu a pena ficar')}>Vale a pena ficar</button>
              </div>
            </div>
          )}

          <div className="chips" style={{ justifyContent: 'center', margin: '4px 0 16px' }}>
            <button className="chip" onClick={() => ui.open({ type: 'capture', kind: 'duvida', context: b.title })}>Guardar dúvida</button>
            <button className="chip" onClick={() => ui.open({ type: 'ajuda' })}>Preciso de ajuda</button>
          </div>
        </div>

        <div>
          {b.category === 'estudo' && <StudyCard date={date} compact />}

          {(b.category === 'estudo' || units) && (
            <div className="card row" style={{ marginBottom: 12 }}>
              <div className="grow">
                <div className="ttl">{units ? 'Mais uma feita?' : 'Contar questões (opcional)'}</div>
                <div className="meta">Ajuda a perceber quando uma demora demais</div>
              </div>
              <button className="btn" onClick={() => ui.run(() => A.addUnit(date, b.id, units?.label ?? 'questões'))}>+1</button>
            </div>
          )}

          {b.routineId && <RoutineSteps routineId={b.routineId} date={date} blockId={b.id} />}
          {b.courseId && <CourseHere courseId={b.courseId} />}
          {b.category === 'treino' && (
            <button className="card tap" style={{ marginBottom: 12 }} onClick={() => ui.goPage(`treino-run:${date}:${b.id}`)}>
              <span className="label">Treino</span>
              <div className="ttl" style={{ marginTop: 4 }}>Abrir a ficha e registrar as cargas ›</div>
            </button>
          )}

          {f.next && (
            <div className="idx" style={{ margin: '0 4px 8px' }}>
              <IdxRow time={h12(f.next.start)} name={`Depois: ${f.next.title}`} />
            </div>
          )}

          <div className="linkrow">
            <button className="link" onClick={() => ui.open({ type: 'capture', kind: 'ideia', context: b.title })}>Guardar ideia</button>
          </div>
          {'wakeLock' in navigator && (
            <label className="row meta" style={{ marginTop: 14, justifyContent: 'center' }}>
              <input type="checkbox" checked={keepAwake} onChange={(e) => setKeepAwake(e.target.checked)} /> Manter a tela acesa
            </label>
          )}
        </div>
      </div>

      {pauseSheet && <PauseSheet blockId={pauseSheet} onClose={() => setPauseSheet(null)} />}
    </div>
  );
}

/** Uma frase pequena, do momento, sem repetir até passar por todas. */
function PhraseLine({ settings, block, restart }: { settings: Settings; block: PlanBlock; restart: boolean }) {
  const [pick, setPick] = usePersistent<string | null>(`phrase:${block.id}:${block.start}`, null);
  const st = settings.phrases;
  const m = momentOf(block.category, new Date().getHours(), { restart, firstOfDay: block.kind === 'anchor' && block.category === 'autocuidado' });
  useEffect(() => {
    if (pick) return;
    const { phrase, seen } = drawPhrase(st, m, Date.now() % 9973);
    if (phrase) {
      setPick(phrase.id);
      markSeen(m, seen).catch(() => {});
    }
  }, [pick, m, st, setPick]);
  const p = allPhrases(st).find((x) => x.id === pick && !(st?.off ?? []).includes(x.id));
  if (!p) return null;
  return (
    <p className="phrase">
      {phraseText(p)}
      {p.credito && <span>{p.credito}</span>}
    </p>
  );
}

/** Sequência guiada (ex.: skincare): começo, passos e fim bem definidos. */
function RoutineSteps({ routineId, date, blockId }: { routineId: string; date: string; blockId: string }) {
  const ui = useUI();
  const r = useLiveQuery(() => db.routines.get(routineId), [routineId]);
  const [done, setDone] = usePersistent<string[]>(`steps:${date}:${blockId}`, []);
  if (!r) return null;
  const all = r.steps.length > 0 && r.steps.every((s) => done.includes(s.id));
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <span className="label">{r.name}</span>
      {!r.steps.length && <p className="meta" style={{ marginTop: 6 }}>Sem passos cadastrados. Cadastre uma vez em Mais › Autocuidado.</p>}
      <div className="stack tight" style={{ marginTop: 8 }}>
        {r.steps.map((s, i) => {
          const on = done.includes(s.id);
          return (
            <button key={s.id} className={`li${on ? ' done' : ''}`} style={{ padding: '8px 0', minHeight: 0 }} onClick={() => setDone(on ? done.filter((x) => x !== s.id) : [...done, s.id])}>
              <span className={`check${on ? ' on' : ''}`}>{on && <IconCheck />}</span>
              <span className="grow ttl">{i + 1}. {s.text}</span>
            </button>
          );
        })}
      </div>
      {all && (
        <div className="soft" style={{ marginTop: 10 }}>
          Pronto. A rotina terminou aqui.
          <button className="btn primary wide" style={{ marginTop: 10 }} onClick={() => ui.run(() => A.finishBlock(date, blockId), 'Cuidado concluído')}>Concluí e saí do espelho</button>
        </div>
      )}
    </div>
  );
}

function CourseHere({ courseId }: { courseId: string }) {
  const c = useLiveQuery(() => db.courses.get(courseId), [courseId]);
  if (!c) return null;
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <span className="label">{c.name}</span>
      {c.where && <div className="ttl" style={{ marginTop: 4 }}>Onde parei: {c.where}</div>}
      {c.link && <a className="link" href={c.link} target="_blank" rel="noreferrer">Abrir material ›</a>}
    </div>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function PauseSheet({ blockId, onClose }: { blockId: string; onClose: () => void }) {
  const [reason, setReason] = useState<string>();
  const [est, setEst] = useState<number>();
  const [where, setWhere] = useState('');
  const save = async () => {
    if (reason || est || where) await A.annotateLastPause(blockId, { reason, estMin: est, ...(where ? { where } : {}) } as never);
    onClose();
  };
  return (
    <Sheet onClose={save} title="Pausa registrada">
      <p className="sub">Tudo opcional. O app guardou o horário e o ponto da atividade.</p>
      <div className="label" style={{ margin: '12px 0 8px' }}>Motivo</div>
      <div className="chips">
        {['Necessidade básica', 'Interrupção', 'Cansaço', 'Outro'].map((r) => (
          <button key={r} className={`chip${reason === r ? ' on' : ''}`} onClick={() => setReason(r)}>{r}</button>
        ))}
      </div>
      <div className="label" style={{ margin: '16px 0 8px' }}>Volto em</div>
      <div className="chips">
        {[5, 10, 15, 30].map((m) => (
          <button key={m} className={`chip${est === m ? ' on' : ''}`} onClick={() => setEst(m)}>{m} min</button>
        ))}
      </div>
      <label className="field" style={{ marginTop: 16 }}>
        Onde parei (para retomar)
        <input type="text" value={where} placeholder="Ex.: questão 14" onChange={(e) => setWhere(e.target.value)} />
      </label>
      <button className="btn primary big" style={{ marginTop: 16 }} onClick={save}>Ok</button>
    </Sheet>
  );
}

export function DoneSheet({ date, block, onClose }: { date: string; block: PlanBlock; onClose: () => void }) {
  const ui = useUI();
  const [partial, setPartial] = useState(false);
  const [left, setLeft] = useState('');
  return (
    <Sheet onClose={onClose} title="Concluído">
      {!partial ? (
        <div className="grid2">
          <button className="btn primary" onClick={onClose}>Fiz tudo</button>
          <button className="btn" onClick={() => setPartial(true)}>Fiz uma parte</button>
        </div>
      ) : (
        <div className="stack">
          <label className="field">
            O que faltou? (opcional, vira pendência)
            <input type="text" value={left} onChange={(e) => setLeft(e.target.value)} />
          </label>
          <button className="btn primary" onClick={() => ui.run(async () => { await A.markPartial(date, block.id, left); onClose(); }, 'Registrado como parcial, sem problema.')}>Salvar</button>
        </div>
      )}
    </Sheet>
  );
}
