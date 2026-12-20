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
import { IconMic } from '../icons';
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
        <div className="top"><h1>Piloto</h1><button className="iconbtn" aria-label="Capturar por voz ou texto" onClick={() => ui.open({ type: 'capture' })}><IconMic /></button></div>
        {b ? (
          <div className="focus">
            <div className="label">{f.kind === 'upcoming' ? `Próxima · ${b.start}` : 'Agora'}</div>
            <h2>{b.title}</h2>
            {b.firstStep && <div>Primeiro passo: {lowerFirst(b.firstStep)}</div>}
            <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => ui.run(() => A.startBlock(date, b.id), `Começou: ${b.title}`)}>
              Comecei
            </button>
          </div>
        ) : (
          <div className="focus"><h2>Nada em andamento.</h2><div className="sub">Seu dia planejado terminou.</div></div>
        )}
        <button className="btn" style={{ width: '100%' }} onClick={() => ui.open({ type: 'ajuda' })}>Preciso de ajuda</button>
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
          <h1>{paused ? 'Pausado' : 'Concentração'}</h1>
          <div className="sub">{b.title}</div>
        </div>
        <button className="iconbtn" aria-label="Capturar" onClick={() => ui.open({ type: 'capture', context: b.title })}><IconMic /></button>
      </div>

      <div className="focus">
        <div className="label">{paused ? `Pausado há ${formatMinutes(((now - (t.lastPauseAt ?? now)) / 60000))}` : `Em andamento · bloco de ${b.duration} min`}</div>
        <div className="timer">{formatDuration(t.activeMs)}</div>
        <div className="sub" style={{ textAlign: 'center' }}>
          tempo efetivo · {over > 0 ? `${formatMinutes(over / 60000)} além do previsto` : `faltam ${formatMinutes(Math.ceil((plannedMs - t.activeMs) / 60000))}`}
        </div>
        <div className="progress"><div style={{ width: `${pct}%` }} /></div>
        {f.next && <div className="sub" style={{ textAlign: 'center' }}>Depois: {f.next.title} às {f.next.start}</div>}
        <div className="grid2" style={{ marginTop: 14 }}>
          {paused ? (
            <button className="btn primary" onClick={() => ui.run(() => A.resumeBlock(date, b.id), 'Voltou')}>Voltei</button>
          ) : (
            <button className="btn" onClick={() => ui.run(async () => { const u = await A.pauseBlock(date, b.id); setPauseSheet(b.id); return u; })}>Pausei</button>
          )}
          <button className="btn primary" onClick={() => ui.run(async () => { const u = await A.finishBlock(date, b.id); setDoneSheet(b); return u; }, `Concluído: ${b.title}`)}>
            Concluí
          </button>
        </div>
      </div>

      {over > 0 && !paused && (
        <div className="note" style={{ marginBottom: 12 }}>
          O tempo previsto acabou. Você decide:
          <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
            <button className="btn small" onClick={() => ui.run(() => A.extendBlock(date, b.id, 10), '+10 min, por decisão sua')}>Mais 10 min</button>
            <button className="btn small" onClick={() => ui.run(async () => { await A.finishBlock(date, b.id); await A.markPartial(date, b.id); }, 'Guardado. Seguindo para a próxima.')}>Guardar e seguir</button>
          </div>
        </div>
      )}

      {unitAlert && (
        <div className="note" style={{ marginBottom: 12 }}>
          Esta {units?.label === 'questões' ? 'questão' : 'unidade'} já levou {unitAlert} min, bem acima da sua média.
          <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
            <button className="btn small" onClick={() => { ui.open({ type: 'capture', kind: 'duvida', context: b.title }); }}>Guardar dúvida e seguir</button>
            <button className="btn small" onClick={() => ui.run(() => A.addUnit(date, b.id, units?.label), 'Ok, valeu a pena ficar')}>Vale a pena ficar</button>
          </div>
        </div>
      )}

      {(b.category === 'estudo' || units) && (
        <div className="card row" style={{ marginBottom: 12 }}>
          <div className="grow">
            <b>{units ? `${capital(units.label)}: ${units.done}${units.target ? ` de ${units.target}` : ''}` : 'Contar questões (opcional)'}</b>
            <div className="sub">{units ? 'Toque +1 a cada uma concluída' : 'Ajuda a perceber quando uma demora demais'}</div>
          </div>
          <button className="btn" onClick={() => ui.run(() => A.addUnit(date, b.id, units?.label ?? 'questões'))}>+1</button>
        </div>
      )}

      <div className="grid2">
        <button className="btn" onClick={() => ui.open({ type: 'capture', kind: 'duvida', context: b.title })}>Guardar dúvida</button>
        <button className="btn" onClick={() => ui.open({ type: 'capture', kind: 'impulso', context: b.title })}>Guardar impulso</button>
      </div>

      <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => ui.open({ type: 'ajuda' })}>Preciso de ajuda</button>

      {'wakeLock' in navigator && (
        <label className="row sub" style={{ marginTop: 16 }}>
          <input type="checkbox" checked={keepAwake} onChange={(e) => setKeepAwake(e.target.checked)} /> Manter a tela acesa durante a atividade
        </label>
      )}

      {pauseSheet && <PauseSheet blockId={pauseSheet} onClose={() => setPauseSheet(null)} />}
      {doneSheet && <DoneSheet date={date} block={doneSheet} onClose={() => setDoneSheet(null)} />}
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
