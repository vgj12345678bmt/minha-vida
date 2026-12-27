// Camada de ações: cada ação do app existe uma única vez aqui.
// Os botões usam estas funções; no futuro, o assistente usará as mesmas.
import { addDays, dayMin, fromMin, logicalDate, nowDayMin, parseYmd, toMin } from '../core/dates';
import { blockedByCourseOrder, enforceCourseOrder, noTime, projectNameOf, setCourseShort, taskTitle } from '../core/study';
import { newId } from '../core/ids';
import { nextFreeStart, planFromTemplate, proposeRestart, type DoseSlot, type RestartProposal } from '../core/plan';
import { defaultTemplates, sortBlocks, workTemplates } from '../core/templates';
import type { AppEvent, Appt, DayPlan, EventType, Item, ItemKind, Medication, Objective, PlanBlock, Priority, Settings } from '../core/types';
import { tsOf } from '../core/dates';
import { actionOccursOn, objectiveLiveOn } from '../core/objplan';
import Dexie from 'dexie';
import { db } from './db';
import { enforcePlan } from './study';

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
    dayStartHour: 0,
    midnightDay: true,
    weekdayTemplate: { 0: fds.id, 1: estudos.id, 2: academia.id, 3: estudos.id, 4: academia.id, 5: estudos.id, 6: fds.id },
    defaultTemplateId: estudos.id,
    waterContainers: [],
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

/**
 * O plano do dia. Hoje e dias futuros são montados a partir do modelo e guardados.
 * Dia passado sem plano: só uma prévia do modelo, que NÃO é guardada (consultar o calendário
 * não pode criar histórico). Ele só é guardado se você registrar algo nele (persist = true).
 */
const previews = new Map<string, DayPlan>(); // a mesma prévia (mesmos ids) até ser guardada

/** Grava o dia; dentro de uma leitura ao vivo (só leitura), grava logo depois, fora dela. */
async function putPlanSafe(p: DayPlan) {
  const tx = Dexie.currentTransaction;
  if (tx && tx.mode === 'readonly') { const copy = structuredClone(p); setTimeout(() => void db.plans.put(copy), 0); return; }
  await db.plans.put(p);
}

export async function ensurePlan(date: string, persist?: boolean): Promise<DayPlan> {
  const existing = await db.plans.get(date);
  if (existing) {
    const s0 = await db.settings.get('main');
    // dia futuro ainda intocado, feito por modelo: vira dia do zero (ela monta)
    if (s0 && (s0.dayMode ?? 'zero') === 'zero' && existing.templateId !== 'zero' && !existing.adjusted
      && date >= logicalDate(Date.now(), s0.dayStartHour) && existing.blocks.every((x) => x.status === 'planned')
      && !(await db.events.where('date').equals(date).filter((e) => e.type !== 'seen').count())) {
      // v18: nada entra sozinho no dia (estudos e objetivos viram sugestões em Montar meu dia); compromisso com hora fica.
      const z = zeroPlan(date, s0);
      for (const a of await db.appts.where('date').equals(date).toArray()) insertApptBlocks(z, a, s0.dayStartHour);
      if (existing.preview) z.preview = true;
      if (persist !== false) await putPlanSafe(z);
      return z;
    }
    if (s0 && date >= logicalDate(Date.now(), s0.dayStartHour) && (await syncStudyBlocks(existing, s0)) && persist !== false) await putPlanSafe(existing);
    return existing;
  }
  const s = await settingsOrThrow();
  const keep = persist ?? date >= logicalDate(Date.now(), s.dayStartHour);
  const cached = previews.get(date);
  if (cached) {
    if (!keep) return cached;
    previews.delete(date);
    const real = { ...cached, createdAt: Date.now() };
    delete real.preview;
    await db.plans.put(real);
    return real;
  }
  const weekday = parseYmd(date).getDay();
  const tid = s.weekdayTemplate[weekday] ?? s.defaultTemplateId;
  const t = (await db.templates.get(tid)) ?? (await db.templates.toArray())[0];
  const plan = (s.dayMode ?? 'zero') === 'zero' ? zeroPlan(date, s) : planFromTemplate(date, t, s.dayStartHour);
  await syncStudyBlocks(plan, s);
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
  const appts = await db.appts.where('date').equals(date).toArray();
  for (const a of appts) insertApptBlocks(plan, a, s.dayStartHour);
  if ((s.dayMode ?? 'zero') !== 'zero') for (const o of await db.objectives.toArray()) insertObjectiveBlocks(plan, o, s.dayStartHour);
  if (!keep) {
    const pv = { ...plan, preview: true };
    previews.set(date, pv);
    return pv;
  }
  await db.plans.put(plan);
  return plan;
}

