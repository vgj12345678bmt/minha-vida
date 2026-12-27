// Ações dos módulos (desafios, autocuidado, estoque, saúde, estudos, finanças).
// Tudo grava localmente e devolve uma função de desfazer.
import { addDays } from '../core/dates';
import { pickChallenges, swapChallenge } from '../core/challenges';
import { newId } from '../core/ids';
import type {
  Appt, CardioLog, CareCycle, CareRoutine, Challenge, Course, Ficha, FinAccount, FinBill, FinBucket, Item, MealFav, MealLog,
  MeasureLog, Product, StockLevel, Wish, WorkLog, WorkoutLog, WorkStatus, WorkType,
} from '../core/types';
import { capture, ensurePlan, finishBlock, getSettings, saveAppt, deleteAppt, today, type Undo } from './actions';
import { db } from './db';

type Tbl = 'routines' | 'cycles' | 'products' | 'fichas' | 'workouts' | 'cardio' | 'measures' | 'mealFavs' | 'meals' | 'courses' | 'accounts' | 'buckets' | 'bills' | 'workTypes' | 'workLogs' | 'wishes' | 'challenges';

/** Salvar genérico com desfazer. */
export async function put<T extends { id?: string }>(table: Tbl, obj: T): Promise<{ saved: T & { id: string }; undo: Undo }> {
  const t = db.table(table);
  const id = obj.id ?? newId();
  const before = obj.id ? await t.get(obj.id) : undefined;
  const saved = { ...obj, id } as T & { id: string };
  await t.put(saved);
  return { saved, undo: async () => (before ? void (await t.put(before)) : void (await t.delete(id))) };
}

export async function remove(table: Tbl, id: string): Promise<Undo> {
  const t = db.table(table);
  const before = await t.get(id);
  await t.delete(id);
  return async () => {
    if (before) await t.put(before);
  };
}

// ---------- desafios ----------

export async function ensureChallenges(date: string): Promise<Challenge[]> {
  const existing = await db.challenges.where('date').equals(date).toArray();
  if (existing.length) return existing;
  // v18: nada entra sozinho; o desafio é escolhido em "Montar meu dia"
  if ((await getSettings())?.dayMode !== 'modelo') return [];
  const s = await getSettings();
  const max = s?.challengesPerDay ?? 3;
  if (max <= 0) return [];
  const plan = await ensurePlan(date);
  const objectives = await db.objectives.toArray();
  const recent = (await db.challenges.where('date').between(addDays(date, -3), date).toArray()).map((c) => c.text);
  const custom = (s?.challengeAreas ?? []).map((t) => ({ text: t, area: 'Meus desafios' }));
  const picked = pickChallenges(date, plan, objectives, recent, max, custom).map((c) => ({ ...c, id: newId() }));
  // outra aba pode ter criado ao mesmo tempo: confere de novo
  if ((await db.challenges.where('date').equals(date).count()) === 0) await db.challenges.bulkPut(picked);
  return db.challenges.where('date').equals(date).toArray();
}

export async function setChallengeState(id: string, state: Challenge['state']): Promise<Undo> {
  const before = await db.challenges.get(id);
  if (!before) return async () => {};
  await db.challenges.update(id, { state });
  let u2: Undo | undefined;
  // desafio vinculado a uma atividade: concluir um conclui o outro, uma vez só
  if (state === 'done' && before.blockId) {
    const plan = await ensurePlan(before.date);
    const b = plan.blocks.find((x) => x.id === before.blockId);
    if (b && b.status !== 'done') u2 = await finishBlock(before.date, b.id);
  }
  return async () => {
    await db.challenges.put(before);
    if (u2) await u2();
  };
}

export async function swapOne(id: string): Promise<Undo> {
  const c = await db.challenges.get(id);
  if (!c) return async () => {};
  const all = await db.challenges.where('date').equals(c.date).toArray();
  const recent = (await db.challenges.where('date').between(addDays(c.date, -3), c.date).toArray()).map((x) => x.text);
  const s = await getSettings();
  const next = swapChallenge(c.date, all, recent, (s?.challengeAreas ?? []).map((t) => ({ text: t, area: 'Meus desafios' })));
  if (!next) return async () => {};
  await db.challenges.put({ ...c, text: next.text, area: next.area, blockId: undefined, objectiveId: undefined, state: 'open' });
  return async () => void (await db.challenges.put(c));
}

