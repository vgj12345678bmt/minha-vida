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
  routineId?: string; // sequência guiada (skincare etc.)
  courseId?: string; // curso de estudo vinculado
  fichaId?: string; // ficha de treino vinculada
  /** acontece DENTRO de outra atividade (ex.: comer durante o plantão): não é conflito */
  inside?: boolean;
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
  apptId?: string; // compromisso (consulta, plantão) que gerou o bloco
  objectiveId?: string; // ação de um objetivo que gerou o bloco
  actionId?: string;
  /** aula, tema ou tarefa do plano de estudos que esta atividade representa */
  studyId?: string;
  /** lembrete genérico do projeto ("N etapas"), sem tarefa específica */
  projSteps?: number;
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
  /** prévia de um dia passado que nunca foi montado: não é guardada e não conta no histórico */
  preview?: boolean;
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
  | 'capture'
  | 'sleep'
  | 'cancel'
  /** primeira vez que o app foi aberto no dia, por aparelho (o Enrolando conta a partir da mais cedo) */
  | 'seen';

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
  presentation?: string;
  stock?: number; // unidades disponíveis (opcional)
  perDose?: number; // unidades por tomada (padrão 1)
  rxRequired?: boolean;
  rxValidUntil?: string;
  leadDays?: number; // avisar com quantos dias de antecedência (padrão 7)
}

export type Horizon = '1s' | '1m' | '3m' | '6m' | '1a';
export const HORIZON_LABEL: Record<Horizon, string> = {
  '1s': '1 semana',
  '1m': '1 mês',
  '3m': '3 meses',
  '6m': '6 meses',
  '1a': '1 ano',
};

/** O que fazer para chegar ao objetivo: vira atividade na agenda, sozinha. */
export type ActionFreq = 'dia' | 'semana' | 'mes';
export const FREQ_LABEL: Record<ActionFreq, string> = { dia: 'Todo dia', semana: 'Toda semana', mes: 'Todo mês' };
export interface ObjectiveAction {
  id: string;
  text: string;
  freq: ActionFreq;
  time: string; // HH:MM
  duration: number; // minutos
  weekdays?: number[]; // semana: 0=dom … 6=sáb; dia: dias em que vale (vazio = todos)
  monthDay?: number; // mês: dia do mês (1–28)
  category?: Category;
}

export interface Objective {
  id: string;
  actions?: ObjectiveAction[];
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
  milestones?: { id: string; text: string; done: boolean }[];
  priority?: 1 | 2 | 3;
  hoursPerWeek?: number; // disponibilidade de tempo
  minPerUnit?: number; // duração estimada por unidade
  daysPerWeek?: number; // dias disponíveis por semana (padrão 7)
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
  /** v18: nomes que ela dá ao mês ('m:2026-12') e às semanas ('w:2026-12-21', segunda-feira), como títulos de livro */
  bookNames?: Record<string, string>;
  /** v10: o dia vira à meia-noite (pedido dela); marca para não repetir a mudança */
  midnightDay?: boolean;
  /** 'zero' (padrão): cada dia novo vem só com acordar, banho, dormir e os estudos do dia; 'modelo': usa os modelos de dia */
  dayMode?: 'zero' | 'modelo';
  /** tela Hoje: 'arvore' (laranjeira, padrão desde a v16) ou 'pote' */
  hojeView?: 'arvore' | 'pote';
  id: 'main';
  onboarded: boolean;
  wakeTime: string;
  /** frases: as que ela tirou, as dela e as já vistas nesta volta */
  phrases?: import('./phrases').PhraseState;
  /** nome do destino da rua em Objetivos; vem só do arquivo privado */
  hospital?: string;
  sleepTime: string;
  dayStartHour: number; // o dia do app vira neste horário (padrão 4h)
  weekdayTemplate: Record<number, string>; // 0=domingo
  defaultTemplateId: string;
  waterContainers: WaterContainer[];
  defaultWaterId?: string;
  waterGoalMl?: number;
  /** removido em 21/12 (skin picking saiu do plano); pode existir em dados antigos */
  percebiAlternatives?: string[];
  /** versão dos modelos de dia já acrescentados (4 = plantões, pós-plantão etc.) */
  templatesV?: number;
  name?: string; // como o app te chama (opcional)
  challengesPerDay?: number; // 0 a 3
  challengeAreas?: string[];
  measureNames?: string[];
  cardioModes?: string[];
  studyWeeklyHours?: number;
  lastBackupAt?: number;
  reviewTime: string; // horário da revisão noturna
}

export const SCHEMA_VERSION = 5;

/** Quem está me devendo: um registro por coisa emprestada ou valor. */
export interface Debt {
  id: string;
  person: string;
  text: string;
  amount?: number;
  date: string;
  paid: 0 | 1;
  paidAt?: number;
  createdAt: number;
}

// ---------- Compromissos (fonte única para consultas, plantões e cuidados marcados) ----------
export interface Appt {
  id: string;
  title: string;
  date: string;
  start: string;
  duration: number;
  category: Category;
  prepMin?: number; // tempo para se arrumar
  travelMin?: number; // deslocamento
  source?: { type: 'care' | 'work' | 'manual'; id?: string };
  notes?: string;
}

