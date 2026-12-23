// Peças do visual "livro leve": relógio de 12 h, degraus, linha do tempo e índice com pontinhos.
import type { ReactNode } from 'react';
import { dayMin, h12, nowDayMin, toMin } from '../../core/dates';
import { visibleBlocks } from '../../core/plan';
import type { DayPlan, PlanBlock } from '../../core/types';
import { CAT_COLOR } from '../colors';

/* ---------- relógio de 12 h ---------- */

const C = 120;
function pt(m: number, r: number): [number, number] {
  const a = (m / 720) * Math.PI * 2 - Math.PI / 2;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}
function arcPath(m1: number, m2: number, r: number) {
  const [x1, y1] = pt(m1, r);
  const [x2, y2] = pt(m2, r);
  return `M${x1.toFixed(1)},${y1.toFixed(1)}A${r} ${r} 0 ${m2 - m1 > 360 ? 1 : 0} 1 ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

/** Começo da volta atual: 6 da manhã (dia) ou 6 da tarde (noite). */
export function lapOf(clockMin: number) {
  const start = clockMin >= 360 && clockMin < 1080 ? 360 : 1080;
  return { start, nowIn: (clockMin - start + 1440) % 1440 };
}

/**
 * Relógio de 12 horas. Começa vazio às 6 da manhã, no topo, e vai enchendo com o tempo que passou.
 * Às 6 da tarde esvazia e começa a volta da noite. Sem números em volta: só a hora real no meio.
 * As atividades que ainda vão acontecer aparecem como faixas coloridas na borda.
 */
export function DayClock({ now, plan, dayStartHour, size = 96 }: { now: number; plan: DayPlan; dayStartHour: number; size?: number }) {
  const d = new Date(now);
  const clockMin = d.getHours() * 60 + d.getMinutes();
  const { start, nowIn } = lapOf(clockMin);
  const arcs = visibleBlocks(plan)
    .filter((b) => b.status !== 'skipped' && b.status !== 'done' && b.category !== 'sono' && !b.inside)
    .map((b) => {
      const s = (toMin(b.start) - start + 1440) % 1440;
      const a1 = Math.max(s, nowIn);
      const a2 = Math.min(s + b.duration, 720);
      return { b, a1, a2 };
    })
    .filter((x) => x.a1 < 720 && x.a2 - x.a1 >= 4);
  const hh = h12(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`);
  const [hx1, hy1] = pt(nowIn, 92);
  const [hx2, hy2] = pt(nowIn, 112);
  void dayStartHour;
  return (
    <svg className="dayclock" width={size} height={size} viewBox="0 0 240 240" role="img" aria-label={`Relógio do dia, ${hh}. O rosa mostra o tempo que já passou desde as ${start === 360 ? '6 da manhã' : '6 da tarde'}.`}>
      <circle cx={C} cy={C} r={114} fill="#fff" stroke="#1E1D1B" strokeWidth={4} />
      {nowIn > 1 && <path d={`M${C} ${C}L${C},${C - 92}${arcPath(0, nowIn, 92).replace(/^M[^A]+/, '')}z`} fill="#F2D9DA" />}
      <circle cx={C} cy={C} r={102} fill="none" stroke="#E4E2DD" strokeWidth={20} />
      {nowIn > 1 && <path d={arcPath(0, nowIn, 102)} fill="none" stroke="#F2D9DA" strokeWidth={20} />}
      {arcs.map(({ b, a1, a2 }) => (
        <path key={b.id} d={arcPath(a1 + 1, a2 - 1, 102)} fill="none" stroke={CAT_COLOR[b.category]} strokeWidth={20} />
      ))}
      <path d={`M${hx1.toFixed(1)} ${hy1.toFixed(1)}L${hx2.toFixed(1)} ${hy2.toFixed(1)}`} stroke="#1E1D1B" strokeWidth={6} strokeLinecap="round" />
      <circle cx={hx2} cy={hy2} r={7} fill="#1E1D1B" />
      <text x={C} y={C + 19} fontFamily="Source Serif 4, Georgia, serif" fontSize={hh.length > 4 ? 50 : 56} fontWeight={600} fill="#1E1D1B" textAnchor="middle" style={{ fontVariantNumeric: 'lining-nums' }}>{hh}</text>
    </svg>
  );
}