/** Ações de um objetivo que caem neste dia viram atividades (uma vez só). */
function insertObjectiveBlocks(p: DayPlan, o: Objective, dayStartHour: number) {
  if (!objectiveLiveOn(o, p.date)) return;
  const add: PlanBlock[] = [];
  for (const a of o.actions ?? []) {
    if (!actionOccursOn(a, p.date) || p.blocks.some((b) => b.actionId === a.id)) continue;
    add.push({ id: newId(), title: a.text, start: a.time, duration: a.duration, category: a.category ?? 'outro', kind: 'flexible', status: 'planned', objectiveId: o.id, actionId: a.id, timed: a.duration >= 15 });
  }
  if (add.length) p.blocks = sortBlocks([...p.blocks, ...add], dayStartHour);
}

/** Depois de editar um objetivo: atualiza os dias já montados, de hoje em diante (só o que ainda não começou). */
export async function syncObjectiveBlocks(objectiveId: string, from: string) {
  const s = await settingsOrThrow();
  const o = await db.objectives.get(objectiveId);
  const plans = await db.plans.where('date').aboveOrEqual(from).toArray();
  for (const plan of plans) {
    const before = plan.blocks.length;
    const keep = plan.blocks.filter((b) => b.objectiveId !== objectiveId || b.status !== 'planned');
    const changed = keep.length !== before;
    plan.blocks = keep;
    if (o) insertObjectiveBlocks(plan, o, s.dayStartHour);
    if (changed || plan.blocks.length !== keep.length) await db.plans.put(plan);
  }
}

/** Estou atrasada: empurra o que ainda não começou, sem mexer em compromissos nem no sono. O que passar da hora de dormir fica para outro dia. */
export async function runLate(date: string, minutes: number, now = Date.now()): Promise<{ undo: Undo; moved: number; dropped: number }> {
  const s = await settingsOrThrow();
  let moved = 0;
  let dropped = 0;
  const undo = await mutatePlan(date, (p) => {
    const nm = nowDayMin(now, date, s.dayStartHour);
    const sleep = p.blocks.find((b) => b.category === 'sono');
    const limit = sleep ? dayMin(sleep.start, s.dayStartHour) : 24 * 60 + s.dayStartHour * 60;
    for (const b of p.blocks) {
      if (b.status !== 'planned' || b.apptId || b.category === 'sono') continue;
      const st = dayMin(b.start, s.dayStartHour);
      if (st + b.duration <= nm) continue; // já passou: fica como está
      const ns = Math.max(st, nm) + minutes;
      if (ns + b.duration > limit) {
        b.status = 'skipped';
        b.skipReason = 'outro dia';
        dropped++;
      } else {
        b.start = fromMin(ns);
        moved++;
      }
    }
    p.blocks = sortBlocks(p.blocks, s.dayStartHour);
    p.adjusted = true;
  });
  return { undo, moved, dropped };
}

/** Coloca um compromisso no plano do dia (e o tempo de se arrumar antes, se houver). */
function insertApptBlocks(p: DayPlan, a: Appt, dayStartHour: number) {
  if (p.blocks.some((b) => b.apptId === a.id)) return;
  const blocks: PlanBlock[] = [];
  const lead = (a.prepMin ?? 0) + (a.travelMin ?? 0);
  if (lead > 0) {
    const prepStart = fromMin(Math.max(0, dayMin(a.start, dayStartHour) - lead));
    blocks.push({ id: newId(), title: `Arrumar-se e sair · ${a.title}`, start: prepStart, duration: lead, category: 'autocuidado', kind: 'fixed', status: 'planned', apptId: a.id, timed: true, firstStep: 'Separar a roupa e o que levar.' });
  }
  blocks.push({ id: newId(), title: a.title, start: a.start, duration: a.duration, category: a.category, kind: 'fixed', status: 'planned', apptId: a.id });
  p.blocks = sortBlocks([...p.blocks, ...blocks], dayStartHour);
}

