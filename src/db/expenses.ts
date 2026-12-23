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
