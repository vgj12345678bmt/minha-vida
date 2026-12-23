// Quem está me devendo: registrar, marcar como pago e desfazer.
import { newId } from '../core/ids';
import type { Debt } from '../core/types';
import type { Undo } from './actions';
import { db } from './db';

export async function addDebt(d: { person: string; text: string; amount?: number; date: string }): Promise<Undo> {
  const id = newId();
  await db.debts.put({ id, person: d.person.trim(), text: d.text.trim(), amount: d.amount, date: d.date, paid: 0, createdAt: Date.now() });
  return () => db.debts.delete(id);
}

export async function setPaid(id: string, paid: boolean): Promise<Undo> {
  const before = await db.debts.get(id);
  if (!before) return async () => {};
  await db.debts.put({ ...before, paid: paid ? 1 : 0, paidAt: paid ? Date.now() : undefined });
  return async () => { await db.debts.put(before); };
}

export async function deleteDebt(id: string): Promise<Undo> {
  const before = await db.debts.get(id);
  await db.debts.delete(id);
  return async () => { if (before) await db.debts.put(before as Debt); };
}
