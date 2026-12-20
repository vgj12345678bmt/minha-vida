// Camada de ações: cada ação do app existe uma única vez aqui.
// Os botões usam estas funções; no futuro, o assistente usará as mesmas.
import { addDays, dayMin, fromMin, logicalDate, nowDayMin, parseYmd } from '../core/dates';
import { newId } from '../core/ids';
import { nextFreeStart, planFromTemplate, proposeRestart, type DoseSlot, type RestartProposal } from '../core/plan';
import { defaultTemplates, sortBlocks } from '../core/templates';
import type { AppEvent, DayPlan, EventType, Item, ItemKind, Medication, Objective, PlanBlock, Priority, Settings } from '../core/types';
import { db } from './db';

export type Undo = () => Promise<void>;

export async function getSettings(): Promise<Settings | undefined> {
  return db.settings.get('main');
}

async function settingsOrThrow(): Promise<Settings> {
  const s = await getSettings();
  if (!s) throw new Error('Configuração inicial ausente');
  return s;
}

export async function today(now = Date.now()): Promise<string> {
  const s = await getSettings();
  return logicalDate(now, s?.dayStartHour ?? 4);
}

export async function onboard(input: { wakeTime: string; sleepTime: string; meds: { name: string; times: string[] }[] }) {
  const templates = defaultTemplates(input.wakeTime, input.sleepTime);
  const [estudos, academia, fds] = templates;
  const settings: Settings = {
    id: 'main',
    onboarded: true,
    wakeTime: input.wakeTime,
    sleepTime: input.sleepTime,
    dayStartHour: 4,
    weekdayTemplate: { 0: fds.id, 1: estudos.id, 2: academia.id, 3: estudos.id, 4: academia.id, 5: estudos.id, 6: fds.id },
    defaultTemplateId: estudos.id,
    waterContainers: [],
    percebiAlternatives: [
      'Segurar um objeto para as mãos (bolinha, anel, massinha).',
      'Lavar as mãos e passar hidratante.',
      'Sair da frente do espelho e beber um copo de água.',
    ],
    reviewTime: (() => {
      const m = dayMin(input.sleepTime) - 90;
      return fromMin(m);
    })(),
  };
  await db.transaction('rw', [db.settings, db.templates, db.meds], async () => {
    await db.templates.bulkPut(templates);
    await db.meds.bulkPut(input.meds.filter((m) => m.name.trim()).map((m) => ({ id: newId(), name: m.name.trim(), times: m.times, active: true })));
    await db.settings.put(settings);
  });
}

export async function ensurePlan(date: string): Promise<DayPlan> {
  const existing = await db.plans.get(date);
  if (existing) return existing;
  const s = await settingsOrThrow();
  const weekday = parseYmd(date).getDay();
  const tid = s.weekdayTemplate[weekday] ?? s.defaultTemplateId;
  const t = (await db.templates.get(tid)) ?? (await db.templates.toArray())[0];
  const plan = planFromTemplate(date, t, s.dayStartHour);
  // pendência agendada para este dia entra no bloco "Pendência do dia"
  const scheduled = await db.items.where('scheduledDate').equals(date).filter((i) => i.state === 'scheduled').first();
  if (scheduled) {
    const slot = plan.blocks.find((b) => b.category === 'pendencia' && !b.itemId);
    if (slot) {
      slot.title = scheduled.title;
      slot.itemId = scheduled.id;
      slot.duration = scheduled.durationMin ?? slot.duration;
      slot.firstStep = scheduled.nextStep ?? slot.firstStep;
    }
  }
  await db.plans.put(plan);
  return plan;
}

async function mutatePlan(date: string, fn: (p: DayPlan) => void): Promise<Undo> {
  const before = await ensurePlan(date);
  const snapshot = structuredClone(before);
  const next = structuredClone(before);
  fn(next);
  await db.plans.put(next);
  return async () => {
    await db.plans.put(snapshot);
  };
}

async function addEvent(type: EventType, date: string, blockId?: string, data?: Record<string, unknown>, ts = Date.now()): Promise<AppEvent> {
  const e: AppEvent = { id: newId(), ts, date, type, blockId, data };
  await db.events.add(e);
  return e;
}

async function undoEvents(ids: string[]) {
  await db.events.where('id').anyOf(ids).modify({ undone: true });
}

function findBlock(p: DayPlan, id: string): PlanBlock {
  const b = p.blocks.find((x) => x.id === id);
  if (!b) throw new Error('Atividade não encontrada');
  return b;
}

