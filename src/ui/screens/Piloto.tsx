import { lowerFirst } from '../../core/text';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatDuration, formatMinutes } from '../../core/dates';
import { currentFocus } from '../../core/plan';
import { computeTimer } from '../../core/timer';
import type { PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { Sheet } from '../components/Sheet';
import { IconCheck, IconMic } from '../icons';
import { useDayEvents, useNow, usePersistent } from '../hooks';
import { useUI } from '../ui';

type WakeLockSentinelLike = { release: () => Promise<void> };

export function Piloto({ settings, date }: { settings: Settings; date: string }) {
  const ui = useUI();
  const now = useNow(1000);
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const events = useDayEvents(date);
  const [pauseSheet, setPauseSheet] = useState<string | null>(null);
  const [doneSheet, setDoneSheet] = useState<PlanBlock | null>(null);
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

  if (!plan || !f) return <div className="empty">Carregando…</div>;
  const b = f.block;

  if (!b || (f.kind !== 'active' && f.kind !== 'paused')) {
    return (
      <div>
        <div className="top">
          <div>
            <h1>Piloto</h1>
            <div className="sub">Começar, pausar e retomar sem pensar.</div>
          </div>
          <button className="iconbtn" aria-label="Capturar por voz ou texto" onClick={() => ui.open({ type: 'capture' })}><IconMic /></button>
        </div>
        <div className="cols">
          <div>
            {b ? (
              <div className="focus on">
                <span className="pill">{f.kind === 'upcoming' ? `Próxima · ${b.start}` : f.kind === 'late' ? `Era às ${b.start}` : 'Agora'}</span>
                <h2>{b.title}</h2>
                {b.firstStep && <p>Primeiro passo: {lowerFirst(b.firstStep)}</p>}
                <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => ui.run(() => A.startBlock(date, b.id), `Começou: ${b.title}`)}>
                  Comecei
                </button>
              </div>
            ) : (
              <div className="focus"><h2>Nada em andamento.</h2><p>Seu dia planejado terminou. Descansar também conta.</p></div>
            )}
          </div>
          <div>
            <HelpGrid />
          </div>
        </div>
        {doneSheet && <DoneSheet date={date} block={doneSheet} onClose={() => setDoneSheet(null)} />}
        {pauseSheet && <PauseSheet blockId={pauseSheet} onClose={() => setPauseSheet(null)} />}
      </div>
    );
  }

  const t = computeTimer(events, b.id, now);
  const plannedMs = b.duration * 60000;
  const pct = Math.min(100, (t.activeMs / Math.max(plannedMs, 1)) * 100);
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

  return (
    <div>
      <div className="top">
        <div>
          <h1>{paused ? 'Pausado' : 'Modo concentração'}</h1>
          <div className="sub">{b.title}</div>
        </div>
        <button className="iconbtn" aria-label="Capturar" onClick={() => ui.open({ type: 'capture', context: b.title })}><IconMic /></button>
      </div>

      <div className="cols">
        <div>
          <div className="focus on">
            <span className={`pill${paused ? ' warn' : ''}`}>{paused ? `Pausado há ${formatMinutes((now - (t.lastPauseAt ?? now)) / 60000)}` : 'Em andamento'}</span>
            <div className="timer">{formatDuration(t.activeMs)}</div>
            <div className="timer-sub">
              Tempo efetivo · {over > 0 ? `${formatMinutes(over / 60000)} além do previsto` : `bloco de ${b.duration} min`}
            </div>
            <div className="progress" style={{ margin: '14px 6px 8px' }}><div style={{ width: `${pct}%` }} /></div>
            {f.next && <div className="timer-sub meta">Próxima transição: {f.next.title} às {f.next.start}</div>}
            <div className="btnrow two">
              {paused ? (
                <button className="btn primary" onClick={() => ui.run(() => A.resumeBlock(date, b.id), 'Voltou')}>Voltei</button>
              ) : (
                <button className="btn" onClick={() => ui.run(async () => { const u = await A.pauseBlock(date, b.id); setPauseSheet(b.id); return u; })}>Pausar</button>
              )}
              <button className="btn primary" onClick={() => ui.run(async () => { const u = await A.finishBlock(date, b.id); setDoneSheet(b); return u; }, `Concluído: ${b.title}`)}>
                Concluí
              </button>
            </div>
            <div className="row" style={{ justifyContent: 'center', gap: 18, marginTop: 8 }}>
              <button className="link" onClick={() => ui.run(() => A.cancelStart(date, b.id), 'Início apagado. Nada foi contado.')}>Apertei sem querer</button>
              <button className="link" onClick={() => ui.open({ type: 'block', date, blockId: b.id })}>Corrigir horário</button>
            </div>
          </div>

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

          {b.routineId && <RoutineSteps routineId={b.routineId} date={date} blockId={b.id} />}
          {b.courseId && <CourseHere courseId={b.courseId} />}
          {b.category === 'treino' && (
            <button className="card tap" style={{ marginBottom: 12 }} onClick={() => ui.goPage(`treino-run:${date}:${b.id}`)}>
              <span className="label">Treino</span>
              <div className="ttl" style={{ marginTop: 4 }}>Abrir a ficha e registrar as cargas ›</div>
            </button>
          )}

          {(b.category === 'estudo' || units) && (
            <div className="card row" style={{ marginBottom: 12 }}>
              <div className="grow">
                <div className="ttl">{units ? `${capital(units.label)}: ${units.done}${units.target ? ` de ${units.target}` : ''}` : 'Contar questões (opcional)'}</div>
                <div className="meta">{units ? 'Toque +1 a cada uma concluída' : 'Ajuda a perceber quando uma demora demais'}</div>
              </div>
              <button className="btn" onClick={() => ui.run(() => A.addUnit(date, b.id, units?.label ?? 'questões'))}>+1</button>
            </div>
          )}
        </div>

        <div>
          <span className="label" style={{ margin: '0 2px 8px' }}>Capturar sem sair da atividade</span>
          <div className="grid2">
            <button className="area" onClick={() => ui.open({ type: 'capture', kind: 'duvida', context: b.title })}><b>Guardar dúvida</b><span>Revisar depois</span></button>
            <button className="area" onClick={() => ui.open({ type: 'capture', kind: 'impulso', context: b.title })}><b>Guardar impulso</b><span>Retomar o foco</span></button>
          </div>
          <HelpGrid />
          {'wakeLock' in navigator && (
            <label className="row meta" style={{ marginTop: 16 }}>
              <input type="checkbox" checked={keepAwake} onChange={(e) => setKeepAwake(e.target.checked)} /> Manter a tela acesa durante a atividade
            </label>
          )}
        </div>
      </div>

      {pauseSheet && <PauseSheet blockId={pauseSheet} onClose={() => setPauseSheet(null)} />}
      {doneSheet && <DoneSheet date={date} block={doneSheet} onClose={() => setDoneSheet(null)} />}
    </div>
  );
}

