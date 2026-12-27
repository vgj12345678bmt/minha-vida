// Pote do tempo: o dia sobe de baixo para cima (Já feito, Enrolando, agora, o resto).
// Altura de cada camada pela duração; o que não cabe até dormir passa da borda, listrado.
import { useEffect, useState } from 'react';
import { t12, h12 } from '../../core/dates';
import type { Jar, JarLayer } from '../../core/jar';
import type { Category } from '../../core/types';

const PX = 0.36;
const MIN_H = 25;
const h = (m: number) => Math.max(MIN_H, m * PX);

export const JAR_COLOR: Record<Category | 'remedio', string> = {
  estudo: '#BCD4EA', planejamento: '#BCD4EA', trabalho: '#D8DCE4', alimentacao: '#F3DBA6', autocuidado: '#D8CEEC', treino: '#D8CEEC',
  lazer: '#C2DFCA', descanso: '#C2DFCA', pendencia: '#D8DCE4', sono: '#D8DCE4', outro: '#D8DCE4', remedio: '#F7E6EA',
};

export const dur = (m: number) => (m <= 0 ? '' : m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)}` : ''}`);
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
};

/** Relógio de segundos só enquanto há Enrolando ou atividade em andamento. */
export function useTick(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

export function TimeJar({ jar, onLayer, runningLeftMs }: { jar: Jar; onLayer: (l: JarLayer) => void; runningLeftMs?: number }) {
  const inside = jar.layers.filter((l) => !l.over);
  const over = jar.layers.filter((l) => l.over);
  const enH = jar.enrolandoMs > 0 ? Math.min(200, h(jar.enrolandoMs / 60000)) : 0;
  const ovH = jar.overrunMs > 0 ? Math.min(200, h(jar.overrunMs / 60000)) : 0;
  const doneH = 34;
  const contentH = doneH + enH + ovH + inside.reduce((s, l) => s + (l.running ? h(Math.max(l.duration, l.duration - l.remaining)) : h(l.duration)), 0);
  const cap = Math.max(contentH, h(Math.max(0, jar.sleepAt - jar.nowMin)) + doneH, 180);
  const empty = cap - contentH;
  const row = (l: JarLayer) => {
    const color = l.dose ? JAR_COLOR.remedio : JAR_COLOR[l.block!.category];
    const height = l.running ? h(Math.max(l.duration, l.duration - l.remaining)) : h(l.duration);
    const shifted = !l.dose && Math.abs(l.begin - l.planned) > 5;
    return (
      <button key={l.key} className={`layer${l === jar.current ? ' cur' : ''}${l.over ? ' over' : ''}${l.dose ? ' dose' : ''}`} style={{ height, background: l.over ? undefined : color }} onClick={() => onLayer(l)}
        aria-label={`${t12(l.begin)}, ${l.title}, ${l.over ? 'não cabe hoje' : dur(l.duration)}`}>
        {l.running && <i className="runfill" style={{ width: `${Math.min(100, ((l.duration - l.remaining) / Math.max(1, l.duration)) * 100)}%` }} />}
        <span className={`lt${shifted ? ' moved' : ''}`}>{l.dose ? h12(l.dose.time) : t12(l.begin)}</span>
        <span className="ln">{l.title}</span>
        <span className="ld">{l.over ? 'não cabe' : l.running && jar.overrunMs > 0 ? `previsto ${dur(l.duration)}` : l.running && runningLeftMs !== undefined ? `faltam ${clock(runningLeftMs)}` : dur(l.duration)}</span>
      </button>
    );
  };
  return (
    <div className="jarwrap">
      {over.length > 0 && <div className="spill">{[...over].reverse().map(row)}</div>}
      <div className={`jar${over.length ? ' full' : ''}`}>
        <div className="jarin" style={{ minHeight: cap }}>
          {empty > 70 && <p className="jarplaque">Estar pronto não é um sentimento. É uma decisão.</p>}
          <div className="jarstack">
            <div className="layer donel" style={{ height: doneH }}>Já feito: {jar.doneCount}</div>
            {jar.enrolandoMs > 0 && (
              <div className="layer enrolando" style={{ height: enH }} role="timer" aria-label="Enrolando">
                <span className="ln">Enrolando</span>
                <b>{clock(jar.enrolandoMs)}</b>
              </div>
            )}
            {inside.filter((l) => l.running).map(row)}
            {jar.overrunMs > 0 && (
              <div className="layer enrolando passou" style={{ height: ovH }} role="timer" aria-label="Passou do previsto">
                <span className="ln">Passou do previsto</span>
                <b>{clock(jar.overrunMs)}</b>
              </div>
            )}
            {inside.filter((l) => !l.running).map(row)}
          </div>
        </div>
      </div>
    </div>
  );
}
