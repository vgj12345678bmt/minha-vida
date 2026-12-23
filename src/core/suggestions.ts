// Sugestões prontas para objetivos (sem IA paga): por tipo de objetivo, o que fazer
// todo dia, toda semana e todo mês. Ela só toca para pôr no mapa.
import type { ActionFreq, Category } from './types';

export interface Sugg { text: string; freq: ActionFreq; time: string; duration: number; category: Category; weekdays?: number[]; monthDay?: number }

interface Kind { test: RegExp; items: Sugg[] }

const KINDS: Kind[] = [
  { test: /aliment|comer|comida|dieta|nutri|saud[aá]vel|peso|emagrec/i, items: [
    { text: 'Almoço saudável', freq: 'dia', time: '12:00', duration: 45, category: 'alimentacao' },
    { text: 'Jantar com a comida do almoço (sem delivery)', freq: 'dia', time: '19:30', duration: 30, category: 'alimentacao' },
    { text: 'Beber água ao acordar', freq: 'dia', time: '08:00', duration: 5, category: 'alimentacao' },
    { text: 'Uma fruta no lanche', freq: 'dia', time: '16:00', duration: 10, category: 'alimentacao' },
    { text: 'Lista de compras da semana', freq: 'semana', time: '10:00', duration: 20, category: 'alimentacao', weekdays: [6] },
    { text: 'Mercado / feira', freq: 'semana', time: '11:00', duration: 60, category: 'alimentacao', weekdays: [6] },
    { text: 'Cozinhar marmitas da semana', freq: 'semana', time: '15:00', duration: 120, category: 'alimentacao', weekdays: [0] },
    { text: 'Rever o que funcionou na comida do mês', freq: 'mes', time: '20:00', duration: 20, category: 'alimentacao', monthDay: 1 },
  ] },
  { test: /academia|treino|exerc|corpo|for[cç]a|correr|corrida|caminh|condicion|muscul/i, items: [
    { text: 'Academia', freq: 'dia', time: '07:00', duration: 60, category: 'treino' },
    { text: 'Alongar 10 min', freq: 'dia', time: '22:00', duration: 10, category: 'treino' },
    { text: 'Separar a roupa da academia na véspera', freq: 'dia', time: '21:30', duration: 5, category: 'treino' },
    { text: 'Treino mais longo', freq: 'semana', time: '09:00', duration: 90, category: 'treino', weekdays: [6] },
    { text: 'Caminhada ao ar livre', freq: 'semana', time: '17:00', duration: 40, category: 'treino', weekdays: [0, 3] },
    { text: 'Medidas e foto do mês', freq: 'mes', time: '08:00', duration: 15, category: 'treino', monthDay: 1 },
  ] },
  { test: /dorm|sono|descans/i, items: [
    { text: 'Desligar a tela 30 min antes de dormir', freq: 'dia', time: '22:30', duration: 30, category: 'descanso' },
    { text: 'Preparar para dormir', freq: 'dia', time: '22:15', duration: 30, category: 'descanso' },
    { text: 'Acordar no mesmo horário', freq: 'dia', time: '07:00', duration: 5, category: 'autocuidado' },
    { text: 'Trocar a roupa de cama', freq: 'semana', time: '10:00', duration: 20, category: 'outro', weekdays: [6] },
  ] },
  { test: /estud|prova|resid|curso|aula|revis/i, items: [
    { text: 'Bloco de estudo sem celular', freq: 'dia', time: '09:00', duration: 50, category: 'estudo' },
    { text: 'Revisar o que errei ontem', freq: 'dia', time: '08:30', duration: 20, category: 'estudo' },
    { text: 'Planejar a semana de estudo', freq: 'semana', time: '19:00', duration: 20, category: 'planejamento', weekdays: [0] },
    { text: 'Simulado ou bloco de questões', freq: 'semana', time: '09:00', duration: 120, category: 'estudo', weekdays: [6] },
    { text: 'Ver quanto avancei no mês', freq: 'mes', time: '20:00', duration: 20, category: 'planejamento', monthDay: 1 },
  ] },
  { test: /dinheiro|gast|econom|guardar|finan|d[ií]vida|invest/i, items: [
    { text: 'Anotar os gastos do dia', freq: 'dia', time: '21:00', duration: 5, category: 'planejamento' },
    { text: 'Conferir o saldo e as contas da semana', freq: 'semana', time: '10:00', duration: 15, category: 'planejamento', weekdays: [0] },
    { text: 'Guardar a meta do mês assim que receber', freq: 'mes', time: '10:00', duration: 10, category: 'planejamento', monthDay: 5 },
    { text: 'Fechar o mês: quanto entrou e saiu', freq: 'mes', time: '20:00', duration: 30, category: 'planejamento', monthDay: 28 },
  ] },
  { test: /casa|organiz|limp|arrum/i, items: [
    { text: 'Arrumar a cama', freq: 'dia', time: '08:15', duration: 5, category: 'outro' },
    { text: '10 min de arrumação', freq: 'dia', time: '20:30', duration: 10, category: 'outro' },
    { text: 'Lavar roupa', freq: 'semana', time: '10:00', duration: 30, category: 'outro', weekdays: [6] },
    { text: 'Faxina de um cômodo', freq: 'semana', time: '15:00', duration: 60, category: 'outro', weekdays: [0] },
    { text: 'Tirar o que não uso mais', freq: 'mes', time: '15:00', duration: 45, category: 'outro', monthDay: 15 },
  ] },
  { test: /autocuidado|pele|cabelo|unha|cuidar de mim|beleza/i, items: [
    { text: 'Skincare da manhã', freq: 'dia', time: '08:10', duration: 10, category: 'autocuidado' },
    { text: 'Skincare da noite', freq: 'dia', time: '22:00', duration: 10, category: 'autocuidado' },
    { text: 'Hidratar o cabelo', freq: 'semana', time: '18:00', duration: 40, category: 'autocuidado', weekdays: [0] },
    { text: 'Fazer as unhas', freq: 'semana', time: '17:00', duration: 60, category: 'autocuidado', weekdays: [6] },
    { text: 'Marcar sobrancelha / consultas do mês', freq: 'mes', time: '10:00', duration: 15, category: 'autocuidado', monthDay: 1 },
  ] },
  { test: /ler|leitura|livro/i, items: [
    { text: 'Ler 20 páginas', freq: 'dia', time: '21:30', duration: 25, category: 'lazer' },
    { text: 'Ir a uma livraria ou biblioteca', freq: 'mes', time: '16:00', duration: 60, category: 'lazer', monthDay: 15 },
  ] },
];

const GENERAL: Sugg[] = [
  { text: 'Dar um passo pequeno nisso', freq: 'dia', time: '10:00', duration: 15, category: 'outro' },
  { text: 'Planejar a semana deste objetivo', freq: 'semana', time: '19:00', duration: 15, category: 'planejamento', weekdays: [0] },
  { text: 'Ver como foi o mês e ajustar', freq: 'mes', time: '20:00', duration: 20, category: 'planejamento', monthDay: 1 },
];

/** Sugestões para o objetivo, sem as que já estão no mapa. */
export function suggestionsFor(title: string, area: string | undefined, have: string[]): Sugg[] {
  const t = `${title} ${area ?? ''}`;
  const hit = KINDS.filter((k) => k.test.test(t)).flatMap((k) => k.items);
  const list = hit.length ? hit : GENERAL;
  const taken = new Set(have.map((h) => h.trim().toLowerCase()));
  return list.filter((s) => !taken.has(s.text.toLowerCase()));
}