/** Quando uma atividade é concluída, o desafio vinculado também é (sem registro duplicado). */
export async function syncChallengesWithPlan(date: string) {
  const plan = await db.plans.get(date);
  if (!plan) return;
  const cs = await db.challenges.where('date').equals(date).toArray();
  for (const c of cs) {
    if (!c.blockId) continue;
    const b = plan.blocks.find((x) => x.id === c.blockId);
    const done = b?.status === 'done' || b?.status === 'partial';
    if (done && c.state !== 'done') await db.challenges.update(c.id, { state: 'done' });
  }
}

// ---------- estoque e reposição ----------

/** "Está acabando": cria a necessidade de compra uma única vez. */
export async function setLevel(productId: string, level: StockLevel): Promise<Undo> {
  const before = await db.products.get(productId);
  if (!before) return async () => {};
  const needs = level === 'acabando' || level === 'acabou';
  const restock = needs && before.restock === 'ok' ? 'precisa' : !needs && before.restock === 'precisa' ? 'ok' : before.restock;
  await db.products.put({ ...before, level, restock, updatedAt: Date.now() });
  const createdItem = restock === 'precisa' && before.restock !== 'precisa' ? await ensureShoppingItem(before.name) : undefined;
  return async () => {
    await db.products.put(before);
    if (createdItem) await db.items.delete(createdItem.id);
  };
}

export async function setQty(productId: string, qty: number): Promise<Undo> {
  const before = await db.products.get(productId);
  if (!before) return async () => {};
  const low = isLow({ ...before, qty });
  const restock = low && before.restock === 'ok' ? 'precisa' : before.restock;
  await db.products.put({ ...before, qty, restock, updatedAt: Date.now() });
  const createdItem = restock === 'precisa' && before.restock !== 'precisa' ? await ensureShoppingItem(before.name) : undefined;
  return async () => {
    await db.products.put(before);
    if (createdItem) await db.items.delete(createdItem.id);
  };
}

export function isLow(p: Product): boolean {
  if (p.mode === 'level') return p.level === 'acabando' || p.level === 'acabou';
  if (p.qty === undefined) return false;
  if (p.perDay) return p.qty / p.perDay <= (p.leadDays ?? 7);
  return p.qty <= 1;
}

export function daysLeft(p: Product): number | undefined {
  if (p.mode !== 'count' || p.qty === undefined || !p.perDay) return undefined;
  return Math.floor(p.qty / p.perDay);
}

async function ensureShoppingItem(name: string): Promise<Item | undefined> {
  const title = `Comprar ${name}`;
  const exists = await db.items.filter((i) => i.title === title && i.state !== 'done' && i.state !== 'cancelled').first();
  if (exists) return undefined;
  return capture(title, 'compra', 'Reposição', 'open');
}

/** Avança a reposição: precisa → comprado → aguardando entrega → recebido (volta a ok e atualiza estoque). */
export async function advanceRestock(productId: string, to: Product['restock'], receivedQty?: number): Promise<Undo> {
  const before = await db.products.get(productId);
  if (!before) return async () => {};
  const patch: Partial<Product> = { restock: to, updatedAt: Date.now() };
  if (to === 'ok') {
    if (before.mode === 'level') patch.level = 'cheio';
    else patch.qty = (before.qty ?? 0) + (receivedQty ?? 0);
  }
  await db.products.put({ ...before, ...patch });
  const title = `Comprar ${before.name}`;
  const item = await db.items.filter((i) => i.title === title && i.state !== 'cancelled').first();
  const itemBefore = item ? { ...item } : undefined;
  if (item && (to === 'comprado' || to === 'aguardando' || to === 'ok')) await db.items.update(item.id, { state: 'done', updatedAt: Date.now() });
  return async () => {
    await db.products.put(before);
    if (itemBefore) await db.items.put(itemBefore);
  };
}

// ---------- cuidados periódicos (sobrancelha, dermato, unhas...) ----------

export function cycleDue(c: CareCycle, date: string): { dueDate?: string; due: boolean } {
  if (!c.lastDone) return { due: true };
  const dueDate = addDays(c.lastDone, c.everyDays);
  return { dueDate, due: dueDate <= addDays(date, 7) };
}

