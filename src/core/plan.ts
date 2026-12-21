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

export type FocusKind = 'active' | 'paused' | 'now' | 'late' | 'upcoming' | 'night' | 'ended';

export interface Focus {
  kind: FocusKind;
  block?: PlanBlock;
  next?: PlanBlock;
  /** as próximas (até 3) depois da atividade em foco */
  after: PlanBlock[];
  /** ficaram para trás há tempo demais para continuar como "agora" (vão para o cartão "Vamos retomar?") */
  missed: PlanBlock[];
  minutesLate?: number;
  minutesUntil?: number;
}

/** Quanto tempo depois do horário uma atividade ainda é oferecida como "agora". Depois disso ela fica para trás. */
export function missedAfter(b: PlanBlock): number {
  if (b.kind === 'fixed') return b.duration; // compromisso que já acabou não é mais "agora"
  return Math.max(b.duration + 60, 90);
}

/** Janela da noite: a partir de 30 min antes de dormir a tela Hoje encerra o dia. */
export const NIGHT_WINDOW = 30;

/**
 * Decide o que a tela Hoje mostra: só UMA atividade, com contexto de horário.
 * Prioridade: em andamento > pausada > fim do dia (perto de dormir) > banho logo depois de acordar >
 * a primeira pendente cujo horário chegou e ainda faz sentido > a próxima.
 * O que ficou muito para trás não vira "agora": vai para `missed` (o cartão "Vamos retomar?").
 * Blocos de sono não viram "atividade atual".
 */
export function currentFocus(plan: DayPlan, now: number, dayStartHour = 4, wakeTs?: number): Focus {
  const all = visibleBlocks(plan);
  const blocks = all.filter((b) => b.category !== 'sono');
  const nm = nowDayMin(now, plan.date, dayStartHour);
  const st = (b: PlanBlock) => dayMin(b.start, dayStartHour);
  const open = blocks.filter(isOpen);
  const sleep = all.find((b) => b.category === 'sono');
  const sleepMin = sleep ? st(sleep) : undefined;
  const isMissed = (b: PlanBlock) => nm - st(b) > missedAfter(b);
  const night = sleepMin !== undefined && nm >= sleepMin - NIGHT_WINDOW;
  const afterOf = (b?: PlanBlock) => open.filter((x) => x.id !== b?.id && !isMissed(x) && (!b || st(x) >= st(b))).slice(0, 3);

  const active = blocks.find((b) => b.status === 'active');
  if (active) return { kind: 'active', block: active, next: afterOf(active)[0], after: afterOf(active), missed: [] };
  const paused = blocks.find((b) => b.status === 'paused');
  if (paused) return { kind: 'paused', block: paused, next: afterOf(paused)[0], after: afterOf(paused), missed: [] };

  if (night) {
    // perto de dormir: só os cuidados da noite que ainda estão abertos; o que é da manhã não aparece
    const evening = open.filter((b) => st(b) >= sleepMin! - 4 * 60 && b.kind !== 'fixed' && (b.category === 'autocuidado' || b.category === 'descanso' || st(b) + b.duration > nm - 30));
    const block = evening[0];
    return { kind: 'night', block, next: evening[1], after: evening.slice(1, 4), missed: [] };
  }

  const missed = open.filter(isMissed);
  const live = open.filter((b) => !isMissed(b));

  // acabou de acordar: a âncora da manhã (banho) vem primeiro, mesmo que o horário já tenha passado
  if (wakeTs !== undefined && now - wakeTs < 2 * 3600_000) {
    const anchor = open.find((b) => b.kind === 'anchor' && b.category === 'autocuidado' && st(b) <= nm + 60 && (sleepMin === undefined || st(b) < sleepMin - 240));
    if (anchor) {
      // a sequência da manhã (vestir, café...) vem logo depois do banho, não vai para "ficou para trás"
      const morning = missed.filter((x) => x.id !== anchor.id && (x.kind === 'anchor' || x.essential) && st(x) < st(anchor) + 180);
      const rest = [...morning, ...open.filter((x) => x.id !== anchor.id && !isMissed(x))].slice(0, 3);
      return { kind: 'now', block: anchor, next: rest[0], after: rest, missed: missed.filter((x) => x.id !== anchor.id && !morning.includes(x)) };
    }
  }

  const due = live.find((b) => st(b) <= nm);
  if (due) {
    const late = nm - st(due);
    const kind: FocusKind = late > Math.max(due.duration, 15) ? 'late' : 'now';
    const after = afterOf(due);
    return { kind, block: due, next: after[0], after, missed, minutesLate: late };
  }
  const upcoming = live[0];
  if (upcoming) {
    const after = afterOf(upcoming);
    return { kind: 'upcoming', block: upcoming, next: after[0], after, missed, minutesUntil: st(upcoming) - nm };
  }
  return { kind: 'ended', after: [], missed };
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
  // à noite (3 h antes de dormir), o que era da manhã/tarde não volta: fica para outro dia
  const sleepB = plan.blocks.find((b) => b.category === 'sono');
  const evening = sleepB ? start >= dayMin(sleepB.start, dayStartHour) - 180 : false;
  const stale = evening ? pastOpen.filter((b) => dayMin(b.start, dayStartHour) < 15 * 60) : [];
  const order = [
    ...pastOpen.filter((b) => !stale.includes(b) && (b.kind === 'anchor' || b.essential)),
    ...futureOpen,
    ...pastOpen.filter((b) => !stale.includes(b) && !(b.kind === 'anchor' || b.essential)),
  ];
  const draft: DayPlan = { ...plan, blocks: [...keepFixed] };
  const removed: PlanBlock[] = [...stale];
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
