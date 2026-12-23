import type { Category } from '../core/types';

/** Uma cor por tipo de atividade: as mesmas no relógio, no dia e na semana. */
export const CAT_COLOR: Record<Category, string> = {
  autocuidado: '#B8323A',
  alimentacao: '#DBA13A',
  estudo: '#3C6E8C',
  planejamento: '#7A6A8C',
  trabalho: '#514E49',
  treino: '#4E7F5E',
  lazer: '#6F9180',
  descanso: '#93AC9F',
  pendencia: '#8F8A82',
  sono: '#9AA6B8',
  outro: '#BDB9B0',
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
