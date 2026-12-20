import { fromMin, toMin } from './dates';
import { newId } from './ids';
import type { BlockKind, Category, DayTemplate, TemplateBlock } from './types';

// Modelos iniciais montados a partir do briefing (seções 7, 8, 14, 19 e 25).
// São configurações editáveis, não registros: nada aqui conta como realizado.

type B = [title: string, offsetOrTime: number | string | { s: number }, duration: number, category: Category, kind: BlockKind, opts?: Partial<TemplateBlock>];

function build(name: string, wake: string, sleep: string, rows: B[]): DayTemplate {
  const w = toMin(wake);
  let s = toMin(sleep);
  if (s < w) s += 1440;
  const blocks = rows.map(([title, t, duration, category, kind, opts]) => {
    let start: string;
    if (typeof t === 'number') start = fromMin(w + t); // minutos depois de acordar
    else if (typeof t === 'object') start = fromMin(s + t.s); // minutos antes/depois de dormir
    else start = t;
    return { id: newId(), title, start, duration, category, kind, ...opts } as TemplateBlock;
  });
  return { id: newId(), name, blocks, updatedAt: Date.now() };
}

const morning: B[] = [
  ['Banho da manhã', 0, 25, 'autocuidado', 'anchor', { firstStep: 'Levantar e ir ao banheiro.', essential: true, timed: true }],
  ['Vestir, escovar os dentes e skincare da manhã', 25, 25, 'autocuidado', 'anchor', { firstStep: 'Pegar a roupa e ir até a pia.', essential: true, timed: true }],
  ['Café da manhã', 50, 30, 'alimentacao', 'flexible', { firstStep: 'Ir até a cozinha.', essential: true }],
];

const evening: B[] = [
  ['Revisar amanhã', { s: -90 }, 10, 'planejamento', 'anchor', { firstStep: 'Abrir a revisão de amanhã.', essential: true, timed: true }],
  ['Cuidados da pele da noite', { s: -75 }, 20, 'autocuidado', 'anchor', { firstStep: 'Ir até a pia e separar os produtos.', essential: true, timed: true }],
  ['Preparar para dormir', { s: -45 }, 30, 'descanso', 'protected', { firstStep: 'Deixar o celular carregando longe da cama.', essential: true }],
  ['Dormir', { s: 0 }, 0, 'sono', 'protected', { essential: true }],
];

const study: B[] = [
  ['Estudo efetivo · bloco 1', 90, 50, 'estudo', 'flexible', { firstStep: 'Abrir o material e a primeira questão.', timed: true }],
  ['Pausa', 140, 10, 'descanso', 'flexible'],
  ['Estudo efetivo · bloco 2', 150, 50, 'estudo', 'flexible', { firstStep: 'Voltar ao ponto em que parou.', timed: true }],
  ['Pausa', 200, 10, 'descanso', 'flexible'],
  ['Revisão de conteúdo', 210, 20, 'estudo', 'flexible', { firstStep: 'Abrir as dúvidas guardadas.', timed: true }],
  ['Pendência do dia', 240, 30, 'pendencia', 'flexible', { firstStep: 'Abrir a pendência escolhida.', timed: true }],
];

const meals: B[] = [
  ['Almoço', '12:30', 60, 'alimentacao', 'flexible', { essential: true }],
  ['Lazer protegido', '14:30', 90, 'lazer', 'protected', { timed: true }],
  ['Jantar', '19:30', 45, 'alimentacao', 'flexible', { essential: true }],
];

export function defaultTemplates(wake: string, sleep: string): DayTemplate[] {
  const estudos = build('Dia de estudos', wake, sleep, [...morning, ...study, ...meals, ...evening]);
  const academia = build('Estudos + academia', wake, sleep, [
    ...morning,
    ...study,
    ...meals,
    ['Academia', '17:30', 40, 'treino', 'flexible', { firstStep: 'Colocar a roupa de treino.', timed: true }],
    ...evening,
  ]);
  const fds = build('Final de semana', wake, sleep, [
    ...morning,
    ['Pendência do dia', 120, 30, 'pendencia', 'flexible', { firstStep: 'Abrir a pendência escolhida.', timed: true }],
    ['Almoço', '12:30', 60, 'alimentacao', 'flexible', { essential: true }],
    ['Lazer protegido', '15:00', 180, 'lazer', 'protected', { timed: true }],
    ['Jantar', '19:30', 45, 'alimentacao', 'flexible', { essential: true }],
    ...evening,
  ]);
  const pouca = build('Pouca energia', wake, sleep, [
    ...morning,
    ['Almoço', '12:30', 60, 'alimentacao', 'flexible', { essential: true }],
    ['Descanso', '14:00', 120, 'descanso', 'protected'],
    ['Jantar', '19:30', 45, 'alimentacao', 'flexible', { essential: true }],
    ...evening,
  ]);
  const plantao = build('Dia de plantão', wake, sleep, [
    ['Banho e preparar para sair', 0, 40, 'autocuidado', 'anchor', { firstStep: 'Levantar e ir ao banheiro.', essential: true, timed: true }],
    ['Plantão', 60, 720, 'trabalho', 'fixed', { essential: true, timed: true }],
    ['Jantar', { s: -150 }, 45, 'alimentacao', 'flexible', { essential: true }],
    ['Cuidados da pele da noite', { s: -75 }, 20, 'autocuidado', 'anchor', { firstStep: 'Ir até a pia e separar os produtos.', essential: true, timed: true }],
    ['Dormir', { s: 0 }, 0, 'sono', 'protected', { essential: true }],
  ]);
  return [estudos, academia, fds, pouca, plantao];
}

export function sortBlocks<T extends { start: string }>(blocks: T[], dayStartHour = 4): T[] {
  const key = (s: string) => {
    const m = toMin(s);
    return m < dayStartHour * 60 ? m + 1440 : m;
  };
  return [...blocks].sort((a, b) => key(a.start) - key(b.start));
}