/** Comecei. Se outra atividade estiver em andamento, ela é pausada (um período, uma atividade). */
export async function startBlock(date: string, blockId: string, now = Date.now()): Promise<Undo> {
  const evIds: string[] = [];
  const plan = await ensurePlan(date);
  const undoPlan = await mutatePlan(date, () => {});
  const others = plan.blocks.filter((b) => b.status === 'active' && b.id !== blockId);
  for (const o of others) evIds.push((await addEvent('pause', date, o.id, { auto: true }, now)).id);
  const target = findBlock(plan, blockId);
  const type: EventType = target.status === 'paused' ? 'resume' : 'start';
  evIds.push((await addEvent(type, date, blockId, undefined, now)).id);
  await mutatePlan(date, (p) => {
    for (const b of p.blocks) {
      if (b.id === blockId) b.status = 'active';
      else if (b.status === 'active') b.status = 'paused';
    }
  });
  return async () => {
    await undoEvents(evIds);
    await undoPlan();
  };
}

/** Começar agora numa versão curta (metade do tempo, mínimo 5 min). */
export async function startShort(date: string, blockId: string): Promise<Undo> {
  const u1 = await mutatePlan(date, (p) => {
    const b = findBlock(p, blockId);
    b.duration = Math.max(5, Math.round(b.duration / 2 / 5) * 5);
    p.adjusted = true;
  });
  const u2 = await startBlock(date, blockId);
  return async () => {
    await u2();
    await u1();
  };
}

export async function pauseBlock(date: string, blockId: string, data?: { reason?: string; estMin?: number }): Promise<Undo> {
  const e = await addEvent('pause', date, blockId, data);
  const u = await mutatePlan(date, (p) => {
    findBlock(p, blockId).status = 'paused';
  });
  return async () => {
    await undoEvents([e.id]);
    await u();
  };
}

/** Atualiza motivo/estimativa da última pausa (opcional, depois do toque em Pausei). */
export async function annotateLastPause(blockId: string, data: { reason?: string; estMin?: number }) {
  const last = (await db.events.where('blockId').equals(blockId).toArray()).filter((e) => e.type === 'pause' && !e.undone).sort((a, b) => b.ts - a.ts)[0];
  if (last) await db.events.update(last.id, { data: { ...(last.data ?? {}), ...data } });
}

export async function resumeBlock(date: string, blockId: string): Promise<Undo> {
  return startBlock(date, blockId);
}

export async function finishBlock(date: string, blockId: string, now = Date.now()): Promise<Undo> {
  const plan = await ensurePlan(date);
  const b = findBlock(plan, blockId);
  const evIds: string[] = [];
  // concluir sem ter começado: registra só a conclusão (sem inventar tempo)
  evIds.push((await addEvent('finish', date, blockId, b.status === 'planned' ? { noTiming: true } : undefined, now)).id);
  const u = await mutatePlan(date, (p) => {
    findBlock(p, blockId).status = 'done';
  });
  let itemBefore: Item | undefined;
  if (b.itemId) {
    itemBefore = await db.items.get(b.itemId);
    if (itemBefore) await db.items.update(b.itemId, { state: 'done', updatedAt: Date.now() });
  }
  return async () => {
    await undoEvents(evIds);
    await u();
    if (itemBefore) await db.items.put(itemBefore);
  };
}

/** Depois de Concluí: "Uma parte". O que faltou pode virar pendência. */
export async function markPartial(date: string, blockId: string, leftover?: string): Promise<void> {
  const plan = await ensurePlan(date);
  const b = findBlock(plan, blockId);
  await mutatePlan(date, (p) => {
    findBlock(p, blockId).status = 'partial';
  });
  if (b.itemId) await db.items.update(b.itemId, { state: 'open', scheduledDate: undefined, updatedAt: Date.now() });
  if (leftover?.trim()) await capture(leftover.trim(), 'pendencia', `Faltou de: ${b.title}`, 'open');
}

export async function extendBlock(date: string, blockId: string, minutes = 10): Promise<Undo> {
  return mutatePlan(date, (p) => {
    findBlock(p, blockId).duration += minutes;
    p.adjusted = true;
  });
}

export async function addUnit(date: string, blockId: string, label = 'questões'): Promise<Undo> {
  return mutatePlan(date, (p) => {
    const b = findBlock(p, blockId);
    const u = b.units ?? { label, done: 0, marks: [] };
    u.done += 1;
    u.marks = [...u.marks, Date.now()];
    b.units = u;
  });
}

export async function setUnitTarget(date: string, blockId: string, target: number | undefined, label: string) {
  await mutatePlan(date, (p) => {
    const b = findBlock(p, blockId);
    b.units = { label, target, done: b.units?.done ?? 0, marks: b.units?.marks ?? [] };
  });
}

