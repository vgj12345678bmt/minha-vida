// Gastos do dia a dia: registrar e desfazer.
import { newId } from '../core/ids';
import type { Undo } from './actions';
import { db } from './db';

export async function addExpense(e: { amount: number; what: string; date: string }): Promise<Undo> {
  const id = newId();
  await db.expenses.put({ id, amount: e.amount, what: e.what.trim(), date: e.date, createdAt: Date.now() });
  return () => db.expenses.delete(id);
}

export async function deleteExpense(id: string): Promise<Undo> {
  const before = await db.expenses.get(id);
  await db.expenses.delete(id);
  return async () => { if (before) await db.expenses.put(before); };
}

/** Vários gastos de uma vez (lista colada). Desfazer apaga todos juntos. */
export async function addExpenses(list: { amount: number; what: string; date: string }[]): Promise<Undo> {
  const now = Date.now();
  const rows = list.map((e, i) => ({ id: newId(), amount: e.amount, what: e.what.trim(), date: e.date, createdAt: now + i }));
  await db.expenses.bulkPut(rows);
  return async () => { await db.expenses.bulkDelete(rows.map((r) => r.id)); };
}
