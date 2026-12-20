// Exportação e importação completas, versionadas. Servem de backup gratuito
// e de ponte para uma futura migração para app nativo.
import { SCHEMA_VERSION } from '../core/types';
import { ALL_TABLES, db } from './db';

const TABLES = ALL_TABLES;
const V1_TABLES = ['settings', 'templates', 'plans', 'events', 'items', 'meds', 'objectives'];
type TableName = (typeof TABLES)[number];

export interface BackupFile {
  app: 'minha-vida';
  schema: number;
  exportedAt: string;
  counts: Record<TableName, number>;
  data: Record<TableName, unknown[]>;
}

export async function exportAll(): Promise<BackupFile> {
  const data = {} as Record<TableName, unknown[]>;
  const counts = {} as Record<TableName, number>;
  for (const t of TABLES) {
    data[t] = await db.table(t).toArray();
    counts[t] = data[t].length;
  }
  return { app: 'minha-vida', schema: SCHEMA_VERSION, exportedAt: new Date().toISOString(), counts, data };
}

export function validateBackup(raw: unknown): BackupFile {
  const f = raw as BackupFile;
  if (!f || f.app !== 'minha-vida' || typeof f.schema !== 'number' || !f.data) throw new Error('Este arquivo não é um backup do MINHA VIDA.');
  if (f.schema > SCHEMA_VERSION) throw new Error('Este backup é de uma versão mais nova do app. Atualize o app antes de importar.');
  for (const t of TABLES) {
    // backups antigos (v1) não têm as tabelas novas: entram vazias
    if (!Array.isArray(f.data[t])) {
      if (V1_TABLES.includes(t)) throw new Error(`Backup incompleto: falta "${t}".`);
      f.data[t] = [];
      if (f.counts) f.counts[t] = 0;
      continue;
    }
    if (f.counts && f.counts[t] !== f.data[t].length) throw new Error(`Backup corrompido: contagem de "${t}" não confere.`);
  }
  return f;
}

/** Substitui todos os dados pelos do backup (a interface pede confirmação antes). */
export async function importAll(f: BackupFile): Promise<void> {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear();
      await db.table(t).bulkPut(f.data[t]);
    }
  });
}

export async function markBackupDone() {
  const s = await db.settings.get('main');
  if (s) await db.settings.put({ ...s, lastBackupAt: Date.now() });
}
