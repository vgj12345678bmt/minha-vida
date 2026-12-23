// Laranjeira do dia (ideia dela): cada atividade é uma laranja, em ordem do acordar (embaixo, à esquerda)
// até dormir (embaixo, à direita). Feita vai para o cesto; enrolando, a minhoca entra na de agora;
// só as do fim do dia apodrecem quando a folga acaba, e caem no chão quando não cabem mais.
// Tudo é calculado dos horários guardados (nada de estado próprio), então iPhone e Mac mostram o mesmo.
import { useLayoutEffect, useRef, useState } from 'react';
import { t12 } from '../../core/dates';
import type { Jar, JarLayer } from '../../core/jar';
import { dur } from './TimeJar';
import { useUI } from '../ui';
import { basket, fallen, moon, orange, pill, radius, scenery, worm } from './treeArt';

const small = (k: number) => orange(30, 0, '', true).replace('width="38" height="42"', 'width="26" height="29"').replace(/id="(o\d+)"/g, `id="$1b${k}"`).replace(/url\(#(o\d+)\)/g, `url(#$1b${k})`);

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
};
const JX_L = [6, 10, 5, 11, 6, 12, 8, 14, 22];
const JX_R = [0, -6, 3, -3, 4, -2, 3, 0, -2];

/** Quanto cada laranja apodreceu (0..1): só as do fim do dia, nos últimos 45 min de folga de cada uma. */
export function rotOf(jar: Jar): Map<string, number> {
  const inside = jar.layers.filter((l) => !l.over);
  const m = new Map<string, number>();
  // folga só das que ainda cabem (as caídas já estão no chão)
  const last = [...inside].reverse().find((l) => !l.dose);
  let fo = last ? jar.sleepAt - (last.begin + (last.running ? last.remaining : last.duration)) : jar.free;
  for (let i = inside.length - 1; i >= 0; i--) {
    const l = inside[i];
    const p = l === jar.current || l.dose ? 0 : Math.min(1, Math.max(0, 1 - fo / 45));
    m.set(l.key, p);
    if (!l.dose) fo += l.duration;
  }
  return m;
}

export function OrangeTree({ jar, sleepLabel, runningLeftMs, picking, onTap, onPickTarget }: {
  jar: Jar;
  sleepLabel: string;
  runningLeftMs?: number;
  /** chave da laranja que está mudando de lugar */
  picking?: string | null;
  onTap: (l: JarLayer) => void;
  /** quem vem logo depois (undefined = Dormir, vai por último) */
  onPickTarget: (l?: JarLayer) => void;
}) {
  const ui = useUI();
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(360);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth) || 360));
    ro.observe(el);
    setW(Math.round(el.clientWidth) || 360);
    return () => ro.disconnect();
  }, []);

  const inside = jar.layers.filter((l) => !l.over);
  const over = jar.layers.filter((l) => l.over);
  const rot = rotOf(jar);
  const N = inside.length + 1; // + Dormir
  const NL = Math.ceil(N / 2), NR = N - NL;
  const RH = Math.max(50, Math.min(66, NL <= 4 ? 66 : 58));
  const TOP = 30;
  const colW = Math.min(W, 640);
  const off = (W - colW) / 2;
  const half = colW / 2;
  const yL = (i: number) => TOP + 24 + (NL - 1 - i) * RH;
  const yR = (k: number) => TOP + 24 + (NR <= 1 ? (NL - 1) * RH : (k * (NL - 1) * RH) / (NR - 1));
  const slot = (i: number) => {
    const left = i < NL, k = left ? i : i - NL;
    const x = off + (left ? JX_L[k % JX_L.length] : half + 4 + JX_R[k % JX_R.length]);
    return { x, y: left ? yL(k) : yR(k), w: left ? half - (x - off) - 4 : colW - (x - off) - 8 };
  };
  const ground = TOP + 20 + NL * RH + 40;
  const fallenRows = Math.ceil(over.length / 2);
  const fallTop = ground + 118;
  const H = (over.length ? fallTop + fallenRows * 46 + 8 : ground + 112) + 28;
  const [bBack, bFront] = basket(0);
  const enMin = jar.enrolandoMs / 60000;

  const label = (l: JarLayer) => {
    const time = l.dose ? l.dose.time.replace(/^0/, '') : t12(l.begin);
    if (l.running) return `${time} · ${jar.overrunMs > 0 ? `previsto ${dur(l.duration)}` : runningLeftMs !== undefined ? `faltam ${clock(runningLeftMs)}` : dur(l.duration)}`;
    return `${time} · ${dur(l.duration)}`;
  };

  return (
    <div className={`tree${picking ? ' picking' : ''}`} ref={ref} style={{ height: H }}>
      <svg className="treebg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: scenery(W, H, TOP, ground, over.length === 0) }} />
      {inside.map((l, i) => {
        const s = slot(i), cur = l === jar.current, p = rot.get(l.key) ?? 0;
        const svg = l.dose ? pill() : orange(l.duration, p, cur && !l.running ? worm(radius(l.duration), enMin, true) : '', !(cur && !l.running && enMin > 3));
        const sel = picking === l.key;
        return (
          <button key={l.key} className={`or${cur ? ' now' : ''}${sel ? ' sel' : ''}${l.dose ? ' dose' : ''}${p > 0.5 ? ' rot' : ''}`}
            style={{ left: s.x, top: s.y - 22, width: s.w }}
            onClick={() => (picking ? !sel && !l.dose && onPickTarget(l) : onTap(l))}
            aria-label={`${l.title}, ${label(l)}${cur ? ', agora' : ''}${p > 0.5 ? ', não vai caber se demorar mais' : ''}`}>
            <span className="ors" dangerouslySetInnerHTML={{ __html: svg }} />
            <span className="tx"><span className="n">{l.title}</span><span className="h">{label(l)}</span></span>
          </button>
        );
      })}
      {(() => { const s = slot(inside.length); return (
        <button className="or dm" style={{ left: s.x, top: s.y - 22, width: s.w }} onClick={() => picking && onPickTarget(undefined)} aria-label={`Dormir, ${sleepLabel}`} tabIndex={picking ? 0 : -1}>
          <span className="ors" dangerouslySetInnerHTML={{ __html: moon() }} />
          <span className="tx"><b>Dormir</b><span className="h">{sleepLabel}</span></span>
        </button>
      ); })()}
      {inside.length === 0 && (
        <div className="treeempty" style={{ top: TOP + 40 }}>
          <p>Nenhuma laranja ainda hoje.</p>
          <button className="btn soft" onClick={() => { ui.openDay(null); ui.setTab('semana'); }}>Montar o dia na Semana</button>
        </div>
      )}
      {(jar.enrolandoMs > 0 || jar.overrunMs > 0) && (
        <div className="treechip" style={{ top: ground - 26 }} role="timer">
          {jar.overrunMs > 0 ? <>Passou do previsto <b>{clock(jar.overrunMs)}</b></> : <>Enrolando <b>{clock(jar.enrolandoMs)}</b></>}
        </div>
      )}
      <div className="basket" style={{ top: ground + 4, left: off + 8 }} aria-label={`Já feito: ${jar.doneCount}`}>
        <span className="bkl" dangerouslySetInnerHTML={{ __html: bBack }} />
        <span className="bko">{Array.from({ length: Math.min(7, jar.doneCount) }, (_, k) => <i key={k} style={{ left: 16 + (k % 4) * 22 + (k > 3 ? 11 : 0), top: k > 3 ? 4 : 14 }} dangerouslySetInnerHTML={{ __html: small(k) }} />)}</span>
        <span className="bkl" dangerouslySetInnerHTML={{ __html: bFront }} />
        <span className="bk">Já feito: {jar.doneCount}</span>
      </div>
      {over.map((l, i) => (
        <button key={l.key} className="fallen" style={{ left: off + 10 + (i % 2) * ((colW - 20) / 2), top: fallTop + Math.floor(i / 2) * 46, width: (colW - 20) / 2 - 6 }} onClick={() => onTap(l)} aria-label={`${l.title}, caiu: não cabe mais hoje`}>
          <span dangerouslySetInnerHTML={{ __html: fallen() }} />
          <span className="n">{l.title}</span>
        </button>
      ))}
      <p className="treeplaque" style={{ top: H - 26 }}>Estar pronto não é um sentimento. É uma decisão.</p>
    </div>
  );
}
