import { daysBetween } from './dates';
import type { Objective } from './types';

export type AlignmentStatus = 'sem-dados' | 'concluido' | 'compativel' | 'adiantado' | 'abaixo' | 'risco';

export interface Alignment {
  status: AlignmentStatus;
  remaining?: number;
  daysLeft?: number;
  neededPerDay?: number;
  currentPerDay?: number;
  message: string;
}

/**
 * Verificador de alinhamento (versão básica): compara o ritmo necessário com o ritmo real.
 * Nunca muda nada sozinho; só informa. Sem total ou prazo, diz que faltam dados.
 */
export function alignment(o: Objective, today: string): Alignment {
  if (o.total === undefined || !o.deadline) {
    return { status: 'sem-dados', message: 'Para calcular o ritmo, informe quantidade total e prazo.' };
  }
  const done = o.done ?? 0;
  const remaining = Math.max(0, o.total - done);
  if (remaining === 0) return { status: 'concluido', remaining, message: 'Meta atingida.' };
  const daysLeft = daysBetween(today, o.deadline) + 1; // inclui hoje
  if (daysLeft <= 0) return { status: 'risco', remaining, daysLeft: 0, message: `O prazo passou e faltam ${remaining} ${o.unit ?? ''}.`.trim() };
  const neededPerDay = remaining / daysLeft;
  const created = new Date(o.createdAt);
  const createdYmd = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
  const elapsed = Math.max(1, daysBetween(createdYmd, today) + 1);
  const currentPerDay = done / elapsed;
  const unit = o.unit ?? 'unidades';
  const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('pt-BR');
  let status: AlignmentStatus;
  if (done === 0 && elapsed <= 1) status = 'compativel';
  else if (currentPerDay >= neededPerDay * 1.2) status = 'adiantado';
  else if (currentPerDay >= neededPerDay * 0.9) status = 'compativel';
  else if (currentPerDay >= neededPerDay * 0.5) status = 'abaixo';
  else status = 'risco';
  const projected = Math.min(o.total, Math.round(done + currentPerDay * daysLeft));
  const message =
    status === 'compativel' || status === 'adiantado'
      ? `Ritmo necessário: ${fmt(neededPerDay)} ${unit}/dia. Seu ritmo: ${fmt(currentPerDay)}/dia.`
      : `No ritmo atual, ${projected} de ${o.total} ${unit} no prazo. Necessário: ${fmt(neededPerDay)}/dia.`;
  return { status, remaining, daysLeft, neededPerDay, currentPerDay, message };
}

export const ALIGNMENT_LABEL: Record<AlignmentStatus, string> = {
  'sem-dados': 'Faltam dados',
  concluido: 'Concluído',
  compativel: 'Compatível',
  adiantado: 'Adiantado',
  abaixo: 'Abaixo do ritmo',
  risco: 'Em risco',
};