export async function cycleStage(id: string, stage: CareCycle['stage'], appt?: { date: string; start: string }): Promise<Undo> {
  const before = await db.cycles.get(id);
  if (!before) return async () => {};
  let apptId = before.apptId;
  let created: Appt | undefined;
  if (stage === 'confirmado' && appt) {
    created = await saveAppt({ title: before.name, date: appt.date, start: appt.start, duration: before.durationMin ?? 60, category: 'autocuidado', prepMin: before.prepMin ?? 30, source: { type: 'care', id } });
    apptId = created.id;
  }
  await db.cycles.put({ ...before, stage, apptId });
  return async () => {
    await db.cycles.put(before);
    if (created) await deleteAppt(created.id);
  };
}

export async function cycleDone(id: string, date: string): Promise<Undo> {
  const before = await db.cycles.get(id);
  if (!before) return async () => {};
  await db.cycles.put({ ...before, stage: 'ok', lastDone: date, apptId: undefined, history: [...before.history, date] });
  return async () => void (await db.cycles.put(before));
}

// ---------- saúde ----------

export async function lastWorkout(fichaId: string): Promise<WorkoutLog | undefined> {
  const all = await db.workouts.where('fichaId').equals(fichaId).toArray();
  return all.sort((a, b) => b.createdAt - a.createdAt)[0];
}

export async function saveWorkout(w: Omit<WorkoutLog, 'id' | 'createdAt'>, blockDate?: string, blockId?: string): Promise<Undo> {
  const log: WorkoutLog = { ...w, id: newId(), createdAt: Date.now() };
  await db.workouts.put(log);
  let u2: Undo | undefined;
  if (blockDate && blockId) {
    const plan = await ensurePlan(blockDate);
    const b = plan.blocks.find((x) => x.id === blockId);
    if (b && b.status !== 'done') u2 = await finishBlock(blockDate, blockId);
    await syncChallengesWithPlan(blockDate);
  }
  // cargas usadas viram as novas cargas habituais da ficha
  const ficha = await db.fichas.get(w.fichaId);
  const fichaBefore = ficha ? structuredClone(ficha) : undefined;
  if (ficha) {
    for (const ex of ficha.exercises) {
      const e = w.entries.find((x) => x.exId === ex.id && !x.usedAlt);
      const loads = e?.sets.map((s) => s.load).filter((l): l is number => typeof l === 'number');
      if (loads?.length) ex.load = loads[loads.length - 1];
    }
    await db.fichas.put(ficha);
  }
  return async () => {
    await db.workouts.delete(log.id);
    if (fichaBefore) await db.fichas.put(fichaBefore);
    if (u2) await u2();
  };
}

export async function logCardio(c: Omit<CardioLog, 'id' | 'createdAt'>) {
  return put('cardio', { ...c, createdAt: Date.now() } as CardioLog);
}
export async function logMeasure(m: Omit<MeasureLog, 'id' | 'createdAt'>) {
  return put('measures', { ...m, createdAt: Date.now() } as MeasureLog);
}
export async function logMeal(meal: string, text: string): Promise<Undo> {
  const date = await today();
  const m: MealLog = { id: newId(), date, ts: Date.now(), meal, text };
  await db.meals.put(m);
  return async () => void (await db.meals.delete(m.id));
}
export async function saveMealFav(f: Omit<MealFav, 'id'> & { id?: string }) {
  return put('mealFavs', f);
}

// ---------- estudos ----------

export async function courseProgress(id: string, delta: number, where?: string): Promise<Undo> {
  const before = await db.courses.get(id);
  if (!before) return async () => {};
  await db.courses.put({ ...before, done: Math.max(0, before.done + delta), where: where ?? before.where });
  // objetivo vinculado anda junto (um registro só)
  let objBefore: import('../core/types').Objective | undefined;
  if (before.objectiveId && delta) {
    objBefore = await db.objectives.get(before.objectiveId);
    if (objBefore) await db.objectives.put({ ...objBefore, done: Math.max(0, (objBefore.done ?? 0) + delta), progressLog: [...(objBefore.progressLog ?? []), { ts: Date.now(), delta }] });
  }
  return async () => {
    await db.courses.put(before);
    if (objBefore) await db.objectives.put(objBefore);
  };
}

// ---------- finanças ----------

export async function updateBalance(id: string, balance: number): Promise<Undo> {
  const before = await db.accounts.get(id);
  if (!before) return async () => {};
  await db.accounts.put({ ...before, balance, updatedAt: Date.now(), history: [...before.history, { ts: Date.now(), value: balance }] });
  return async () => void (await db.accounts.put(before));
}

