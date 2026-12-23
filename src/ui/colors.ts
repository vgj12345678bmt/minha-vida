import type { Category } from '../core/types';

/** Uma cor por tipo de atividade: as mesmas no relógio, no dia e na semana. */
export const CAT_COLOR: Record<Category, string> = {
  autocuidado: '#A594C9',
  alimentacao: '#E0B45A',
  estudo: '#6C93B8',
  planejamento: '#6C93B8',
  trabalho: '#A7ABB3',
  treino: '#A594C9',
  lazer: '#86AE92',
  descanso: '#86AE92',
  pendencia: '#A7ABB3',
  sono: '#A7ABB3',
  outro: '#A7ABB3',
};
/** Fundo suave da mesma cor, para blocos na linha do dia. */
export const CAT_SOFT: Record<Category, string> = {
  autocuidado: '#F4DCDD',
  alimentacao: '#F8ECD3',
  estudo: '#DDE7EE',
  planejamento: '#E7E3EC',
  trabalho: '#E6E4E0',
  treino: '#DDE8E0',
  lazer: '#E2EAE5',
  descanso: '#EAF0EC',
  pendencia: '#ECEAE7',
  sono: '#E6E9EF',
  outro: '#EFEEEB',
};
