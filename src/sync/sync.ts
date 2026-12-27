// Sincronização entre aparelhos (iPhone e Mac) pela conta Cloudflare dela.
// - Primeiro aparelho: "Começar aqui" envia tudo.
// - Outro aparelho: "Conectar este aparelho" guarda uma cópia do que já tinha e baixa tudo.
// - Depois disso, cada mudança é juntada registro por registro (merge3), sem apagar nada que o outro lado mudou.
import Dexie from 'dexie';
import { SCHEMA_VERSION } from '../core/types';
import { isEmptySnapshot, merge3, type Snapshot } from '../core/syncMerge';
import { exportAll } from '../db/backup';
import { ALL_TABLES, db } from '../db/db';
import { deriveKeys, open, seal } from './crypto';

export const SYNC_URL = ((import.meta.env.VITE_SYNC_URL as string | undefined) ?? '').replace(/\/$/, '');

export interface SyncState { token: string; keyRaw: string; version: number; lastAt?: number; startedAt: number }
interface Payload { app: 'farol-sync'; schema: number; savedAt: number; data: Snapshot }

export type SyncStatus = { kind: 'off' } | { kind: 'idle'; lastAt?: number } | { kind: 'syncing'; lastAt?: number } | { kind: 'error'; lastAt?: number; message: string };

let status: SyncStatus = { kind: 'off' };
const listeners = new Set<() => void>();
function setStatus(s: SyncStatus) { status = s; listeners.forEach((l) => l()); }
export function getSyncStatus() { return status; }
export function subscribeSync(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export async function getState(): Promise<SyncState | undefined> {
  return (await db.kv.get('sync'))?.v as SyncState | undefined;
}
async function putState(s: SyncState) { await db.kv.put({ k: 'sync', v: s }); }

async function api(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  if (!SYNC_URL) throw new Error('A sincronização ainda não foi configurada.');
  try {
    return await fetch(SYNC_URL + path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  } catch {
    throw new Error('Sem internet agora. Tento de novo depois.');
  }
}

export async function snapshotLocal(): Promise<Snapshot> {
  const out: Snapshot = {};
  for (const t of ALL_TABLES) {
    const table = db.table(t);
    const kp = table.schema.primKey.keyPath as string;
    const rows = await table.toArray();
    out[t] = Object.fromEntries(rows.map((r) => [String((r as Record<string, unknown>)[kp]), r]));
  }
  return out;
}

let applying = false;

async function applyLocal(puts: Record<string, unknown[]>, dels: Record<string, string[]>) {
  const tables = [...new Set([...Object.keys(puts), ...Object.keys(dels)])].filter((t) => (ALL_TABLES as readonly string[]).includes(t));
  if (!tables.length) return;
  applying = true;
  try {
    await db.transaction('rw', tables.map((t) => db.table(t)), async () => {
      for (const t of tables) {
        if (dels[t]?.length) await db.table(t).bulkDelete(dels[t]);
        if (puts[t]?.length) await db.table(t).bulkPut(puts[t]);
      }
    });
  } finally {
    setTimeout(() => { applying = false; }, 50);
  }
}

async function replaceLocal(snap: Snapshot) {
  applying = true;
  try {
    await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
      for (const t of ALL_TABLES) {
        await db.table(t).clear();
        const rows = Object.values(snap[t] ?? {});
        if (rows.length) await db.table(t).bulkPut(rows);
      }
    });
  } finally {
    setTimeout(() => { applying = false; }, 50);
  }
}

async function fetchRemote(token: string, keyRaw: string): Promise<{ version: number; data?: Snapshot }> {
  const r = await api('/v1/data', token);
  if (r.status === 401) throw new Error('Senha inválida.');
  if (!r.ok) throw new Error('O servidor não respondeu. Tento de novo depois.');
  const j = (await r.json()) as { version: number; blob?: string };
  if (!j.version || !j.blob) return { version: 0 };
  let p: Payload;
  try { p = JSON.parse(await open(j.blob, keyRaw)) as Payload; } catch { throw new Error('Não consegui abrir os dados com essa senha.'); }
  if (p.schema > SCHEMA_VERSION) throw new Error('O outro aparelho tem uma versão mais nova do Farol. Feche e abra o app para atualizar.');
  return { version: j.version, data: p.data };
}

async function pushRemote(token: string, keyRaw: string, base: number, data: Snapshot): Promise<number | 'conflict'> {
  const payload: Payload = { app: 'farol-sync', schema: SCHEMA_VERSION, savedAt: Date.now(), data };
  const blob = await seal(JSON.stringify(payload), keyRaw);
  const r = await api('/v1/data', token, { method: 'PUT', body: JSON.stringify({ base, blob }) });
  if (r.status === 409) return 'conflict';
  if (!r.ok) throw new Error('O servidor não guardou. Tento de novo depois.');
  return ((await r.json()) as { version: number }).version;
}