export async function moveToBucket(id: string, delta: number): Promise<Undo> {
  const before = await db.buckets.get(id);
  if (!before) return async () => {};
  await db.buckets.put({ ...before, reserved: Math.max(0, before.reserved + delta), history: [...before.history, { ts: Date.now(), delta }] });
  return async () => void (await db.buckets.put(before));
}

export async function toggleBillPaid(id: string, month: string): Promise<Undo> {
  const before = await db.bills.get(id);
  if (!before) return async () => {};
  const paid = before.paidMonths.includes(month) ? before.paidMonths.filter((m) => m !== month) : [...before.paidMonths, month];
  await db.bills.put({ ...before, paidMonths: paid });
  return async () => void (await db.bills.put(before));
}

/** Registrar trabalho a partir do tipo cadastrado: nome e valor vêm do cadastro (cópia, não referência). */
export async function logWork(type: WorkType, input: { date: string; qty: number; status: WorkStatus; start?: string; payDate?: string }): Promise<Undo> {
  const log: WorkLog = { id: newId(), typeId: type.id, name: type.name, unitNet: type.net, qty: input.qty, date: input.date, start: input.start, hours: type.hours, status: input.status, payDate: input.payDate };
  if (input.status === 'recebido') log.receivedAt = input.date;
  let appt: Appt | undefined;
  // plantão confirmado com horário entra na agenda uma única vez
  if ((input.status === 'confirmado' || input.status === 'previsto') && input.start && type.kind === 'plantao') {
    appt = await saveAppt({ title: type.name, date: input.date, start: input.start, duration: Math.round((type.hours ?? 12) * 60), category: 'trabalho', prepMin: 45, source: { type: 'work', id: log.id } });
    log.apptId = appt.id;
  }
  await db.workLogs.put(log);
  return async () => {
    await db.workLogs.delete(log.id);
    if (appt) await deleteAppt(appt.id);
  };
}

export async function setWorkStatus(id: string, status: WorkStatus, date?: string): Promise<Undo> {
  const before = await db.workLogs.get(id);
  if (!before) return async () => {};
  await db.workLogs.put({ ...before, status, receivedAt: status === 'recebido' ? date ?? (await today()) : undefined });
  return async () => void (await db.workLogs.put(before));
}

export async function deleteWork(id: string): Promise<Undo> {
  const before = await db.workLogs.get(id);
  if (!before) return async () => {};
  await db.workLogs.delete(id);
  let ub: Undo | undefined;
  if (before.apptId) ub = await deleteAppt(before.apptId);
  return async () => {
    await db.workLogs.put(before);
    if (ub) await ub();
  };
}

export async function setStartFree(month: string, startFree: number) {
  const m = (await db.finMonths.get(month)) ?? { month };
  await db.finMonths.put({ ...m, startFree });
}

export type { FinAccount, FinBill, FinBucket, Wish, CareRoutine, Ficha, Course, Product, CareCycle };

/** Sugestões de desafio para escolher (não grava nada). */
export async function suggestChallenges(date: string, max = 6): Promise<{ text: string; area?: string; objectiveId?: string }[]> {
  const s = await getSettings();
  const plan = await ensurePlan(date, false);
  const objectives = await db.objectives.toArray();
  const recent = (await db.challenges.where('date').between(addDays(date, -3), date).toArray()).map((c) => c.text);
  const custom = (s?.challengeAreas ?? []).map((t) => ({ text: t, area: 'Meus desafios' }));
  return pickChallenges(date, plan, objectives, recent, max, custom);
}

/** Ela escolheu estes desafios para o dia (troca os que estavam em aberto). Desfazível. */
export async function setDayChallenges(date: string, list: { text: string; area?: string; objectiveId?: string }[]): Promise<Undo> {
  const before = await db.challenges.where('date').equals(date).toArray();
  const keep = before.filter((c) => c.state !== 'open');
  const keepText = new Set(keep.map((c) => c.text));
  await db.challenges.bulkDelete(before.filter((c) => c.state === 'open').map((c) => c.id));
  await db.challenges.bulkPut(list.filter((c) => !keepText.has(c.text)).map((c) => ({ ...c, id: newId(), date, state: 'open' as const })));
  return async () => {
    await db.challenges.where('date').equals(date).delete();
    await db.challenges.bulkPut(before);
  };
}
