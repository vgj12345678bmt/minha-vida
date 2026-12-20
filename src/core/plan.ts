import { dayMin, fromMin, nowDayMin } from './dates';
import { newId } from './ids';
import { sortBlocks } from './templates';
import type { AppEvent, DayPlan, DayTemplate, Medication, PlanBlock } from './types';

export function planFromTemplate(date: string, t: DayTemplate, dayStartHour = 4): DayPlan {
  return {
    date,
    templateId: t.id,
    templateName: t.name,
    blocks: sortBlocks(
      t.blocks.map((b) => ({ ...b, id: newId(), sourceBlockId: b.id, status: 'planned' as const })),
      dayStartHour,
    ),
    reviewed: false,
    adjusted: false,
    essentialMode: false,
    createdAt: Date.now(),
  };
}

export function visibleBlocks(plan: DayPlan): PlanBlock[] {
  const list = plan.blocks.filter((b) => b.status !== 'skipped');
  if (!plan.essentialMode) return list;
  return list.filter((b) => b.essential || b.kind === 'fixed' || b.status === 'active' || b.status === 'paused');
}

export const isOpen = (b: PlanBlock) => b.status === 'planned';

export type FocusKind = 'active' | 'paused' | 'now' | 'late' | 'upcoming' | 'ended';

export interface Focus {
  kind: FocusKind;
  block?: PlanBlock;
  next?: PlanBlock;
  minutesLate?: number;
  minutesUntil?: number;
}

/**
 * Decide o que a tela Hoje mostra: só UMA atividade.
 * Prioridade: em andamento > pausada > a primeira pendente cujo horário já chegou > a próxima.
 * Blocos de sono não viram "atividade atual".
 */
export function currentFocus(plan: DayPlan, now: number, dayStartHour = 4): Focus {
  const blocks = visibleBlocks(plan).filter((b) => b.category !== 'sono');
  const nm = nowDayMin(now, plan.date, dayStartHour);
  const active = blocks.find((b) => b.status === 'active');
  const after = (b?: PlanBlock) => (b ? blocks.filter((x) => isOpen(x) && x.id !== b.id && dayMin(x.start, dayStartHour) >= dayMin(b.start, dayStartHour))[0] : undefined);
  if (active) return { kind: 'active', block: active, next: after(active) };
  const paused = blocks.find((b) => b.status === 'paused');
  if (paused) return { kind: 'paused', block: paused, next: after(paused) };
  const open = blocks.filter(isOpen);
  const due = open.find((b) => dayMin(b.start, dayStartHour) <= nm);
  if (due) {
    const start = dayMin(due.start, dayStartHour);
    const late = nm - start;
    const kind: FocusKind = late > Math.max(due.duration, 15) ? 'late' : 'now';
    return { kind, block: due, next: open.find((b) => b.id !== due.id), minutesLate: late };
  }
  const upcoming = open[0];
  if (upcoming) {
    return { kind: 'upcoming', block: upcoming, next: open[1], minutesUntil: dayMin(upcoming.start, dayStartHour) - nm };
  }
  return { kind: 'ended', next: undefined };
}

/** Ponto de partida para a "próxima vaga": depois de blocos fixos e âncoras que já estão no caminho. */
export function nextFreeStart(plan: DayPlan, fromMinute: number, duration: number, excludeId?: string, dayStartHour = 4): number | undefined {
  const sleep = plan.blocks.find((b) => b.category === 'sono');
  const limit = sleep ? dayMin(sleep.start, dayStartHour) : 24 * 60 + dayStartHour * 60;
  const busy = plan.blocks
    .filter((b) => b.id !== excludeId && b.status !== 'skipped' && b.status !== 'done' && b.status !== 'partial' && b.category !== 'sono')
    .map((b) => ({ s: dayMin(b.start, dayStartHour), e: dayMin(b.start, dayStartHour) + b.duration }))
    .sort((a, b) => a.s - b.s);
  let t = fromMinute;
  for (const iv of busy) {
    if (iv.e <= t) continue;
    if (iv.s >= t + duration) break;
    t = Math.max(t, iv.e);
  }
  return t + duration <= limit ? t : undefined;
}

