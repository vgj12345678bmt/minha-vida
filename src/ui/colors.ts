import type { Category } from '../core/types';

/** Uma cor por tipo de atividade: as mesmas no relógio, no dia e na semana. */
export const CAT_COLOR: Record<Category, string> = {
  autocuidado: '#A8CBE3',
  alimentacao: '#F2CBB2',
  estudo: '#E4C178',
  planejamento: '#CFAE90',
  trabalho: '#C79A78',
  treino: '#9CC7AE',
  lazer: '#A9D3BC',
  descanso: '#CFD8CF',
  pendencia: '#D8B98F',
  sono: '#B9C3D6',
  outro: '#D6CCB8',
};
/** Fundo suave da mesma cor, para blocos na linha do dia. */
export const CAT_SOFT: Record<Category, string> = {
  autocuidado: '#EAF2F8',
  alimentacao: '#FBEDE4',
  estudo: '#FAF0D8',
  planejamento: '#F4EBE1',
  trabalho: '#F3E9DF',
  treino: '#E7F2EB',
  lazer: '#E9F4EE',
  descanso: '#EFF2EF',
  pendencia: '#F5ECDF',
  sono: '#EDF0F5',
  outro: '#F2EEE6',
};