/** Primeiro aparelho: envia tudo o que está aqui. */
export async function startHere(password: string): Promise<void> {
  const k = await deriveKeys(password);
  const remote = await fetchRemote(k.token, k.keyRaw);
  if (remote.version) throw new Error('Já existe um Farol com essa senha. Use "Conectar este aparelho".');
  const local = await snapshotLocal();
  const v = await pushRemote(k.token, k.keyRaw, 0, local);
  if (v === 'conflict') throw new Error('Outro aparelho começou ao mesmo tempo. Use "Conectar este aparelho".');
  await db.kv.put({ k: 'syncBase', v: local });
  await putState({ ...k, version: v, lastAt: Date.now(), startedAt: Date.now() });
  setStatus({ kind: 'idle', lastAt: Date.now() });
}

/** Outro aparelho: guarda uma cópia do que tem aqui e baixa tudo do Farol já sincronizado. */
export async function connectHere(password: string): Promise<{ kept: boolean }> {
  const k = await deriveKeys(password);
  const remote = await fetchRemote(k.token, k.keyRaw);
  if (!remote.version || !remote.data) throw new Error('Não achei nenhum Farol com essa senha. Confira a senha (letras maiúsculas contam).');
  const local = await snapshotLocal();
  const kept = !isEmptySnapshot(local);
  if (kept) await db.kv.put({ k: 'antesDeSincronizar', v: { at: Date.now(), backup: await exportAll() } });
  await replaceLocal(remote.data);
  await db.kv.put({ k: 'syncBase', v: remote.data });
  await putState({ ...k, version: remote.version, lastAt: Date.now(), startedAt: Date.now() });
  setStatus({ kind: 'idle', lastAt: Date.now() });
  return { kept };
}

let running: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  if (running) return running;
  running = (async () => {
    const st = await getState();
    if (!st || !SYNC_URL) { setStatus({ kind: 'off' }); return; }
    setStatus({ kind: 'syncing', lastAt: st.lastAt });
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const cur = (await getState())!;
        const base = ((await db.kv.get('syncBase'))?.v as Snapshot | undefined) ?? {};
        const remote = await fetchRemote(cur.token, cur.keyRaw);
        const remoteData = remote.version === cur.version ? base : remote.data ?? {};
        const local = await snapshotLocal();
        const m = merge3(base, local, remoteData);
        if (m.localChanged) await applyLocal(m.localPuts, m.localDeletes);
        // Plano novo chegou do outro aparelho: tira daqui o que era do plano antigo (vale também na nuvem).
        if (m.localChanged && (m.localPuts.studyMeta || m.localPuts.studyItems)) {
          const { enforcePlan } = await import('../db/study');
          if (await enforcePlan()) { m.merged = await snapshotLocal(); m.remoteChanged = true; }
        }
        let version = remote.version;
        if (m.remoteChanged || !remote.version) {
          const v = await pushRemote(cur.token, cur.keyRaw, remote.version, m.merged);
          if (v === 'conflict') continue;
          version = v;
        }
        await db.kv.put({ k: 'syncBase', v: m.merged });
        const lastAt = Date.now();
        await putState({ ...cur, version, lastAt });
        setStatus({ kind: 'idle', lastAt });
        return;
      }
      throw new Error('Os dois aparelhos mudaram ao mesmo tempo. Tento de novo em instantes.');
    } catch (e) {
      setStatus({ kind: 'error', lastAt: st.lastAt, message: e instanceof Error ? e.message : 'Erro ao sincronizar' });
    }
  })().finally(() => { running = null; });
  return running;
}

/** Desliga só neste aparelho. Os dados daqui continuam aqui; os da nuvem continuam lá. */
export async function disconnectHere() {
  await db.kv.bulkDelete(['sync', 'syncBase']);
  setStatus({ kind: 'off' });
}

export async function restoreBeforeSync(): Promise<boolean> {
  const saved = (await db.kv.get('antesDeSincronizar'))?.v as { backup: unknown } | undefined;
  return !!saved;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let started = false;
const changeHandlers = new Set<() => void>();
export function onLocalChange(h: () => void) { changeHandlers.add(h); }

/** Liga a sincronização automática: ao abrir, ao voltar ao app, ao sair e alguns segundos depois de cada mudança. */
export function startAutoSync() {
  if (started) return;
  started = true;
  void getState().then((st) => { setStatus(st && SYNC_URL ? { kind: 'idle', lastAt: st.lastAt } : { kind: 'off' }); if (st) void syncNow(); });
  Dexie.on('storagemutated', (parts) => {
    if (applying) return;
    const touched = Object.keys(parts).some((k) => !k.includes('/kv/') && !k.endsWith('/kv'));
    if (!touched) return;
    changeHandlers.forEach((h) => h());
    clearTimeout(timer);
    timer = setTimeout(() => { void getState().then((st) => { if (st) void syncNow(); }); }, 8000);
  });
  document.addEventListener('visibilitychange', () => {
    void getState().then((st) => { if (st) void syncNow(); });
  });
  setInterval(() => { if (document.visibilityState === 'visible') void getState().then((st) => { if (st) void syncNow(); }); }, 3 * 60_000);
}