export interface RestartProposal {
  blocks: PlanBlock[];
  removed: PlanBlock[]; // vão para "outro dia"
}

/**
 * Recomeçar meu dia: a partir de agora, mantém compromissos fixos e o sono nos horários,
 * reencaixa âncoras e essenciais primeiro (banho continua primeiro se não foi feito),
 * depois os flexíveis/protegidos que couberem. O que não couber sai de hoje — nada é empilhado.
 */
export function proposeRestart(plan: DayPlan, now: number, dayStartHour = 4): RestartProposal {
  const nm = nowDayMin(now, plan.date, dayStartHour);
  const start = Math.ceil(nm / 5) * 5;
  const keepFixed = plan.blocks.filter((b) => b.kind === 'fixed' || b.category === 'sono' || !isOpen(b));
  const open = plan.blocks.filter((b) => isOpen(b) && b.kind !== 'fixed' && b.category !== 'sono');
  const futureOpen = open.filter((b) => dayMin(b.start, dayStartHour) >= start);
  const pastOpen = open.filter((b) => dayMin(b.start, dayStartHour) < start);
  // ordem de reencaixe: âncoras/essenciais atrasados primeiro, depois os que já eram futuros (na ordem), depois flexíveis atrasados
  const order = [
    ...pastOpen.filter((b) => b.kind === 'anchor' || b.essential),
    ...futureOpen,
    ...pastOpen.filter((b) => !(b.kind === 'anchor' || b.essential)),
  ];
  const draft: DayPlan = { ...plan, blocks: [...keepFixed] };
  const removed: PlanBlock[] = [];
  let cursor = start;
  for (const b of order) {
    const wanted = Math.max(cursor, futureOpen.includes(b) ? dayMin(b.start, dayStartHour) : cursor);
    const slot = nextFreeStart(draft, wanted, b.duration, b.id, dayStartHour);
    if (slot === undefined) {
      removed.push(b);
      continue;
    }
    const placed = { ...b, start: fromMin(slot) };
    draft.blocks.push(placed);
    cursor = slot + b.duration;
  }
  return { blocks: sortBlocks(draft.blocks, dayStartHour), removed };
}

export interface DoseSlot {
  time: string;
  meds: Medication[];
}

/** Próximo horário de dose ainda não confirmado hoje, a partir de 60 min antes do horário. */
export function dueDose(meds: Medication[], events: AppEvent[], date: string, now: number, dayStartHour = 4): DoseSlot | undefined {
  const nm = nowDayMin(now, date, dayStartHour);
  const taken = new Set(
    events.filter((e) => e.type === 'med' && e.date === date && !e.undone).map((e) => `${e.data?.medId}@${e.data?.time}`),
  );
  const slots = new Map<string, Medication[]>();
  for (const m of meds.filter((x) => x.active)) {
    for (const t of m.times) {
      if (taken.has(`${m.id}@${t}`)) continue;
      if (dayMin(t, dayStartHour) - 60 > nm) continue;
      slots.set(t, [...(slots.get(t) ?? []), m]);
    }
  }
  const sorted = [...slots.entries()].sort((a, b) => dayMin(a[0], dayStartHour) - dayMin(b[0], dayStartHour));
  if (!sorted.length) return undefined;
  return { time: sorted[0][0], meds: sorted[0][1] };
}

export function pendingDoseSlots(meds: Medication[], events: AppEvent[], date: string, now: number, dayStartHour = 4): DoseSlot[] {
  const out: DoseSlot[] = [];
  let evs = events;
  for (let i = 0; i < 10; i++) {
    const d = dueDose(meds, evs, date, now, dayStartHour);
    if (!d) break;
    out.push(d);
    evs = [...evs, ...d.meds.map((m) => ({ id: 'x', ts: 0, date, type: 'med' as const, data: { medId: m.id, time: d.time } }))];
  }
  return out;
}

export function waterToday(events: AppEvent[], date: string): number {
  return events.filter((e) => e.type === 'water' && e.date === date && !e.undone).reduce((s, e) => s + Number(e.data?.ml ?? 0), 0);
}