// ---------- Autocuidado ----------
export interface CareRoutine {
  id: string;
  name: string;
  steps: { id: string; text: string; productId?: string }[];
}

export type CareStage = 'ok' | 'marcar' | 'pedido' | 'confirmado';
export interface CareCycle {
  id: string;
  name: string; // ex.: sobrancelha
  everyDays: number;
  lastDone?: string;
  stage: CareStage;
  contact?: string;
  message?: string;
  apptId?: string;
  prepMin?: number;
  durationMin?: number;
  history: string[];
}

export type StockLevel = 'cheio' | 'metade' | 'acabando' | 'acabou';
export type RestockState = 'ok' | 'precisa' | 'comprado' | 'aguardando';
export interface Product {
  id: string;
  name: string;
  mode: 'count' | 'level';
  qty?: number;
  unit?: string;
  perDay?: number;
  level?: StockLevel;
  leadDays?: number;
  restock: RestockState;
  essential?: boolean;
  updatedAt: number;
}

// ---------- Saúde ----------
export interface Exercise { id: string; name: string; sets: number; reps: string; load?: number; rest?: number; alt?: string }
export interface Ficha { id: string; name: string; exercises: Exercise[] }
export interface WorkoutSet { reps?: number; load?: number }
export interface WorkoutLog {
  id: string;
  date: string;
  fichaId: string;
  fichaName: string;
  entries: { exId: string; name: string; sets: WorkoutSet[]; usedAlt?: boolean }[];
  rpe?: number;
  createdAt: number;
}
export interface CardioLog { id: string; date: string; mode: string; minutes: number; km?: number; createdAt: number }
export interface MeasureLog { id: string; date: string; values: Record<string, number>; createdAt: number }
export interface MealFav { id: string; name: string; meal?: string }
export interface MealLog { id: string; date: string; ts: number; meal: string; text: string }
export interface SleepLog { date: string; bed?: number; wake?: number; rested?: 1 | 2 | 3 }

// ---------- Estudos ----------
export interface Course {
  id: string;
  name: string;
  link?: string;
  total?: number;
  done: number;
  unit: string;
  where?: string; // onde parei
  objectiveId?: string;
  archived?: boolean;
}

// ---------- Desafios ----------
export interface Challenge {
  id: string;
  date: string;
  text: string;
  area?: string;
  objectiveId?: string;
  blockId?: string;
  state: 'open' | 'done' | 'skip';
}

// ---------- Finanças ----------
export interface FinAccount { id: string; name: string; balance: number; updatedAt: number; history: { ts: number; value: number }[] }
export interface FinBucket {
  id: string;
  name: string;
  kind: 'reserva' | 'meta';
  reserved: number;
  target?: number;
  deadline?: string;
  priority?: 1 | 2 | 3;
  why?: string;
  monthly?: number; // contribuição planejada por mês
  objectiveId?: string;
  history: { ts: number; delta: number }[];
}
export interface FinBill {
  id: string;
  name: string;
  amount: number;
  group: 'essencial' | 'conforto';
  dueDay?: number;
  paidMonths: string[];
  active: boolean;
  /** mensal (padrão), anual ou parcelada */
  freq?: 'mensal' | 'anual' | 'parcelada';
  /** anual: valor do ano inteiro */
  yearTotal?: number;
  /** anual: mês da cobrança (1–12). Vazio = paga todo mês (ano ÷ 12) */
  chargeMonth?: number;
  /** parcelada: número de parcelas e mês da primeira (AAAA-MM); amount = valor da parcela */
  installments?: number;
  firstMonth?: string;
}
export interface WorkType {
  id: string;
  name: string;
  kind: 'plantao' | 'procedimento' | 'outro';
  net: number; // valor líquido habitual
  gross?: number;
  hours?: number;
  place?: string;
  archived?: boolean;
}
export type WorkStatus = 'previsto' | 'confirmado' | 'realizado' | 'recebido';
export interface WorkLog {
  id: string;
  typeId: string;
  name: string; // cópia no momento do registro
  unitNet: number; // cópia: mudar o valor habitual não altera o histórico
  qty: number;
  date: string;
  start?: string;
  hours?: number;
  status: WorkStatus;
  payDate?: string;
  receivedAt?: string;
  apptId?: string;
  notes?: string;
}
export interface Wish {
  id: string;
  title: string;
  value: number;
  kind: 'reposicao' | 'necessidade' | 'desejo' | 'planejada';
  reason?: string;
  similar?: boolean;
  waitUntil?: string;
  decision: 'pensando' | 'espera' | 'comprar' | 'comprei' | 'desisti';
  createdAt: number;
}
export interface FinMonth { month: string; startFree?: number; scenario?: 'essencial' | 'confortavel' | 'objetivos'; lastReview?: number }

/** Gasto do dia a dia, registrado pelo + (Dinheiro › Gastei). */
export interface Expense {
  id: string;
  date: string;
  amount: number;
  what: string;
  createdAt: number;
}
