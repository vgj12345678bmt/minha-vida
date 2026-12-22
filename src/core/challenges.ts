import { h12 } from './dates';
// Desafios diários: pequenos, concretos e opcionais. Nunca restritivos, nunca punitivos.
import type { Challenge, DayPlan, Objective } from './types';

export const CHALLENGE_LIBRARY: { text: string; area: string }[] = [
  { text: 'Incluir um vegetal no almoço', area: 'Alimentação' },
  { text: 'Fazer uma refeição em casa', area: 'Alimentação' },
  { text: 'Beber um copo de água ao acordar', area: 'Saúde' },
  { text: 'Caminhar 10 minutos ao ar livre', area: 'Saúde' },
  { text: 'Passear com o cachorro', area: 'Lazer' },
  { text: 'Resolver uma pendência pequena', area: 'Pendências' },
  { text: 'Guardar uma dúvida em vez de interromper o estudo', area: 'Estudos' },
  { text: 'Revisar uma compra antes de fazê-la', area: 'Finanças' },
  { text: 'Reservar 30 minutos de lazer sem culpa', area: 'Lazer' },
  { text: 'Deixar um objeto para as mãos perto da mesa de estudo', area: 'Autocuidado' },
  { text: 'Separar a roupa de amanhã', area: 'Autocuidado' },
  { text: 'Completar o cuidado pessoal da noite', area: 'Autocuidado' },
  { text: 'Mandar uma mensagem para alguém querido', area: 'Lazer' },
  { text: 'Alongar 5 minutos entre dois blocos', area: 'Saúde' },
  { text: 'Arrumar a mesa de estudo em 5 minutos', area: 'Estudos' },
];

/** Escolha determinística (não muda a cada abertura), variando e evitando os últimos dias. */
export function pickChallenges(
  date: string,
  plan: DayPlan,
  objectives: Objective[],
  recentTexts: string[],
  max: number,
  custom: { text: string; area: string }[] = [],
): Omit<Challenge, 'id'>[] {
  if (max <= 0) return [];
  const out: Omit<Challenge, 'id'>[] = [];
  // 1) atividade já programada que representa um objetivo concreto: vincula, não duplica
  const workout = plan.blocks.find((b) => b.category === 'treino' && b.status !== 'skipped');
  if (workout) out.push({ date, text: `Fazer o treino programado (${h12(workout.start)})`, area: 'Saúde', blockId: workout.id, state: workout.status === 'done' ? 'done' : 'open' });
  // 2) próxima ação de um objetivo ativo
  const obj = objectives.find((o) => o.state === 'active' && o.nextAction && !recentTexts.includes(o.nextAction));
  if (obj && out.length < max) out.push({ date, text: obj.nextAction!, area: obj.area ?? 'Objetivos', objectiveId: obj.id, state: 'open' });
  // 3) completa com a biblioteca (e os criados pela usuária), girando pela data
  const pool = [...custom, ...CHALLENGE_LIBRARY].filter((c) => !recentTexts.includes(c.text) && !out.some((o) => o.text === c.text));
  let seed = [...date].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7) >>> 0;
  while (out.length < max && pool.length) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const c = pool.splice(seed % pool.length, 1)[0];
    out.push({ date, text: c.text, area: c.area, state: 'open' });
  }
  return out.slice(0, max);
}

export function swapChallenge(date: string, current: Challenge[], recentTexts: string[], custom: { text: string; area: string }[] = []): { text: string; area: string } | undefined {
  const taken = new Set([...current.map((c) => c.text), ...recentTexts]);
  const pool = [...custom, ...CHALLENGE_LIBRARY].filter((c) => !taken.has(c.text));
  if (!pool.length) return undefined;
  const seed = (Date.now() + date.length) % pool.length;
  return pool[seed];
}
