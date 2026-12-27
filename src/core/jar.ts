// Pote do tempo: projeção do resto do dia a partir de agora.
// Só calcula; nunca grava por cima do planejado. Remédio nunca muda de horário.
import { dayMin, nowDayMin } from './dates';
import type { AppEvent, DayPlan, PlanBlock } from './types';

export interface JarLayer {
  key: string;
  block?: PlanBlock;
  dose?: { time: string; names: string[] };
  title: string;
  /** início projetado, em minutos do dia (dayMin) */
  begin: number;
  /** início planejado */
  planned: number;
  duration: number;
  /** quanto ainda falta (para a atividade em andamento) */
  remaining: number;
  running: boolean;
  /** começou mais de 5 min depois do planejado */
  late: boolean;
  /** passa da hora de dormir */
  over: boolean;
}

export interface Jar {
  layers: JarLayer[];
  current?: JarLayer;
  doneCount: number;
  /** ms "Enrolando": desde o maior entre o horário previsto e o fim da anterior */
  enrolandoMs: number;
  /** instante (ms) a partir do qual conta o Enrolando, para não perder a conta ao fechar o app */
  enrolandoSince?: number;
  /** ms que a atividade em andamento já passou do previsto */
  overrunMs: number;
  /** atraso do dia: Enrolando agora + o que cada atividade passou do previsto */
  atrasoMs: number;
  /** minutos livres até dormir (negativo = não cabe) */
  free: number;
  /** minutos do dia em que tudo acaba, nesse ritmo */
  finishAt: number;
  sleepAt: number;
  nowMin: number;
}

const OPEN = new Set(['planned', 'active', 'paused', 'partial']);

/** Minutos já trabalhados numa atividade, pelos eventos (start/resume → pause/finish). */
export function workedMs(events: AppEvent[], date: string, blockId: string, now: number): number {
  const evs = events.filter((e) => e.date === date && e.blockId === blockId && !e.undone && ['start', 'resume', 'pause', 'finish'].includes(e.type)).sort((a, b) => a.ts - b.ts);
  let total = 0;
  let since: number | undefined;
  for (const e of evs) {
    if (e.type === 'start' || e.type === 'resume') since ??= e.ts;
    else if (since !== undefined) { total += e.ts - since; since = undefined; }
  }
  if (since !== undefined) total += now - since;
  return Math.max(0, total);
}

export function computeJar(opts: {
  plan: DayPlan;
  events: AppEvent[];
  doses: { time: string; names: string[] }[];
  now: number;
  sleepTime: string;
  dayStartHour: number;
  /** quando ela levantou: o Enrolando nunca conta antes disso */
  wakeTs?: number;
}): Jar {
  const { plan, events, doses, now, sleepTime, dayStartHour: ds, wakeTs = 0 } = opts;
  const date = plan.date;
  const nowMin = nowDayMin(now, date, ds);
  const sleepAt = dayMin(sleepTime, ds) < 12 * 60 ? dayMin(sleepTime, ds) + 1440 : dayMin(sleepTime, ds);
  const blocks = plan.blocks.filter((b) => b.status !== 'skipped' && b.category !== 'sono' && !b.inside && (!plan.essentialMode || b.essential || b.kind === 'fixed' || b.status === 'active' || b.status === 'paused'));
  const doneCount = blocks.filter((b) => b.status === 'done').length;
  const open = blocks.filter((b) => OPEN.has(b.status));
  const runningB = open.find((b) => b.status === 'active');
  const sorted = [...open].sort((a, b) => dayMin(a.start, ds) - dayMin(b.start, ds));
  const ordered = runningB ? [runningB, ...sorted.filter((b) => b !== runningB)] : sorted;

  // fim da última atividade feita hoje
  const lastFinish = events.filter((e) => e.date === date && e.type === 'finish' && !e.undone).reduce((m, e) => Math.max(m, e.ts), 0);

  let t = nowMin;
  const layers: JarLayer[] = ordered.map((b, i) => {
    const planned = dayMin(b.start, ds);
    const running = i === 0 && !!runningB;
    const el = running ? workedMs(events, date, b.id, now) / 60000 : b.status === 'paused' || b.status === 'partial' ? workedMs(events, date, b.id, now) / 60000 : 0;
    const remaining = Math.max(running ? 0 : 1, b.duration - el);
    const begin = running ? nowMin - Math.floor(el) : Math.max(planned, t);
    t = running ? nowMin + remaining : Math.max(begin, t) + remaining;
    return { key: b.id, block: b, title: b.title, begin, planned, duration: b.duration, remaining, running, late: !running && begin > planned + 5, over: t > sleepAt + 0.5 };
  });
  const free = sleepAt - nowMin - layers.reduce((s, l) => s + l.remaining, 0);
  const current = layers[0];

  let enrolandoMs = 0;
  let enrolandoSince: number | undefined;
  if (current && !current.running) {
    const base = new Date(`${date}T00:00:00`).getTime();
    const z = Math.max(base + current.planned * 60000, lastFinish, wakeTs);
    if (now > z) { enrolandoMs = now - z; enrolandoSince = z; }
  }

  // remédio: camada fixa no horário marcado, nunca empurrada e sem empurrar nada
  for (const d of doses) {
    const at = dayMin(d.time, ds);
    layers.push({ key: `dose@${d.time}`, dose: d, title: `Remédio: ${d.names.join(', ')}`, begin: at, planned: at, duration: 5, remaining: 5, running: false, late: false, over: false });
  }
  // passou do previsto: atividade em andamento e as já feitas hoje (só as que tiveram tempo medido)
  let overrunMs = 0;
  // sem tempo previsto (duração 0): só conta o tempo, nunca "passou do previsto"
  if (current?.running && current.block && current.block.duration > 0) overrunMs = Math.max(0, workedMs(events, date, current.block.id, now) - current.block.duration * 60000);
  let doneOver = 0;
  for (const b of blocks.filter((x) => x.status === 'done')) {
    const timed = events.some((e) => e.date === date && e.blockId === b.id && e.type === 'start' && !e.undone);
    if (timed) doneOver += Math.max(0, workedMs(events, date, b.id, now) - b.duration * 60000);
  }
  // Enrolando que já passou: quanto cada atividade começou depois do previsto (e do fim da anterior)
  let pastEnrolando = 0;
  const base0 = new Date(`${date}T00:00:00`).getTime();
  const finishes = events.filter((e) => e.date === date && e.type === 'finish' && !e.undone).map((e) => e.ts);
  for (const b of blocks.filter((x) => x.status !== 'planned')) {
    const st = events.filter((e) => e.date === date && e.blockId === b.id && e.type === 'start' && !e.undone).reduce((m, e) => Math.min(m, e.ts), Infinity);
    if (!Number.isFinite(st)) continue;
    const prev = finishes.filter((f) => f <= st).reduce((m, f) => Math.max(m, f), 0);
    const z = Math.max(base0 + dayMin(b.start, ds) * 60000, prev, wakeTs);
    if (st > z) pastEnrolando += st - z;
  }
  const atrasoMs = enrolandoMs + pastEnrolando + overrunMs + doneOver;
  const cur = layers[0] === current ? current : undefined;
  const rest = layers.filter((l) => l !== cur).sort((a, b) => a.begin - b.begin);
  return { layers: cur ? [cur, ...rest] : rest, current: cur, doneCount, enrolandoMs, enrolandoSince, overrunMs, atrasoMs, free, finishAt: t, sleepAt, nowMin };
}
