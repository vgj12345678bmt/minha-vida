import { setPrivateExtras } from './phrases';
// Ações do plano de estudos. Toda escrita devolve um "Desfazer".
import { cascadeDay, closeDay, restartPlan, enforceSequence, toggleSubtask, mergeStudy, outsidePlan, STUDY_DEFAULT_OVERLOAD, validateStudyFile, type CloseResult, type StudyItem, type StudyMeta } from '../core/study';
import { resyncStudyDays, type Undo } from './actions';
import { db } from './db';

async function snapshot(ids: string[]): Promise<Undo> {
  const before = (await db.studyItems.bulkGet(ids)).filter(Boolean) as StudyItem[];
  return async () => {
    await db.studyItems.bulkPut(before);
  };
}

export async function importStudyFile(raw: unknown, opts: { newDates?: boolean } = {}): Promise<{ count: number; study: number; kept: number; stored: number; newDates: boolean; undo: Undo }> {
  const f = validateStudyFile(raw);
  const existing = await db.studyItems.toArray();
  const prevMeta = await db.studyMeta.get('main');
  // Cronograma novo (gerado depois do que está no app): o que não foi feito passa para as datas novas.
  const gen = (raw as { generatedAt?: unknown }).generatedAt;
  const newDates = opts.newDates ?? (typeof gen === 'string' && !!prevMeta && gen > (prevMeta.generatedAt ?? '2026-12-25'));
  const merged = mergeStudy(f, existing, { newDates });
  const meta: StudyMeta = {
    id: 'main',
    deadline: f.deadline,
    protected: f.protected,
    goals: f.goals,
    courses: f.courses,
    groups: f.groups,
    days: f.days,
    importedAt: Date.now(),
    overloadMin: prevMeta?.overloadMin ?? STUDY_DEFAULT_OVERLOAD,
    courseShort: f.courseShort && typeof f.courseShort === 'object' ? f.courseShort : prevMeta?.courseShort,
    generatedAt: typeof gen === 'string' ? gen : prevMeta?.generatedAt,
    itemIds: f.items.map((i) => i.id),
  };
  const ids = new Set(merged.map((i) => i.id));
  const removed = existing.filter((i) => !ids.has(i.id));
  await db.transaction('rw', db.studyItems, db.studyMeta, async () => {
    await db.studyItems.bulkPut(merged);
    if (removed.length) await db.studyItems.bulkDelete(removed.map((i) => i.id));
    await db.studyMeta.put(meta);
  });
  const r = raw as { hospital?: unknown; frases?: unknown };
  const prevSettings = await db.settings.get('main');
  const frases = Array.isArray(r.frases)
    ? (r.frases as Record<string, unknown>[]).filter((x) => x && typeof x.texto === 'string' && typeof x.momento === 'string').map((x, i) => ({ id: String(x.id ?? 'p' + i), momento: String(x.momento), texto: String(x.texto), credito: typeof x.credito === 'string' && x.credito ? x.credito : undefined }))
    : undefined;
  await setPrivateExtras(frases, typeof r.hospital === 'string' && r.hospital.trim() ? r.hospital.trim().slice(0, 40) : undefined);
  const kept = existing.filter((i) => ids.has(i.id) && (i.status !== 'pendente' || i.date !== i.originalDate)).length;
  return {
    count: merged.filter((i) => !i.outOfPlan).length,
    study: merged.filter((i) => !i.outOfPlan && (i.kind === 'aula' || i.kind === 'avulso')).length,
    kept,
    // feitas (ou começadas) que saíram do arquivo: guardadas fora do plano
    stored: merged.filter((i) => i.outOfPlan && !existing.find((e) => e.id === i.id)?.outOfPlan).length,
    newDates,
    undo: async () => {
      const now = await db.settings.get('main');
      if (now && prevSettings) await db.settings.put({ ...now, hospital: prevSettings.hospital, phrases: prevSettings.phrases });
      await db.transaction('rw', db.studyItems, db.studyMeta, async () => {
        await db.studyItems.clear();
        await db.studyItems.bulkPut(existing);
        if (prevMeta) await db.studyMeta.put(prevMeta);
        else await db.studyMeta.delete('main');
      });
    },
  };
}

/** Garante que só o plano importado por último aparece, mesmo se outro aparelho ainda tinha o antigo. */
export async function enforcePlan(): Promise<boolean> {
  const meta = await db.studyMeta.get('main');
  if (!meta?.itemIds?.length) return false;
  const { store, drop } = outsidePlan(meta, await db.studyItems.toArray());
  if (!store.length && !drop.length) return false;
  await db.transaction('rw', db.studyItems, async () => {
    if (store.length) await db.studyItems.bulkPut(store);
    if (drop.length) await db.studyItems.bulkDelete(drop);
  });
  return true;
}

async function patch(id: string, p: Partial<StudyItem>): Promise<Undo> {
  const undo = await snapshot([id]);
  const it = await db.studyItems.get(id);
  if (!it) throw new Error('Tarefa não encontrada.');
  await db.studyItems.put({ ...it, ...p });
  return undo;
}

/** A atividade do dia que representa esta tarefa acompanha (feito / pendente). */
async function linkBlock(id: string, status: 'done' | 'planned'): Promise<Undo> {
  const it = await db.studyItems.get(id);
  if (!it) return async () => {};
  const plan = await db.plans.get(it.date);
  const b = plan?.blocks.find((x) => x.studyId === id);
  if (!plan || !b || b.status === status) return async () => {};
  const before = structuredClone(plan);
  b.status = status;
  await db.plans.put(plan);
  return async () => { await db.plans.put(before); };
}

export const markDone = async (id: string): Promise<Undo> => {
  const u = await patch(id, { status: 'feito', doneAt: Date.now(), skippedOn: undefined });
  const u2 = await linkBlock(id, 'done');
  return async () => { await u2(); await u(); };
};

