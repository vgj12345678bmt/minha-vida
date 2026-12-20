import Dexie, { type EntityTable } from 'dexie';
import type { AppEvent, DayPlan, DayTemplate, Item, Medication, Objective, Settings } from '../core/types';

// Banco local no iPhone (IndexedDB). Cada toque grava na hora; funciona sem internet.
export class MinhaVidaDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  templates!: EntityTable<DayTemplate, 'id'>;
  plans!: EntityTable<DayPlan, 'date'>;
  events!: EntityTable<AppEvent, 'id'>;
  items!: EntityTable<Item, 'id'>;
  meds!: EntityTable<Medication, 'id'>;
  objectives!: EntityTable<Objective, 'id'>;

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
  }
}

export let db = new MinhaVidaDB();

/** Usado pelos testes para trocar o banco. */
export function setDb(d: MinhaVidaDB) {
  db = d;
}
