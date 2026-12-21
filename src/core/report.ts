// Tempo real: previsto × realizado, calculado dos eventos. Sem nota do dia, sem julgamento.
import { addDays, tsOf } from './dates';
import { computeTimer } from './timer';
import { CATEGORY_LABEL, type AppEvent, type Category, type DayPlan } from './types';

export interface CategoryTime { category: Category; label: string; plannedMin: number; realMin: number }
export interface DayReport {
  date: string;
  byCategory: CategoryTime[];
  realTotalMin: number;
  pauseMin: number;
  startDelays: { title: string; delayMin: number }[]; // atraso para começar
  doneCount: number;
  plannedCount: number;
  noTimingDone: number; // concluídas sem cronômetro (não viram horas)
}

/**
 * Plano montado só depois que o dia já tinha acabado (por ex. ao consultar o calendário antes da correção de 21/12)
 * ou prévia nunca guardada: não conta como "planejado".
 */
export function isRetroactive(plan: DayPlan, dayStartHour = 4): boolean {
  if (plan.preview) return true;
  const end = tsOf(addDays(plan.date, 1), `${String(dayStartHour).padStart(2, '0')}:00`, dayStartHour);
  return plan.createdAt >= end;
}

export function dayReport(plan: DayPlan, events: AppEvent[], now: number, dayStartHour = 4): DayReport {
  const map = new Map<Category, CategoryTime>();
  const get = (c: Category) => {
    if (!map.has(c)) map.set(c, { category: c, label: CATEGORY_LABEL[c], plannedMin: 0, realMin: 0 });
    return map.get(c)!;
  };
  let pauseMin = 0;
  const startDelays: DayReport['startDelays'] = [];
  let noTimingDone = 0;
  const countPlan = !isRetroactive(plan, dayStartHour);
  for (const b of plan.blocks) {
    if (countPlan && b.status !== 'skipped' && b.category !== 'sono') get(b.category).plannedMin += b.duration;
    const t = computeTimer(events, b.id, now);
    if (t.startedAt) {
      get(b.category).realMin += Math.round(t.activeMs / 60000);
      pauseMin += Math.round(t.pauseMs / 60000);
      const delay = Math.round((t.startedAt - tsOf(plan.date, b.start, dayStartHour)) / 60000);
      if (delay >= 5) startDelays.push({ title: b.title, delayMin: delay });
    } else if (b.status === 'done') noTimingDone++;
  }
  const byCategory = [...map.values()].filter((c) => c.plannedMin || c.realMin).sort((a, b) => b.plannedMin + b.realMin - (a.plannedMin + a.realMin));
  return {
    date: plan.date,
    byCategory,
    realTotalMin: byCategory.reduce((s, c) => s + c.realMin, 0),
    pauseMin,
    startDelays: startDelays.sort((a, b) => b.delayMin - a.delayMin),
    doneCount: plan.blocks.filter((b) => b.status === 'done' || b.status === 'partial').length,
    plannedCount: !countPlan ? 0 : plan.blocks.filter((b) => b.status !== 'skipped' && b.category !== 'sono').length,
    noTimingDone,
  };
}

export function mergeReports(rs: DayReport[]): DayReport | undefined {
  if (!rs.length) return undefined;
  const map = new Map<Category, CategoryTime>();
  for (const r of rs)
    for (const c of r.byCategory) {
      const m = map.get(c.category) ?? { ...c, plannedMin: 0, realMin: 0 };
      m.plannedMin += c.plannedMin;
      m.realMin += c.realMin;
      map.set(c.category, m);
    }
  const byCategory = [...map.values()].sort((a, b) => b.plannedMin + b.realMin - (a.plannedMin + a.realMin));
  return {
    date: rs[0].date,
    byCategory,
    realTotalMin: byCategory.reduce((s, c) => s + c.realMin, 0),
    pauseMin: rs.reduce((s, r) => s + r.pauseMin, 0),
    startDelays: rs.flatMap((r) => r.startDelays),
    doneCount: rs.reduce((s, r) => s + r.doneCount, 0),
    plannedCount: rs.reduce((s, r) => s + r.plannedCount, 0),
    noTimingDone: rs.reduce((s, r) => s + r.noTimingDone, 0),
  };
}

/** Observações em linguagem simples, só a partir dos dados. Sem dados suficientes, diz isso. */
export function observations(r: DayReport | undefined, days: number): string[] {
  if (!r || r.realTotalMin === 0) return ['Ainda não há tempo registrado com Comecei/Concluí neste período. Quando houver, aparecem aqui comparações simples.'];
  const out: string[] = [];
  const h = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
  const est = r.byCategory.find((c) => c.category === 'estudo');
  if (est) out.push(`Estudo efetivo: ${h(est.realMin)} de ${h(est.plannedMin)} planejados${days > 1 ? ` em ${days} dias` : ''}. Pausas e planejamento não entram nessa conta.`);
  const plan = r.byCategory.find((c) => c.category === 'planejamento');
  if (plan && plan.realMin) out.push(`Planejamento: ${h(plan.realMin)} (conta separado do estudo).`);
  const care = r.byCategory.find((c) => c.category === 'autocuidado');
  if (care && care.realMin) out.push(`Autocuidado medido: ${h(care.realMin)}.`);
  if (r.startDelays.length >= 2) {
    const avg = Math.round(r.startDelays.reduce((s, d) => s + d.delayMin, 0) / r.startDelays.length);
    out.push(`Em ${r.startDelays.length} atividades o início foi depois do horário (em média ${avg} min). As transições costumam ser o ponto mais difícil; vale reservar margem antes delas.`);
  }
  if (r.noTimingDone) out.push(`${r.noTimingDone} atividade(s) foram marcadas como feitas sem cronômetro: contam como feitas, mas não somam horas.`);
  return out;
}