export const markPending = async (id: string): Promise<Undo> => {
  const u = await patch(id, { status: 'pendente', doneAt: undefined, minutesLeft: undefined, stoppedAt: undefined });
  const u2 = await linkBlock(id, 'planned');
  return async () => { await u2(); await u(); };
};

export const stoppedHere = (id: string, where: string, minutesLeft: number) =>
  patch(id, { status: 'parcial', stoppedAt: where.trim() || undefined, minutesLeft: Math.max(1, Math.round(minutesLeft)), skippedOn: undefined });

/** "Não fiz": continua pendente; só sai do destaque de hoje. */
export const notToday = (id: string, today: string) => patch(id, { skippedOn: today });

export async function toggleSub(id: string, sub: string): Promise<Undo> {
  const it = await db.studyItems.get(id);
  if (!it) throw new Error('Tarefa não encontrada.');
  return patch(id, toggleSubtask(it, sub));
}

/** Horário no dia (ex.: um documento de manhã, outro à tarde). Vazio tira o horário. */
export const setTime = (id: string, time: string) => patch(id, { time: time || undefined });

export const setStage = (id: string, stage: string | undefined) => patch(id, { stage, stageAt: stage ? Date.now() : undefined });

/** Muda a data à mão (registrando a data anterior). Mantém a ordem das aulas. */
export async function moveTo(id: string, date: string): Promise<Undo> {
  const all = await db.studyItems.toArray();
  const meta = await db.studyMeta.get('main');
  const undo = await snapshot(all.map((i) => i.id));
  const it = all.find((i) => i.id === id);
  if (!it || it.date === date) return undo;
  if (it.due && date > it.due) throw new Error(`Esta entrega vence em ${it.due.split('-').reverse().slice(0, 2).join('/')}.`);
  it.moves = [...(it.moves ?? []), { from: it.date, to: date, at: Date.now() }];
  it.date = date;
  it.undated = undefined;
  if (meta) enforceSequence(all, meta, Date.now());
  await db.studyItems.bulkPut(all);
  const u2 = await resyncStudyDays();
  return async () => { await undo(); await u2(); };
}

/** O que pode ser redistribuído: tarefas com vencimento fixo e as guardadas fora do plano nunca mudam de data sozinhas. */
const plannable = async () => (await db.studyItems.toArray()).filter((i) => !i.due && !i.outOfPlan && !i.undated && !i.noReflow);

/** Fecha o dia: redistribui o que ficou sem confirmação. */
export async function closeStudyDay(date: string): Promise<{ result: CloseResult; undo: Undo }> {
  const all = await plannable();
  const meta = await db.studyMeta.get('main');
  if (!meta) throw new Error('Importe o plano de estudos primeiro.');
  const result = closeDay(all, meta, date);
  const changed = result.items.filter((i, k) => i.date !== all[k].date || i.skippedOn !== all[k].skippedOn);
  await db.studyItems.bulkPut(changed);
  const u2 = await resyncStudyDays();
  return {
    result,
    undo: async () => {
      await db.studyItems.bulkPut(all.filter((i) => changed.some((c) => c.id === i.id)));
      await u2();
    },
  };
}

export async function setOverload(min: number): Promise<Undo> {
  const meta = await db.studyMeta.get('main');
  if (!meta) return async () => {};
  await db.studyMeta.put({ ...meta, overloadMin: min });
  return async () => {
    await db.studyMeta.put(meta);
  };
}

/** Apaga só o plano de estudos (o resto do app continua). */
export async function removeStudyPlan(): Promise<Undo> {
  const items = await db.studyItems.toArray();
  const meta = await db.studyMeta.get('main');
  await db.transaction('rw', db.studyItems, db.studyMeta, async () => {
    await db.studyItems.clear();
    await db.studyMeta.clear();
  });
  return async () => {
    await db.studyItems.bulkPut(items);
    if (meta) await db.studyMeta.put(meta);
  };
}

/** Recomeça o plano numa data (redistribui o que não foi feito até o prazo). */
export async function restartStudyPlan(from: string): Promise<Undo> {
  const all = await db.studyItems.toArray();
  const meta = await db.studyMeta.get('main');
  if (!meta) throw new Error('Importe o plano de estudos primeiro.');
  const mine = await plannable();
  const next = restartPlan(mine, meta, from);
  await db.studyItems.bulkPut(next);
  const u2 = await resyncStudyDays();
  return async () => { await db.studyItems.bulkPut(all); await u2(); };
}

/** Prévia de "Passar para outros dias": como cada dia fica, sem gravar. */
export async function previewPassOn(date: string) {
  const all = await db.studyItems.toArray();
  const meta = await db.studyMeta.get('main');
  if (!meta) return null;
  void all;
  return cascadeDay(await plannable(), meta, date);
}

/** Grava o "Passar para outros dias" que ela aprovou. Desfazível. */
export async function applyPassOn(date: string): Promise<{ moved: number; undo: Undo }> {
  const all = await plannable();
  const meta = await db.studyMeta.get('main');
  if (!meta) return { moved: 0, undo: async () => {} };
  const r = cascadeDay(all, meta, date);
  const ids = new Set(r.moved.map((m) => m.id));
  const changed = r.items.filter((i) => ids.has(i.id) || i.skippedOn !== all.find((a) => a.id === i.id)?.skippedOn);
  await db.studyItems.bulkPut(changed);
  const u2 = await resyncStudyDays();
  return {
    moved: r.moved.length,
    undo: async () => {
      const back = new Set(changed.map((c) => c.id));
      await db.studyItems.bulkPut(all.filter((i) => back.has(i.id)));
      await u2();
    },
  };
}