/** Compromisso com data e hora: fonte única. Aparece na agenda daquele dia, sem duplicar. */
export async function saveAppt(a: Omit<Appt, 'id'> & { id?: string }): Promise<Appt> {
  const s = await settingsOrThrow();
  const appt: Appt = { ...a, id: a.id ?? newId() };
  const old = a.id ? await db.appts.get(a.id) : undefined;
  await db.appts.put(appt);
  // remove versão anterior dos planos já criados
  for (const d of new Set([old?.date, appt.date].filter(Boolean) as string[])) {
    const plan = await db.plans.get(d);
    if (!plan) continue;
    plan.blocks = plan.blocks.filter((b) => b.apptId !== appt.id || b.status !== 'planned');
    if (d === appt.date) insertApptBlocks(plan, appt, s.dayStartHour);
    await db.plans.put(plan);
  }
  return appt;
}

export async function deleteAppt(id: string): Promise<Undo> {
  const before = await db.appts.get(id);
  if (!before) return async () => {};
  const plan = await db.plans.get(before.date);
  const planBefore = plan ? structuredClone(plan) : undefined;
  await db.appts.delete(id);
  if (plan) {
    plan.blocks = plan.blocks.filter((b) => b.apptId !== id || b.status !== 'planned');
    await db.plans.put(plan);
  }
  return async () => {
    await db.appts.put(before);
    if (planBefore) await db.plans.put(planBefore);
  };
}

async function mutatePlan(date: string, fn: (p: DayPlan) => void): Promise<Undo> {
  const before = await ensurePlan(date, true);
  const snapshot = structuredClone(before);
  const next = structuredClone(before);
  fn(next);
  delete next.preview;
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
  const studyBefore = b.studyId ? await db.studyItems.get(b.studyId) : undefined;
  if (studyBefore && studyBefore.status !== 'feito') await db.studyItems.put({ ...studyBefore, status: 'feito', doneAt: now, skippedOn: undefined });
  // desafio vinculado a esta atividade conclui junto (um registro só)
  const linked = (await db.challenges.where('date').equals(date).toArray()).filter((c) => c.blockId === blockId && c.state !== 'done');
  for (const c of linked) await db.challenges.update(c.id, { state: 'done' });
  return async () => {
    await undoEvents(evIds);
    await u();
    if (itemBefore) await db.items.put(itemBefore);
    if (studyBefore) await db.studyItems.put(studyBefore);
    for (const c of linked) await db.challenges.put(c);
  };
}

/** "Registrar tempo": termina a atividade em andamento como se tivesse levado `minutes`.
 *  O tempo depois disso, sem nada em andamento, passa a contar como Enrolando. */
