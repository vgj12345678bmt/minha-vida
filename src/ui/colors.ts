import type { Category } from '../core/types';

/** Uma cor por tipo de atividade: as mesmas no relógio, no dia e na semana. */
export const CAT_COLOR: Record<Category, string> = {
  autocuidado: '#3f6b57',
  alimentacao: '#c77d4a',
  estudo: '#4a6fa5',
  planejamento: '#6a8f80',
  trabalho: '#7a68a8',
  treino: '#b0645a',
  lazer: '#c9a227',
  descanso: '#9aa8a0',
  pendencia: '#a3835a',
  sono: '#8b95a8',
  outro: '#7f8c86',
};
/** Fundo suave da mesma cor, para blocos na linha do dia. */
export const CAT_SOFT: Record<Category, string> = {
  autocuidado: '#e4ede7',
  alimentacao: '#f3e9de',
  estudo: '#e3eaf4',
  planejamento: '#e6efeb',
  trabalho: '#ece8f5',
  treino: '#f4e4e1',
  lazer: '#f6efd6',
  descanso: '#eceeec',
  pendencia: '#f1ebe1',
  sono: '#e8ebf1',
  outro: '#eceeec',
};
