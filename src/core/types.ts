// Tipos centrais do MINHA VIDA. Esta pasta (core) não depende de React nem do navegador,
// para poder ser reaproveitada num futuro app nativo.

export type Category =
  | 'autocuidado'
  | 'estudo'
  | 'planejamento'
  | 'trabalho'
  | 'treino'
  | 'lazer'
  | 'descanso'
  | 'alimentacao'
  | 'pendencia'
  | 'sono'
  | 'outro';

export const CATEGORY_LABEL: Record<Category, string> = {
  autocuidado: 'Autocuidado',
  estudo: 'Estudo',
  planejamento: 'Planejamento',
  trabalho: 'Trabalho',
  treino: 'Treino',
  lazer: 'Lazer',
  descanso: 'Descanso',
  alimentacao: 'Alimentação',
  pendencia: 'Pendência',
  sono: 'Sono',
  outro: 'Outro',
};

/** anchor = âncora; fixed = compromisso fixo; flexible = pode mover; protected = descanso/lazer protegido */
export type BlockKind = 'anchor' | 'fixed' | 'flexible' | 'protected';

export interface TemplateBlock {
  id: string;
  title: string;
  start: string; // HH:MM
  duration: number; // minutos
  category: Category;
  kind: BlockKind;
  firstStep?: string;
  essential?: boolean; // aparece no Modo essencial
  timed?: boolean; // medido pelo Piloto (tempo real)
}

export interface DayTemplate {
  id: string;
  name: string;
  blocks: TemplateBlock[];
  updatedAt: number;
}

export type BlockStatus = 'planned' | 'active' | 'paused' | 'done' | 'partial' | 'skipped';

export interface PlanBlock extends TemplateBlock {
  status: BlockStatus;
  sourceBlockId?: string;
  itemId?: string; // pendência vinculada
  units?: { label: string; target?: number; done: number; marks: number[] }; // marcas = timestamps de cada +1
  skipReason?: string;
}

export interface Priority {
  text: string;
  objectiveId?: string;
  itemId?: string;
}

export interface DayPlan {
  date: string; // YYYY-MM-DD (dia lógico)
  templateId: string;
  templateName: string;
  blocks: PlanBlock[];
  priority?: Priority;
  reviewed: boolean;
  adjusted: boolean; // diferente do modelo
  essentialMode: boolean;
  createdAt: number;
}

export type EventType =
  | 'start'
  | 'pause'
  | 'resume'
  | 'finish'
  | 'water'
  | 'med'
  | 'percebi'
  | 'wake'
  | 'capture';

export interface AppEvent {
  id: string;
  ts: number;
  date: string; // dia lógico
  type: EventType;
  blockId?: string;
  data?: Record<string, unknown>;
  undone?: boolean; // eventos não são apagados; desfazer marca como desfeito
}

export type ItemKind = 'tarefa' | 'pendencia' | 'compra' | 'ideia' | 'nota' | 'duvida' | 'impulso';
export type ItemState = 'inbox' | 'open' | 'scheduled' | 'waiting' | 'done' | 'cancelled';

export const ITEM_KIND_LABEL: Record<ItemKind, string> = {
  tarefa: 'Tarefa',
  pendencia: 'Pendência',
  compra: 'Compra',
  ideia: 'Ideia',
  nota: 'Nota',
  duvida: 'Dúvida',
  impulso: 'Impulso',
};

export interface Item {
  id: string;
  title: string;
  kind?: ItemKind; // opcional: captura não exige categoria
  state: ItemState;
  createdAt: number;
  updatedAt: number;
  due?: string;
  durationMin?: number;
  nextStep?: string;
  scheduledDate?: string;
  notes?: string;
  context?: string; // ex.: "durante Estudos"
}

export interface Medication {
  id: string;
  name: string;
  times: string[]; // HH:MM prescritos (cadastrados pela usuária)
  active: boolean;
}

export type Horizon = '1s' | '1m' | '3m' | '6m' | '1a';
export const HORIZON_LABEL: Record<Horizon, string> = {
  '1s': '1 semana',
  '1m': '1 mês',
  '3m': '3 meses',
  '6m': '6 meses',
  '1a': '1 ano',
};

export interface Objective {
  id: string;
  title: string;
  horizon: Horizon;
  area?: string;
  motivation?: string;
  deadline?: string; // YYYY-MM-DD
  total?: number;
  done?: number;
  unit?: string;
  nextAction?: string;
  criterion?: string;
  parentId?: string;
  state: 'active' | 'future' | 'paused' | 'done';
  createdAt: number;
  progressLog?: { ts: number; delta: number }[];
}

export interface WaterContainer {
  id: string;
  name: string;
  ml: number;
}

export interface Settings {
  id: 'main';
  onboarded: boolean;
  wakeTime: string;
  sleepTime: string;
  dayStartHour: number; // o dia do app vira neste horário (padrão 4h)
  weekdayTemplate: Record<number, string>; // 0=domingo
  defaultTemplateId: string;
  waterContainers: WaterContainer[];
  defaultWaterId?: string;
  waterGoalMl?: number;
  percebiAlternatives: string[];
  lastBackupAt?: number;
  reviewTime: string; // horário da revisão noturna
}

export const SCHEMA_VERSION = 1;
