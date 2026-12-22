// Frases: uma só, pequena, na tela "Fazendo agora", combinando com o momento.
// Sorteio sem repetir: passa por todas as frases do momento antes de voltar à primeira.
import { PHRASES } from './phrases-data';

export type Moment = 'levantar' | 'começar' | 'estudo' | 'academia' | 'recomeçar' | 'ser eu' | 'noite';
export const MOMENTS: Moment[] = ['levantar', 'começar', 'estudo', 'academia', 'recomeçar', 'ser eu', 'noite'];
export const MOMENT_LABEL: Record<Moment, string> = {
  levantar: 'Ao levantar',
  começar: 'Ao começar',
  estudo: 'Estudo',
  academia: 'Academia',
  recomeçar: 'Recomeçar',
  'ser eu': 'Ser eu',
  noite: 'Noite',
};

export interface Phrase {
  id: string;
  momento: Moment | string;
  texto: string;
  credito?: string;
  trocaDia?: boolean;
  privada?: boolean;
  mine?: boolean;
}

export interface PhraseState {
  off?: string[];
  mine?: Phrase[];
  seen?: Record<string, string[]>;
}

export function allPhrases(st: PhraseState | undefined): Phrase[] {
  return [...PHRASES, ...(st?.mine ?? [])];
}

export function activePhrases(st: PhraseState | undefined, m: string): Phrase[] {
  const off = new Set(st?.off ?? []);
  return allPhrases(st).filter((p) => p.momento === m && !off.has(p.id));
}

/** O momento de uma atividade. */
export function momentOf(category: string, hour: number, opts: { restart?: boolean; firstOfDay?: boolean } = {}): Moment {
  if (opts.restart) return 'recomeçar';
  if (category === 'estudo' || category === 'planejamento') return 'estudo';
  if (category === 'treino') return 'academia';
  if (hour >= 20 || hour < 4 || category === 'sono') return 'noite';
  if (opts.firstOfDay && hour < 11) return 'levantar';
  if (category === 'lazer' || category === 'descanso' || category === 'autocuidado') return 'ser eu';
  return 'começar';
}

/** Próxima frase do momento que ainda não saiu nesta volta. Devolve a frase e a lista de vistas atualizada. */
export function drawPhrase(st: PhraseState | undefined, m: string, seed: number): { phrase?: Phrase; seen: string[] } {
  const list = activePhrases(st, m);
  if (!list.length) return { seen: st?.seen?.[m] ?? [] };
  let seen = (st?.seen?.[m] ?? []).filter((id) => list.some((p) => p.id === id));
  let left = list.filter((p) => !seen.includes(p.id));
  if (!left.length) {
    seen = [];
    left = list;
  }
  const phrase = left[Math.abs(seed) % left.length];
  return { phrase, seen: [...seen, phrase.id] };
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const FEM = new Set(['segunda', 'terça', 'quarta', 'quinta', 'sexta']);
/** "Esta terça só acontece uma vez." com o dia de hoje. */
export function phraseText(p: Phrase, now = Date.now()): string {
  if (!p.trocaDia) return p.texto;
  const w = WEEKDAYS[new Date(now).getDay()];
  const art = FEM.has(w) ? 'Esta' : 'Este';
  return p.texto.replace(/\b(Esta|Este) (domingo|segunda|terça|quarta|quinta|sexta|sábado)\b/, `${art} ${w}`);
}