/** Deixar para outro dia: sai de hoje sem culpa; pendência vinculada volta para o banco. */
export async function skipBlock(date: string, blockId: string, reason = 'outro dia'): Promise<Undo> {
  const plan = await ensurePlan(date);
  const b = findBlock(plan, blockId);
  const u = await mutatePlan(date, (p) => {
    const x = findBlock(p, blockId);
    x.status = 'skipped';
    x.skipReason = reason;
    p.adjusted = true;
  });
  let itemBefore: Item | undefined;
  if (b.itemId) {
    itemBefore = await db.items.get(b.itemId);
    await db.items.update(b.itemId, { state: 'open', scheduledDate: undefined, updatedAt: Date.now() });
  }
  return async () => {
    await u();
    if (itemBefore) await db.items.put(itemBefore);
  };
}

/** Encaixar mais tarde: próxima vaga livre hoje, sem empurrar os outros. */
export async function moveLater(date: string, blockId: string, now = Date.now()): Promise<{ undo?: Undo; newStart?: string }> {
  const s = await settingsOrThrow();
  const plan = await ensurePlan(date);
  const b = findBlock(plan, blockId);
  const from = Math.ceil((nowDayMin(now, date, s.dayStartHour) + 15) / 5) * 5;
  const slot = nextFreeStart(plan, from, b.duration, blockId, s.dayStartHour);
  if (slot === undefined) return {};
  const newStart = fromMin(slot);
  const undo = await mutatePlan(date, (p) => {
    findBlock(p, blockId).start = newStart;
    p.blocks = sortBlocks(p.blocks, s.dayStartHour);
    p.adjusted = true;
  });
  return { undo, newStart };
}

export async function getRestartProposal(date: string, now = Date.now()): Promise<RestartProposal> {
  const s = await settingsOrThrow();
  return proposeRestart(await ensurePlan(date), now, s.dayStartHour);
}

export async function applyRestart(date: string, proposal: RestartProposal): Promise<Undo> {
  return mutatePlan(date, (p) => {
    const removed = proposal.removed.map((r) => ({ ...r, status: 'skipped' as const, skipReason: 'recomeçar' }));
    p.blocks = [...proposal.blocks, ...removed];
    p.adjusted = true;
  });
}

export async function setEssentialMode(date: string, on: boolean): Promise<Undo> {
  return mutatePlan(date, (p) => {
    p.essentialMode = on;
  });
}

export async function updateBlock(date: string, blockId: string, patch: Partial<PlanBlock>): Promise<Undo> {
  const s = await settingsOrThrow();
  return mutatePlan(date, (p) => {
    Object.assign(findBlock(p, blockId), patch);
    p.blocks = sortBlocks(p.blocks, s.dayStartHour);
    p.adjusted = true;
  });
}

export async function addBlock(date: string, block: Omit<PlanBlock, 'id' | 'status'>): Promise<Undo> {
  const s = await settingsOrThrow();
  return mutatePlan(date, (p) => {
    p.blocks = sortBlocks([...p.blocks, { ...block, id: newId(), status: 'planned' }], s.dayStartHour);
    p.adjusted = true;
  });
}

export async function changeTemplate(date: string, templateId: string): Promise<Undo> {
  const s = await settingsOrThrow();
  const t = await db.templates.get(templateId);
  if (!t) throw new Error('Modelo não encontrado');
  const before = await ensurePlan(date);
  const fresh = planFromTemplate(date, t, s.dayStartHour);
  fresh.priority = before.priority;
  fresh.reviewed = before.reviewed;
  // preserva o que já aconteceu hoje
  const happened = before.blocks.filter((b) => b.status !== 'planned');
  fresh.blocks = sortBlocks([...happened, ...fresh.blocks], s.dayStartHour);
  await db.plans.put(fresh);
  return async () => {
    await db.plans.put(before);
  };
}

export async function setPriority(date: string, priority: Priority | undefined): Promise<Undo> {
  return mutatePlan(date, (p) => {
    p.priority = priority;
  });
}

export async function markReviewed(date: string): Promise<void> {
  await mutatePlan(date, (p) => {
    p.reviewed = true;
  });
}

// ---------- registros de um toque ----------

export async function logWater(ml: number, containerId?: string): Promise<Undo> {
  const date = await today();
  const e = await addEvent('water', date, undefined, { ml, containerId });
  return () => undoEvents([e.id]);
}

export async function addWaterContainer(name: string, ml: number, makeDefault = true) {
  const s = await settingsOrThrow();
  const c = { id: newId(), name, ml };
  await db.settings.put({ ...s, waterContainers: [...s.waterContainers, c], defaultWaterId: makeDefault ? c.id : s.defaultWaterId ?? c.id });
  return c;
}