function HelpGrid() {
  const ui = useUI();
  return (
    <>
      <div className="section"><span className="label">Preciso de ajuda</span></div>
      <div className="grid2">
        <button className="area" onClick={() => ui.open({ type: 'ajuda', mode: 'travada' })}><b>Estou travada</b><span>Primeira ação</span></button>
        <button className="area" onClick={() => ui.open({ type: 'ajuda', mode: 'retomar' })}><b>Quero retomar</b><span>Ponto de parada</span></button>
        <button className="area" onClick={() => ui.open({ type: 'ajuda', mode: 'entediada' })}><b>Estou entediada</b><span>Pausa ou troca</span></button>
        <button className="area" onClick={() => ui.open({ type: 'capture', dump: true })}><b>Cabeça cheia</b><span>Tirar tudo da cabeça</span></button>
        <button className="area" onClick={() => ui.open({ type: 'ajuda', mode: 'arrumar' })}><b>Preciso me arrumar</b><span>Quanto tempo falta</span></button>
        <button className="area" onClick={() => ui.open({ type: 'ajuda' })}><b>Modo essencial</b><span>Recomeçar o dia e mais</span></button>
      </div>
    </>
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
      {!r.steps.length && <p className="meta" style={{ marginTop: 6 }}>Sem passos cadastrados. Cadastre uma vez em Minha Vida › Autocuidado.</p>}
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

function DoneSheet({ date, block, onClose }: { date: string; block: PlanBlock; onClose: () => void }) {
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
