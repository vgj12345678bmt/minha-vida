// Finanças conscientes: cálculo puro, sem mexer em dinheiro de verdade.
// Regra central: cada real é contado uma única vez (conta → reservado / comprometido / livre).
import type { FinAccount, FinBill, FinBucket, WorkLog, WorkType } from './types';

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: v % 1 ? 2 : 0 });

export interface Snapshot {
  total: number; // soma das contas
  reserved: number; // separado em reservas e metas
  committed: number; // contas do mês ainda não pagas
  free: number; // o que sobra de verdade
  toReceive: number; // trabalho feito, ainda não pago (NÃO é dinheiro livre)
  forecast: number; // previsto/confirmado, ainda não realizado
  oldestUpdate?: number;
}

export const monthOf = (date: string) => date.slice(0, 7);

const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

/** Quanto a conta pesa neste mês (0 = não cobra neste mês) e o rótulo curto. */
export function billDue(b: FinBill, month: string): { amount: number; note?: string } {
  if (b.freq === 'anual') {
    const total = b.yearTotal ?? b.amount * 12;
    if (b.chargeMonth) return Number(month.slice(5, 7)) === b.chargeMonth ? { amount: total, note: 'anual' } : { amount: 0, note: 'anual' };
    return { amount: Math.round((total / 12) * 100) / 100, note: 'anual, dividida por 12' };
  }
  if (b.freq === 'parcelada' && b.installments && b.firstMonth) {
    const k = monthsBetween(b.firstMonth, month) + 1;
    if (k < 1 || k > b.installments) return { amount: 0, note: k > b.installments ? 'parcelas terminadas' : `começa em ${b.firstMonth.slice(5)}/${b.firstMonth.slice(0, 4)}` };
    return { amount: b.amount, note: `parcela ${k} de ${b.installments}` };
  }
  return { amount: b.amount };
}
export const logValue = (l: WorkLog) => l.unitNet * l.qty;

export function snapshot(accounts: FinAccount[], buckets: FinBucket[], bills: FinBill[], logs: WorkLog[], month: string): Snapshot {
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const reserved = buckets.reduce((s, b) => s + b.reserved, 0);
  const committed = bills.filter((b) => b.active && !b.paidMonths.includes(month)).reduce((s, b) => s + billDue(b, month).amount, 0);
  const toReceive = logs.filter((l) => l.status === 'realizado').reduce((s, l) => s + logValue(l), 0);
  const forecast = logs.filter((l) => (l.status === 'previsto' || l.status === 'confirmado') && monthOf(l.date) === month).reduce((s, l) => s + logValue(l), 0);
  const oldestUpdate = accounts.length ? Math.min(...accounts.map((a) => a.updatedAt)) : undefined;
  return { total, reserved, committed, free: total - reserved - committed, toReceive, forecast, oldestUpdate };
}

export type Scenario = 'essencial' | 'confortavel' | 'objetivos';
export const SCENARIO_LABEL: Record<Scenario, string> = { essencial: 'Essencial', confortavel: 'Confortável', objetivos: 'Com metas' };

export interface IncomeGoal {
  scenario: Scenario;
  needs: number; // o que o mês pede neste cenário
  startFree: number; // livre que já havia no início do mês
  goal: number; // meta de renda líquida do mês
  received: number; // recebido no mês (trabalho)
  missing: number; // ainda falta receber para a meta
  pending: number; // feito e a receber + confirmado neste mês (projeção separada)
}

/** meta = max(0, necessidades do cenário − livre no início do mês); falta = max(0, meta − recebido no mês). */
export function incomeGoal(scenario: Scenario, bills: FinBill[], buckets: FinBucket[], logs: WorkLog[], month: string, startFree: number): IncomeGoal {
  const essential = bills.filter((b) => b.active && b.group === 'essencial').reduce((s, b) => s + billDue(b, month).amount, 0);
  const comfort = bills.filter((b) => b.active && b.group === 'conforto').reduce((s, b) => s + billDue(b, month).amount, 0);
  const contributions = buckets.reduce((s, b) => s + (b.monthly ?? 0), 0);
  const needs = essential + (scenario !== 'essencial' ? comfort : 0) + (scenario === 'objetivos' ? contributions : 0);
  const goal = Math.max(0, needs - Math.max(0, startFree));
  const received = logs.filter((l) => l.status === 'recebido' && monthOf(l.receivedAt ?? l.date) === month).reduce((s, l) => s + logValue(l), 0);
  const pending = logs
    .filter((l) => l.status === 'realizado' || (l.status === 'confirmado' && monthOf(l.date) === month))
    .reduce((s, l) => s + logValue(l), 0);
  return { scenario, needs, startFree, goal, received, missing: Math.max(0, goal - received), pending };
}

/** Quantas unidades de cada tipo cobririam um valor (estimativa, não obrigação). */
export function equivalents(value: number, types: WorkType[]) {
  return types
    .filter((t) => !t.archived && t.net > 0)
    .map((t) => ({ type: t, count: Math.ceil(value / t.net), hours: t.hours ? Math.ceil(value / t.net) * t.hours : undefined }));
}

export interface PurchaseImpact {
  freeAfter: number;
  fromFree: number;
  shortfall: number; // o que faltaria se viesse só do dinheiro livre
  goalsAtRisk: FinBucket[]; // metas que seriam usadas se faltar livre
}

export function purchaseImpact(value: number, snap: Snapshot, buckets: FinBucket[]): PurchaseImpact {
  const fromFree = Math.min(Math.max(0, snap.free), value);
  const shortfall = Math.max(0, value - Math.max(0, snap.free));
  const goalsAtRisk = shortfall > 0 ? [...buckets].filter((b) => b.kind === 'meta' && b.reserved > 0).sort((a, b) => (b.priority ?? 2) - (a.priority ?? 2)) : [];
  return { freeAfter: snap.free - value, fromFree, shortfall, goalsAtRisk };
}

export function bucketProgress(b: FinBucket, today: string) {
  if (!b.target) return { pct: undefined as number | undefined, remaining: undefined as number | undefined, perMonth: undefined as number | undefined };
  const remaining = Math.max(0, b.target - b.reserved);
  let perMonth: number | undefined;
  if (b.deadline && remaining > 0) {
    const months = Math.max(1, (new Date(b.deadline).getTime() - new Date(today).getTime()) / (30.44 * 86400_000));
    perMonth = Math.ceil(remaining / months);
  }
  return { pct: Math.min(1, b.reserved / b.target), remaining, perMonth };
}