export async function logDose(slot: DoseSlot): Promise<Undo> {
  const date = await today();
  const ids: string[] = [];
  for (const m of slot.meds) ids.push((await addEvent('med', date, undefined, { medId: m.id, name: m.name, time: slot.time })).id);
  return () => undoEvents(ids);
}

export async function logPercebi(context?: string, alternative?: string): Promise<AppEvent> {
  return addEvent('percebi', await today(), undefined, { context, alternative });
}

export async function annotateEvent(id: string, data: Record<string, unknown>) {
  const e = await db.events.get(id);
  if (e) await db.events.update(id, { data: { ...(e.data ?? {}), ...data } });
}

export async function logWake(): Promise<void> {
  const date = await today();
  const already = await db.events.where('date').equals(date).filter((e) => e.type === 'wake' && !e.undone).first();
  if (!already) await addEvent('wake', date);
}

// ---------- captura e itens ----------

export async function capture(title: string, kind?: ItemKind, context?: string, state: Item['state'] = 'inbox'): Promise<Item> {
  const now = Date.now();
  const item: Item = { id: newId(), title, kind, state, createdAt: now, updatedAt: now, context };
  await db.items.add(item);
  return item;
}

export async function updateItem(id: string, patch: Partial<Item>): Promise<Undo> {
  const before = await db.items.get(id);
  await db.items.update(id, { ...patch, updatedAt: Date.now() });
  return async () => {
    if (before) await db.items.put(before);
  };
}

export async function deleteItem(id: string): Promise<Undo> {
  const before = await db.items.get(id);
  await db.items.delete(id);
  return async () => {
    if (before) await db.items.put(before);
  };
}

/** Programa uma pendência num dia: ocupa o bloco "Pendência do dia" ou a próxima vaga. */
export async function scheduleItem(itemId: string, date: string): Promise<void> {
  const s = await settingsOrThrow();
  const item = await db.items.get(itemId);
  if (!item) return;
  await db.items.update(itemId, { state: 'scheduled', scheduledDate: date, updatedAt: Date.now() });
  const plan = await db.plans.get(date);
  if (!plan) return; // será aplicada quando o dia for gerado
  await mutatePlan(date, (p) => {
    const slot = p.blocks.find((b) => b.category === 'pendencia' && !b.itemId && b.status === 'planned');
    if (slot) {
      slot.title = item.title;
      slot.itemId = item.id;
      slot.duration = item.durationMin ?? slot.duration;
      slot.firstStep = item.nextStep ?? slot.firstStep;
    } else {
      const dur = item.durationMin ?? 30;
      const start = nextFreeStart(p, dayMin(s.wakeTime, s.dayStartHour) + 120, dur, undefined, s.dayStartHour);
      if (start !== undefined) {
        p.blocks = sortBlocks(
          [...p.blocks, { id: newId(), title: item.title, start: fromMin(start), duration: dur, category: 'pendencia', kind: 'flexible', timed: true, firstStep: item.nextStep, status: 'planned', itemId: item.id }],
          s.dayStartHour,
        );
      }
    }
    p.adjusted = true;
  });
}

/** Sugestão de pendência: a mais antiga em aberto, preferindo as curtas (até 30 min). */
export async function suggestPendencia(excludeIds: string[] = []): Promise<Item | undefined> {
  const open = (await db.items.where('state').equals('open').toArray())
    .filter((i) => (i.kind === 'pendencia' || i.kind === 'tarefa' || i.kind === 'compra' || !i.kind) && !excludeIds.includes(i.id))
    .sort((a, b) => a.createdAt - b.createdAt);
  return open.find((i) => (i.durationMin ?? 30) <= 30) ?? open[0];
}

// ---------- objetivos, medicações, modelos ----------

export async function saveObjective(o: Partial<Objective> & { title: string; horizon: Objective['horizon'] }): Promise<Objective> {
  const existing = o.id ? await db.objectives.get(o.id) : undefined;
  const obj: Objective = { state: 'active', createdAt: Date.now(), ...existing, ...o, id: o.id ?? newId() } as Objective;
  await db.objectives.put(obj);
  return obj;
}

export async function addProgress(id: string, delta: number): Promise<Undo> {
  const before = await db.objectives.get(id);
  if (!before) return async () => {};
  const done = Math.max(0, (before.done ?? 0) + delta);
  await db.objectives.put({ ...before, done, progressLog: [...(before.progressLog ?? []), { ts: Date.now(), delta }] });
  return async () => {
    await db.objectives.put(before);
  };
}

export async function saveMed(m: Partial<Medication> & { name: string; times: string[] }): Promise<void> {
  await db.meds.put({ active: true, ...m, id: m.id ?? newId() } as Medication);
}

export async function tomorrowOf(date: string) {
  return addDays(date, 1);
}
