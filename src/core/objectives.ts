import { daysBetween } from './dates';
import type { Objective } from './types';

export type AlignmentStatus = 'sem-dados' | 'concluido' | 'compativel' | 'adiantado' | 'abaixo' | 'risco';

export interface Alignment {
  status: AlignmentStatus;
  remaining?: number;
  daysLeft?: number;
  neededPerDay?: number;
  currentPerDay?: number;
  availableDays?: number;
  hoursNeeded?: number;
  hoursAvailable?: number;
  plannedPerDay?: number;
  message: string;
}

/**
 * Verificador de alinhamento (versão básica): compara o ritmo necessário com o ritmo real.
 * Nunca muda nada sozinho; só informa. Sem total ou prazo, diz que faltam dados.
 */
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('pt-BR');

export function alignment(o: Objective, today: string): Alignment {
  if (o.total === undefined && o.milestones?.length) {
    const d = o.milestones.filter((m) => m.done).length;
    if (d === o.milestones.length) return { status: 'concluido', message: 'Todos os marcos concluídos.' };
    return { status: 'compativel', message: `${d} de ${o.milestones.length} marcos concluídos. Próximo: ${o.milestones.find((m) => !m.done)?.text}.` };
  }
  if (o.total === undefined || !o.deadline) {
    return { status: 'sem-dados', message: 'Para calcular o ritmo, informe quantidade total e prazo.' };
  }
  const done = o.done ?? 0;
  const remaining = Math.max(0, o.total - done);
  if (remaining === 0) return { status: 'concluido', remaining, message: 'Meta atingida.' };
  const unit = o.unit ?? 'unidades';
  const daysLeft = daysBetween(today, o.deadline) + 1; // inclui hoje
  if (daysLeft <= 0) return { status: 'risco', remaining, daysLeft: 0, message: `O prazo passou e faltam ${remaining} ${o.unit ?? ''}.`.trim() };
  // dias efetivamente disponíveis (ex.: 5 por semana), diferente de dias corridos
  const dpw = Math.min(7, Math.max(1, o.daysPerWeek ?? 7));
  const availableDays = Math.max(1, Math.round((daysLeft * dpw) / 7));
  const neededPerDay = remaining / availableDays;
  const hoursNeeded = o.minPerUnit ? (remaining * o.minPerUnit) / 60 : undefined;
  const hoursAvailable = o.hoursPerWeek !== undefined ? (o.hoursPerWeek * daysLeft) / 7 : undefined;
  const plannedPerDay = o.minPerUnit && o.hoursPerWeek !== undefined ? (o.hoursPerWeek * 60) / o.minPerUnit / dpw : undefined;
  const created = new Date(o.createdAt);
  const createdYmd = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
  const elapsed = Math.max(1, daysBetween(createdYmd, today) + 1);
  const currentPerDay = done / elapsed;
    const base = { remaining, daysLeft, neededPerDay, currentPerDay, availableDays, hoursNeeded, hoursAvailable, plannedPerDay };
  // 1º: o plano cabe no tempo reservado?
  if (hoursNeeded !== undefined && hoursAvailable !== undefined && hoursAvailable + 0.01 < hoursNeeded) {
    return {
      status: 'risco',
      ...base,
      message: `O plano não cabe: faltam ${fmt(hoursNeeded)} h de trabalho e você reservou ${fmt(hoursAvailable)} h até o prazo. Necessário: ${fmt(neededPerDay)} ${unit} por dia disponível.`,
    };
  }
  let status: AlignmentStatus;
  if (done === 0 && elapsed <= 1) status = plannedPerDay !== undefined && plannedPerDay < neededPerDay * 0.9 ? 'risco' : 'compativel';
  else if (currentPerDay >= neededPerDay * 1.2) status = 'adiantado';
  else if (currentPerDay >= neededPerDay * 0.9) status = 'compativel';
  else if (currentPerDay >= neededPerDay * 0.5) status = 'abaixo';
  else status = 'risco';
  const projected = Math.min(o.total, Math.round(done + currentPerDay * daysLeft));
  const message =
    status === 'compativel' || status === 'adiantado'
      ? `Ritmo necessário: ${fmt(neededPerDay)} ${unit}/dia. Seu ritmo: ${fmt(currentPerDay)}/dia.`
      : `No ritmo atual, ${projected} de ${o.total} ${unit} no prazo. Necessário: ${fmt(neededPerDay)}/dia.`;
  return { status, ...base, message };
}

export const ALIGNMENT_LABEL: Record<AlignmentStatus, string> = {
  'sem-dados': 'Faltam dados',
  concluido: 'Concluído',
  compativel: 'Compatível',
  adiantado: 'Adiantado',
  abaixo: 'Abaixo do ritmo',
  risco: 'Em risco',
};

/** Saídas quando o plano não cabe. Nunca aplicadas sozinhas. */
export const ALIGNMENT_OPTIONS = [
  'Reservar mais tempo na agenda',
  'Mudar o ritmo',
  'Estender o prazo',
  'Reduzir ou dividir o objetivo',
  'Rever prioridades',
];