export async function finishBlockAfter(date: string, blockId: string, minutes: number, now = Date.now()): Promise<Undo> {
  const evs = (await db.events.where('date').equals(date).toArray()).filter((e) => e.blockId === blockId && !e.undone && (e.type === 'start' || e.type === 'resume'));
  const first = evs.reduce((m, e) => Math.min(m, e.ts), Infinity);
  const end = Number.isFinite(first) ? Math.min(now, first + Math.max(1, minutes) * 60000) : now;
  return finishBlock(date, blockId, end);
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
  const before: Medication[] = [];
  for (const m of slot.meds) {
    ids.push((await addEvent('med', date, undefined, { medId: m.id, name: m.name, time: slot.time })).id);
    const cur = await db.meds.get(m.id);
    if (cur && typeof cur.stock === 'number') {
      before.push(structuredClone(cur));
      await db.meds.update(m.id, { stock: Math.max(0, cur.stock - (cur.perDose ?? 1)) });
    }
  }
  return async () => {
    await undoEvents(ids);
    for (const m of before) await db.meds.put(m);
  };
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

// ---------- correções: tudo pode ser desfeito ou ajustado depois ----------

async function blockEvents(date: string, blockId: string) {
  return (await db.events.where('blockId').equals(blockId).toArray()).filter((e) => e.date === date && !e.undone);
}

/** "Iniciei sem querer": apaga o início e volta a atividade para "a fazer", sem deixar tempo registrado. */
export async function cancelStart(date: string, blockId: string): Promise<Undo> {
  const evs = await blockEvents(date, blockId);
  await undoEvents(evs.map((e) => e.id));
  const u = await mutatePlan(date, (p) => {
    findBlock(p, blockId).status = 'planned';
  });
  return async () => {
    await db.events.where('id').anyOf(evs.map((e) => e.id)).modify({ undone: false });
    await u();
  };
}

/** Desmarcar uma atividade concluída (ou pulada) por engano. */
export async function reopenBlock(date: string, blockId: string): Promise<Undo> {
  const evs = (await blockEvents(date, blockId)).filter((e) => e.type === 'finish');
  await undoEvents(evs.map((e) => e.id));
  const plan = await ensurePlan(date);
  const hadStart = (await blockEvents(date, blockId)).some((e) => e.type === 'start');
  const b = findBlock(plan, blockId);
  const u = await mutatePlan(date, (p) => {
    const x = findBlock(p, blockId);
    x.status = hadStart ? 'paused' : 'planned';
    x.skipReason = undefined;
  });
  let itemBefore: Item | undefined;
  if (b.itemId) {
    itemBefore = await db.items.get(b.itemId);
    await db.items.update(b.itemId, { state: 'scheduled', updatedAt: Date.now() });
  }
  return async () => {
    await db.events.where('id').anyOf(evs.map((e) => e.id)).modify({ undone: false });
    await u();
    if (itemBefore) await db.items.put(itemBefore);
  };
}

/** Corrigir os horários reais (ex.: esqueci de apertar Comecei/Concluí). Substitui o registro desta atividade. */
export async function correctTimes(date: string, blockId: string, start: string, end?: string): Promise<Undo> {
  const s = await settingsOrThrow();
  const evs = await blockEvents(date, blockId);
  await undoEvents(evs.map((e) => e.id));
  const startTs = tsOf(date, start, s.dayStartHour);
  const ids = [(await addEvent('start', date, blockId, { corrected: true }, startTs)).id];
  let endTs: number | undefined;
  if (end) {
    endTs = tsOf(date, end, s.dayStartHour);
    if (endTs <= startTs) throw new Error('O fim precisa ser depois do início.');
    ids.push((await addEvent('finish', date, blockId, { corrected: true }, endTs)).id);
  }
  const u = await mutatePlan(date, (p) => {
    findBlock(p, blockId).status = end ? 'done' : 'active';
  });
  return async () => {
    await undoEvents(ids);
    await db.events.where('id').anyOf(evs.map((e) => e.id)).modify({ undone: false });
    await u();
  };
}

/** Tirar uma atividade só deste dia (o modelo não muda). */
export async function removeBlock(date: string, blockId: string): Promise<Undo> {
  const evs = await blockEvents(date, blockId);
  await undoEvents(evs.map((e) => e.id));
  const u = await mutatePlan(date, (p) => {
    p.blocks = p.blocks.filter((b) => b.id !== blockId);
    p.adjusted = true;
  });
  return async () => {
    await db.events.where('id').anyOf(evs.map((e) => e.id)).modify({ undone: false });
    await u();
  };
}

/** Apagar um registro avulso (água, Tomei...). */
export async function undoEvent(id: string): Promise<Undo> {
  const e = await db.events.get(id);
  await undoEvents([id]);
  if (e?.type === 'med' && e.data?.medId) {
    const m = await db.meds.get(String(e.data.medId));
    if (m && typeof m.stock === 'number') await db.meds.update(m.id, { stock: m.stock + (m.perDose ?? 1) });
  }
  return async () => {
    await db.events.update(id, { undone: false });
    if (e?.type === 'med' && e.data?.medId) {
      const m = await db.meds.get(String(e.data.medId));
      if (m && typeof m.stock === 'number') await db.meds.update(m.id, { stock: Math.max(0, m.stock - (m.perDose ?? 1)) });
    }
  };
}

export async function deleteObjective(id: string): Promise<Undo> {
  const before = await db.objectives.get(id);
  const children = await db.objectives.filter((o) => o.parentId === id).toArray();
  await db.objectives.delete(id);
  for (const c of children) await db.objectives.update(c.id, { parentId: before?.parentId });
  return async () => {
    if (before) await db.objectives.put(before);
    for (const c of children) await db.objectives.put(c);
  };
}

export async function deleteMed(id: string): Promise<Undo> {
  const before = await db.meds.get(id);
  await db.meds.delete(id);
  return async () => {
    if (before) await db.meds.put(before);
  };
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const s = await settingsOrThrow();
  await db.settings.put({ ...s, ...patch });
}

// ---------- sono ----------

export async function logSleepStart(now = Date.now()): Promise<Undo> {
  const date = await today(now - 4 * 3600_000 + 4 * 3600_000);
  const before = await db.sleep.get(date);
  await db.sleep.put({ ...(before ?? { date }), bed: now });
  return async () => {
    if (before) await db.sleep.put(before);
    else await db.sleep.delete(date);
  };
}

export async function logWakeUp(now = Date.now()): Promise<void> {
  const date = await today(now);
  await logWake();
  // o sono de ontem termina agora
  const y = addDays(date, -1);
  const prev = await db.sleep.get(y);
  if (prev && prev.bed && !prev.wake) await db.sleep.put({ ...prev, wake: now });
  else if (!prev) await db.sleep.put({ date: y, wake: now });
}

/** "Acordei" na tela Hoje: registra o horário real de acordar e fecha a noite anterior. Desfazível. */
export async function wokeUp(now = Date.now()): Promise<Undo> {
  const date = await today(now);
  const prevWake = await db.events.where('date').equals(date).filter((e) => e.type === 'wake' && !e.undone).first();
  const ev = prevWake ?? (await addEvent('wake', date, undefined, undefined, now));
  const y = addDays(date, -1);
  const prevSleep = await db.sleep.get(y);
  if (prevSleep && prevSleep.bed && !prevSleep.wake) await db.sleep.put({ ...prevSleep, wake: now });
  else if (!prevSleep) await db.sleep.put({ date: y, wake: now });
  return async () => {
    if (!prevWake) await db.events.update(ev.id, { undone: true });
    if (prevSleep) await db.sleep.put(prevSleep);
    else await db.sleep.delete(y);
  };
}

/** Deixar para outro dia as atividades que ficaram para trás (sem culpa: elas não somem do histórico). */
export async function letGo(date: string, blockIds: string[]): Promise<Undo> {
  return mutatePlan(date, (p) => {
    for (const b of p.blocks) if (blockIds.includes(b.id) && b.status === 'planned') {
      b.status = 'skipped';
      b.skipReason = 'outro dia';
    }
    p.adjusted = true;
  });
}

/** Muda o horário de uma atividade (e, se pedido, a duração). */
export async function moveBlockTo(date: string, blockId: string, start: string): Promise<Undo> {
  return updateBlock(date, blockId, { start });
}

/** Acrescenta (uma vez) os modelos novos que ainda não existem, sem mexer nos que você já editou. */
export async function upgradeTemplates(): Promise<void> {
  const s = await getSettings();
  if (!s || !s.onboarded || (s.templatesV ?? 0) >= 4) return;
  const have = new Set((await db.templates.toArray()).map((t) => t.name));
  const add = workTemplates(s.wakeTime, s.sleepTime).filter((t) => !have.has(t.name));
  if (add.length) await db.templates.bulkPut(add);
  await db.settings.put({ ...s, templatesV: 4 });
}

/** Dia do zero: só acordar, banho da manhã e dormir (os horários dela). O resto ela escolhe. */
export function zeroPlan(date: string, s: Settings): DayPlan {
  const w = toMin(s.wakeTime);
  const blocks: PlanBlock[] = [
    { id: newId(), title: 'Banho da manhã', start: fromMin(w), duration: 25, category: 'autocuidado', kind: 'anchor', firstStep: 'Levantar e ir ao banheiro.', essential: true, timed: true, status: 'planned' },
    { id: newId(), title: 'Dormir', start: s.sleepTime, duration: 30, category: 'sono', kind: 'anchor', status: 'planned' },
  ];
  return { date, templateId: 'zero', templateName: 'Montado por mim', blocks: sortBlocks(blocks, s.dayStartHour), reviewed: false, adjusted: false, essentialMode: false, createdAt: Date.now() };
}

/**
 * As aulas, temas e tarefas do plano de estudos de um dia aparecem como atividades,
 * cada uma com o nome e o tempo próprios. Se o plano de estudos mudar, o dia acompanha.
 * Devolve true se mudou algo.
 */
export async function syncStudyBlocks(plan: DayPlan, s: Settings): Promise<boolean> {
  if (plan.preview && plan.date < logicalDate(Date.now(), s.dayStartHour)) return false;
  // Ordem dos cursos: corrige datas trocadas e não deixa entrar aula com anterior pendente fora do dia.
  { const m0 = await db.studyMeta.get('main'); setCourseShort(m0?.courseShort, projectNameOf(m0)); }
  await enforcePlan();
  const all = await db.studyItems.toArray();
  const fixed = enforceCourseOrder(all, logicalDate(Date.now(), s.dayStartHour));
  if (fixed.length) {
    await db.studyItems.bulkPut(fixed);
    const m = new Map(fixed.map((i) => [i.id, i]));
    for (let k = 0; k < all.length; k++) all[k] = m.get(all[k].id) ?? all[k];
  }
  const blocked = blockedByCourseOrder(all, plan.date);
  // v18: só acompanha as aulas que ELA pôs no dia (Montar meu dia); nada entra sozinho.
  const inPlan = new Set(plan.blocks.map((b) => b.studyId).filter(Boolean) as string[]);
  const items = all.filter((i) => inPlan.has(i.id) && i.skippedOn !== plan.date && !blocked.has(i.id));
  const ids = new Set(items.map((i) => i.id));
  let changed = false;
  const before = plan.blocks.length;
  // tarefa que saiu do plano de estudos (ou foi apagada) sai do dia; a que só mudou de data fica, porque ela escolheu
  const known = new Set(all.map((i) => i.id));
  plan.blocks = plan.blocks.filter((b) => !b.studyId || known.has(b.studyId) || b.status !== 'planned');
  void ids;
  if (plan.blocks.length !== before) changed = true;
  const have = new Set(plan.blocks.map((b) => b.studyId).filter(Boolean));
  const ds = s.dayStartHour;
  const studyBlocks = plan.blocks.filter((b) => b.studyId);
  const banho = plan.blocks.find((b) => /banho/i.test(b.title));
  let t = studyBlocks.length
    ? Math.max(...studyBlocks.map((b) => dayMin(b.start, ds) + b.duration))
    : banho ? dayMin(banho.start, ds) + banho.duration + 15 : dayMin(s.wakeTime, ds) + 60;
  const ordered = [...items].sort((a, b) => a.order - b.order);
  for (const it of ordered) {
    const blk = plan.blocks.find((b) => b.studyId === it.id);
    if (blk) {
      if (it.status === 'feito' && blk.status === 'planned') { blk.status = 'done'; changed = true; }
      if (blk.status === 'planned' && blk.title !== taskTitle(it)) { blk.title = taskTitle(it); changed = true; }
      // sem tempo previsto: o bloco perde a estimativa antiga (o tempo que ela puser à mão fica)
      if (blk.status === 'planned' && noTime(it) && blk.duration > 0 && blk.duration === it.minutes) { blk.duration = 0; changed = true; }
      continue;
    }
    if (have.has(it.id)) continue;
    const dur = noTime(it) ? 0 : it.status === 'parcial' && it.minutesLeft ? it.minutesLeft : it.minutes;
    plan.blocks.push({ id: newId(), title: taskTitle(it), start: fromMin(t), duration: dur, category: it.kind === 'projeto' ? 'planejamento' : 'estudo', kind: 'flexible', studyId: it.id, status: it.status === 'feito' ? 'done' : 'planned' });
    t += dur + 5;
    changed = true;
  }
  // Aulas do mesmo curso no mesmo dia: a de número menor vem antes (troca só os horários).
  const byId = new Map(items.map((i) => [i.id, i]));
  const courses = new Map<string, PlanBlock[]>();
  for (const b of plan.blocks) {
    const it = b.studyId ? byId.get(b.studyId) : undefined;
    if (it?.kind === 'aula' && it.course && it.seq && b.status === 'planned') courses.set(it.course, [...(courses.get(it.course) ?? []), b]);
  }
  for (const list of courses.values()) {
    const starts = list.map((b) => b.start).sort((x, y) => dayMin(x, ds) - dayMin(y, ds));
    list.sort((a, b) => byId.get(a.studyId!)!.seq! - byId.get(b.studyId!)!.seq!).forEach((b, k) => {
      if (b.start !== starts[k]) { b.start = starts[k]; changed = true; }
    });
  }
  if (changed) plan.blocks = sortBlocks(plan.blocks, ds);
  return changed;
}

/** Troca o dia inteiro pelas atividades escolhidas (montar o dia). Desfazível. */
export async function setDayBlocks(date: string, blocks: PlanBlock[], wakeTime?: string, sleepTime?: string): Promise<Undo> {
  const before = await db.plans.get(date);
  const s = await settingsOrThrow();
  const plan: DayPlan = before ? { ...before } : zeroPlan(date, s);
  plan.blocks = sortBlocks(blocks.map((b) => ({ ...b })), s.dayStartHour);
  for (const b of plan.blocks) {
    if (wakeTime && /^banho da manhã$/i.test(b.title.trim())) b.start = wakeTime;
    if (sleepTime && b.category === 'sono') b.start = sleepTime;
  }
  plan.blocks = sortBlocks(plan.blocks, s.dayStartHour);
  plan.adjusted = true;
  delete plan.preview;
  await db.plans.put(plan);
  return async () => { if (before) await db.plans.put(before); else await db.plans.delete(date); };
}

/** Depois que o plano de estudos muda: os dias de hoje em diante acompanham. Desfazível. */
export async function resyncStudyDays(): Promise<Undo> {
  const s = await db.settings.get('main');
  if (!s) return async () => {};
  const today = logicalDate(Date.now(), s.dayStartHour);
  const plans = await db.plans.where('date').aboveOrEqual(today).toArray();
  const before: DayPlan[] = [];
  for (const p of plans) {
    const copy = structuredClone(p);
    if (await syncStudyBlocks(p, s)) { before.push(copy); await db.plans.put(p); }
  }
  return async () => { await db.plans.bulkPut(before); };
}

/** v10: depois da meia-noite já é o dia seguinte em todas as telas. Uma vez só. */
export async function migrateMidnight() {
  const s = await db.settings.get('main');
  if (!s || s.midnightDay) return;
  await db.settings.put({ ...s, dayStartHour: 0, midnightDay: true });
}

/** Reorganizar hoje a partir de agora: grava os horários como a lista mostra (um depois do outro, desde agora). */
export async function setStarts(date: string, starts: [string, string][]): Promise<Undo> {
  const s = await settingsOrThrow();
  const m = new Map(starts);
  return mutatePlan(date, (p) => {
    for (const b of p.blocks) { const t = m.get(b.id); if (t) b.start = t; }
    p.blocks = sortBlocks(p.blocks, s.dayStartHour);
    p.adjusted = true;
  });
}

/**
 * Deixar o resto de hoje para outros dias: as aulas e temas que faltam (de hoje e de antes) são redistribuídos
 * por todos os dias até o prazo, na ordem dos cursos, sem dobrar nenhum dia; o resto que não tem hora marcada sai de hoje.
 * Hora marcada, acordar/dormir e a atividade em andamento ficam.
 */
export async function leaveRestForOtherDays(date: string): Promise<{ undo: Undo; moved: number; skipped: number }> {
  const undos: Undo[] = [];
  let moved = 0;
  const meta = await db.studyMeta.get('main');
  if (meta) {
    const { applyPassOn } = await import('./study');
    const r = await applyPassOn(date);
    moved = r.moved;
    undos.push(r.undo);
  }
  const plan = await ensurePlan(date);
  const rest = plan.blocks.filter((b) => (b.status === 'planned' || b.status === 'paused' || b.status === 'partial') && b.kind !== 'fixed' && b.kind !== 'anchor' && b.category !== 'sono');
  for (const b of rest) undos.push(await skipBlock(date, b.id));
  return { moved, skipped: rest.length, undo: async () => { for (const u of undos.reverse()) await u(); } };
}
