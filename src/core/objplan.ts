// Objetivos viram agenda: cada ação (todo dia / toda semana / todo mês) gera uma
// atividade nos dias certos, sem duplicar. Lógica pura, testável e portátil.
import { addDays, parseYmd } from './dates';
import type { DayPlan, Objective, ObjectiveAction } from './types';

export function actionOccursOn(a: ObjectiveAction, date: string): boolean {
  const d = parseYmd(date);
  if (a.freq === 'dia') return !a.weekdays?.length || a.weekdays.includes(d.getDay());
  if (a.freq === 'semana') return (a.weekdays?.length ? a.weekdays : [6]).includes(d.getDay());
  return d.getDate() === Math.min(28, Math.max(1, a.monthDay ?? 1));
}

/** O objetivo vale nesta data? (ativo, já criado e dentro do prazo, se houver). */
export function objectiveLiveOn(o: Objective, date: string): boolean {
  if (o.state !== 'active') return false;
  if (o.deadline && date > o.deadline) return false;
  return true;
}

/** Período corrente de uma ação (para "2 de 7 esta semana"). */
export function periodOf(a: ObjectiveAction, date: string): { from: string; to: string } {
  const d = parseYmd(date);
  if (a.freq === 'mes') {
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const f = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    return { from: f(first), to: f(last) };
  }
  const monday = addDays(date, -((d.getDay() + 6) % 7));
  return { from: monday, to: addDays(monday, 6) };
}

/** Quantas vezes a ação cabe no período e quantas foram feitas (conta só atividades concluídas). */
export function actionProgress(a: ObjectiveAction, plans: DayPlan[], date: string) {
  const { from, to } = periodOf(a, date);
  let expected = 0;
  for (let x = from; x <= to; x = addDays(x, 1)) if (actionOccursOn(a, x)) expected++;
  const done = plans
    .filter((p) => p.date >= from && p.date <= to)
    .reduce((n, p) => n + p.blocks.filter((b) => b.actionId === a.id && (b.status === 'done' || b.status === 'partial')).length, 0);
  return { expected, done, label: a.freq === 'mes' ? 'este mês' : 'esta semana' };
}