/** Minutos livres de agora até dormir, tirando o que ainda está planejado. */
export function freeMinutes(plan: DayPlan, now: number, dayStartHour: number, sleepTime: string): number {
  const nm = nowDayMin(now, plan.date, dayStartHour);
  const sleep = plan.blocks.find((b) => b.category === 'sono');
  const end = dayMin(sleep?.start ?? sleepTime, dayStartHour);
  if (end <= nm) return 0;
  const iv = visibleBlocks(plan)
    .filter((b) => b.category !== 'sono' && !b.inside && (b.status === 'planned' || b.status === 'active' || b.status === 'paused'))
    .map((b) => [Math.max(nm, dayMin(b.start, dayStartHour)), Math.min(end, dayMin(b.start, dayStartHour) + b.duration)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  let busy = 0;
  let cur: [number, number] | null = null;
  for (const x of iv) {
    if (!cur || x[0] > cur[1]) {
      if (cur) busy += cur[1] - cur[0];
      cur = [x[0], x[1]];
    } else cur[1] = Math.max(cur[1], x[1]);
  }
  if (cur) busy += cur[1] - cur[0];
  return Math.max(0, Math.round(end - nm - busy));
}

export function hoursText(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m}` : `${h} h`;
}

/* ---------- degraus ---------- */

function Flag({ color = '#D8A747' }: { color?: string }) {
  return (
    <svg className="flag" width="34" height="56" viewBox="0 0 34 56" aria-hidden="true">
      <path d="M28 54V6" stroke="#3B2F22" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M27 6H1l6.5 8.5L1 23h26z" fill={color} />
    </svg>
  );
}

/** "Você está aqui" e o próximo degrau. Com plaquinha fixa, na Hoje. */
export function Stairs({ next, time, plaque, here = 'Você está aqui', onNext }: { next: string; time?: string; plaque?: boolean; here?: string; onNext?: () => void }) {
  return (
    <div className={`stairs${plaque ? ' withplaque' : ''}`}>
      <svg className="cloud" width="56" height="23" viewBox="0 0 78 32" aria-hidden="true"><g fill="#fff" opacity=".9"><rect y="14" width="78" height="18" rx="9" /><circle cx="28" cy="15" r="13" /><circle cx="48" cy="11" r="16" /></g></svg>
      {plaque && (
        <div className="plaque" aria-label="Estar pronto não é um sentimento. É uma decisão.">
          <i>Estar pronto não é<br />um sentimento.<br />É uma decisão.</i>
          <span className="post" aria-hidden="true" />
        </div>
      )}
      <div className="step here">
        <Flag />
        <span>{here}</span>
      </div>
      <div className="step next">
        <button className="nexttext" onClick={onNext} disabled={!onNext} aria-label={`Próximo degrau: ${next}${time ? `, ${time}` : ''}`}>
          <small>Próximo degrau</small>
          <b className={next.length > 13 ? 'long' : undefined}>{next}</b>
          {time && <span>{time}</span>}
        </button>
      </div>
    </div>
  );
}

/** Degraus de minutos para "Fazendo agora": a bandeira fica onde o tempo está. */
export function MinuteSteps({ total, elapsed }: { total: number; elapsed: number }) {
  const n = Math.max(2, Math.min(5, Math.round(total / 5)));
  const marks = Array.from({ length: n }, (_, i) => Math.round(((i + 1) * total) / n));
  const at = Math.min(n - 1, Math.floor((elapsed / Math.max(total, 1)) * n));
  const greens = ['#4C7C5F', '#4C7C5F', '#9CC4AD', '#C3DECE', '#CFE3D8'];
  return (
    <div className="msteps" aria-hidden="true">
      {marks.map((m, i) => (
        <div key={i} className="ms" style={{ height: `${34 + (i * 66) / (n - 1)}%`, background: i <= at ? greens[Math.min(i, 1)] : greens[Math.min(4, 2 + i - at - 1)], color: i <= at ? '#fff' : '#3B2F22' }}>
          {i === at && <Flag />}
          <span>{m} min</span>
        </div>
      ))}
    </div>
  );
}

/** Linha reta do tempo (nunca círculo). */
export function LineBar({ frac }: { frac: number }) {
  return (
    <div className="linebar" role="img" aria-label="Tempo desta etapa">
      <div style={{ width: `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%` }} />
    </div>
  );
}

/* ---------- índice com pontinhos ---------- */

export function IdxRow({ time, color, name, end, done, strong, onClick, after }: { time?: string; color?: string; name: ReactNode; end?: ReactNode; done?: boolean; strong?: boolean; onClick?: () => void; after?: ReactNode }) {
  const inner = (
    <>
      {time !== undefined && <span className="t">{time}</span>}
      <span className="dot" style={color ? { background: color } : undefined} />
      <span className="name" style={strong ? { fontWeight: 600 } : undefined}>{name}</span>
      <span className="lead" />
      {end !== undefined && <span className="end">{end}</span>}
    </>
  );
  return (
    <div className={`idxrow${done ? ' done' : ''}`}>
      {onClick ? <button className="idxbtn" onClick={onClick}>{inner}</button> : inner}
      {after}
    </div>
  );
}

export const blockColor = (b: PlanBlock) => CAT_COLOR[b.category];
