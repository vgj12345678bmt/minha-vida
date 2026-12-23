import type { Debt, Expense } from '../core/types';
import Dexie, { type EntityTable } from 'dexie';
import type {
  AppEvent, Appt, CardioLog, CareCycle, CareRoutine, Challenge, Course, DayPlan, DayTemplate, Ficha, FinAccount, FinBill,
  FinBucket, FinMonth, Item, MealFav, MealLog, MeasureLog, Medication, Objective, Product, Settings, SleepLog, Wish,
  WorkLog, WorkoutLog, WorkType,
} from '../core/types';
import type { StudyItem, StudyMeta } from '../core/study';

// Banco local no iPhone (IndexedDB). Cada toque grava na hora; funciona sem internet.
export class MinhaVidaDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  templates!: EntityTable<DayTemplate, 'id'>;
  plans!: EntityTable<DayPlan, 'date'>;
  events!: EntityTable<AppEvent, 'id'>;
  items!: EntityTable<Item, 'id'>;
  meds!: EntityTable<Medication, 'id'>;
  objectives!: EntityTable<Objective, 'id'>;
  appts!: EntityTable<Appt, 'id'>;
  routines!: EntityTable<CareRoutine, 'id'>;
  cycles!: EntityTable<CareCycle, 'id'>;
  products!: EntityTable<Product, 'id'>;
  fichas!: EntityTable<Ficha, 'id'>;
  workouts!: EntityTable<WorkoutLog, 'id'>;
  cardio!: EntityTable<CardioLog, 'id'>;
  measures!: EntityTable<MeasureLog, 'id'>;
  mealFavs!: EntityTable<MealFav, 'id'>;
  meals!: EntityTable<MealLog, 'id'>;
  sleep!: EntityTable<SleepLog, 'date'>;
  courses!: EntityTable<Course, 'id'>;
  challenges!: EntityTable<Challenge, 'id'>;
  accounts!: EntityTable<FinAccount, 'id'>;
  buckets!: EntityTable<FinBucket, 'id'>;
  bills!: EntityTable<FinBill, 'id'>;
  workTypes!: EntityTable<WorkType, 'id'>;
  workLogs!: EntityTable<WorkLog, 'id'>;
  wishes!: EntityTable<Wish, 'id'>;
  finMonths!: EntityTable<FinMonth, 'month'>;
  studyItems!: EntityTable<StudyItem, 'id'>;
  studyMeta!: EntityTable<StudyMeta, 'id'>;
  debts!: EntityTable<Debt, 'id'>;
  expenses!: EntityTable<Expense, 'id'>;
  kv!: EntityTable<{ k: string; v: unknown }, 'k'>;

  constructor(name = 'minha-vida') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      templates: 'id',
      plans: 'date',
      events: 'id, date, type, blockId, ts',
      items: 'id, state, kind, scheduledDate, createdAt',
      meds: 'id',
      objectives: 'id, horizon, state',
    });
    // v2: novos módulos. Os dados da v1 são preservados.
    this.version(2).stores({
      appts: 'id, date',
      routines: 'id',
      cycles: 'id',
      products: 'id, restock',
      fichas: 'id',
      workouts: 'id, date, fichaId',
      cardio: 'id, date',
      measures: 'id, date',
      mealFavs: 'id',
      meals: 'id, date',
      sleep: 'date',
      courses: 'id',
      challenges: 'id, date',
      accounts: 'id',
      buckets: 'id',
      bills: 'id',
      workTypes: 'id',
      workLogs: 'id, date, status, typeId',
      wishes: 'id, decision',
      finMonths: 'month',
    });
    // v3: plano de estudos importado de um arquivo privado.
    this.version(3).stores({
      studyItems: 'id, date, status, kind, course',
      studyMeta: 'id',
    });
    // v4: quem está me devendo.
    this.version(4).stores({
      debts: 'id, person, paid',
    });
    this.version(5).stores({
      expenses: 'id, date',
    });
    // v6: estado da sincronização deste aparelho (não entra no backup nem na sincronização).
    this.version(6).stores({
      kv: 'k',
    });
  }
}

export let db = new MinhaVidaDB();

/** Usado pelos testes para trocar o banco. */
export function setDb(d: MinhaVidaDB) {
  db = d;
}

export const ALL_TABLES = [
  'settings', 'templates', 'plans', 'events', 'items', 'meds', 'objectives', 'appts', 'routines', 'cycles', 'products',
  'fichas', 'workouts', 'cardio', 'measures', 'mealFavs', 'meals', 'sleep', 'courses', 'challenges', 'accounts',
  'buckets', 'bills', 'workTypes', 'workLogs', 'wishes', 'finMonths', 'studyItems', 'studyMeta', 'debts', 'expenses',
] as const;
