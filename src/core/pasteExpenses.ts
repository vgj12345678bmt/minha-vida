// Lista de gastos colada (texto pronto gerado a partir de um print da fatura).
// Formato, uma linha por gasto:  DD/MM/AAAA; descrição; valor
// A primeira linha pode ser "FAROL-GASTOS". Linhas que não entendemos voltam como erro, nada é inventado.
import type { Expense } from './types';

export interface PastedExpense { date: string; what: string; amount: number; dup: boolean; line: number }

export function parseMoneyBR(v: string): number | undefined {
  const t = v.replace(/R\$\s*/i, '').replace(/\s/g, '');
  if (!/^-?\d{1,3}(\.\d{3})*(,\d{1,2})?$|^-?\d+([.,]\d{1,2})?$/.test(t)) return undefined;
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t);
  return Number.isFinite(n) ? Math.abs(n) : undefined;
}

export function parsePastedExpenses(text: string, existing: Expense[], year: number): { items: PastedExpense[]; errors: number[] } {
  const key = (date: string, amount: number, what: string) => `${date}|${Math.round(amount * 100)}|${what.trim().toLowerCase()}`;
  const have = new Map<string, number>();
  for (const e of existing) have.set(key(e.date, e.amount, e.what), (have.get(key(e.date, e.amount, e.what)) ?? 0) + 1);
  const items: PastedExpense[] = [];
  const errors: number[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || /^farol-gastos$/i.test(line)) return;
    const parts = line.split(/\s*[;|\t]\s*/);
    if (parts.length < 3) { errors.push(i + 1); return; }
    const m = parts[0].match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    const amount = parseMoneyBR(parts[parts.length - 1]);
    const what = parts.slice(1, -1).join(' ').trim();
    if (!m || amount === undefined || !amount || !what) { errors.push(i + 1); return; }
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : year;
    const mo = Number(m[2]), d = Number(m[1]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) { errors.push(i + 1); return; }
    const date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const k = key(date, amount, what);
    const left = have.get(k) ?? 0;
    // cada gasto já registrado "cobre" uma linha igual; duas linhas iguais novas continuam valendo
    if (left > 0) have.set(k, left - 1);
    items.push({ date, what, amount, dup: left > 0, line: i + 1 });
  });
  return { items, errors };
}
