// Avisos com o app fechado (Web Push). Funciona no iPhone com o Farol na Tela de Início (iOS 16.4+).
// O servidor da conta dela guarda a lista de avisos e manda cada um na hora.
import { addDays, logicalDate } from '../core/dates';
import { computeJar } from '../core/jar';
import { pushItems, type PushItem } from '../core/pushPlan';
import { stableStringify } from '../core/syncMerge';
import { ensurePlan } from '../db/actions';
import { db } from '../db/db';
import { getState, onLocalChange, SYNC_URL } from './sync';

interface PushState { on: boolean; device: string; sent?: string; at?: number }

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
export function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export async function getPushState(): Promise<PushState | undefined> {
  return (await db.kv.get('push'))?.v as PushState | undefined;
}

function b64uToBytes(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function call(path: string, init: RequestInit = {}) {
  const st = await getState();
  if (!st || !SYNC_URL) throw new Error('Ligue a sincronização primeiro.');
  const r = await fetch(SYNC_URL + path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${st.token}` } });
  if (!r.ok) throw new Error('O servidor não respondeu.');
  return r.json();
}

/** Precisa ser chamado num toque (o iPhone só pergunta assim). */
export async function enablePush(): Promise<void> {
  if (!pushSupported()) throw new Error(isStandalone() ? 'Este aparelho não aceita avisos. Atualize o iOS.' : 'Abra o Farol pelo ícone da Tela de Início para ligar os avisos.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Os avisos foram recusados. Libere em Ajustes do iPhone › Notificações › Farol.');
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = (await call('/v1/vapid')) as { publicKey: string };
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(publicKey) as BufferSource });
  const old = await getPushState();
  const device = old?.device ?? `dev-${crypto.randomUUID().slice(0, 12)}`;
  await db.kv.put({ k: 'push', v: { on: true, device } satisfies PushState });
  await refreshPush(true);
}

export async function disablePush(): Promise<void> {
  const ps = await getPushState();
  if (ps) {
    try { await call(`/v1/push?device=${encodeURIComponent(ps.device)}`, { method: 'DELETE' }); } catch { /* sem internet: o servidor para sozinho quando a lista acabar */ }
    await db.kv.put({ k: 'push', v: { ...ps, on: false, sent: undefined } });
  }
  try { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); } catch { /* nada */ }
}

export async function currentItems(now = Date.now()): Promise<PushItem[]> {
  const settings = await db.settings.get('main');
  if (!settings) return [];
  const date = logicalDate(now, settings.dayStartHour);
  const plan = (await db.plans.get(date)) ?? (await ensurePlan(date, false));
  const tomorrow = await db.plans.get(addDays(date, 1));
  const events = await db.events.where('date').equals(date).toArray();
  const wake = events.find((e) => e.type === 'wake' && !e.undone);
  const jar = computeJar({ plan, events, doses: [], now, sleepTime: settings.sleepTime, dayStartHour: settings.dayStartHour, wakeTs: Math.max(wake?.ts ?? 0, ...events.filter((e) => e.type === 'seen' && !e.undone).map((e) => e.ts).sort((x, y) => x - y).slice(0, 1)) || undefined });
  return pushItems({ plans: tomorrow ? [plan, tomorrow] : [plan], now, dayStartHour: settings.dayStartHour, sleepTime: settings.sleepTime, jar, woke: !!wake });
}

let busy = false;
export async function refreshPush(force = false, extra: PushItem[] = []): Promise<number | undefined> {
  if (busy && !force) return;
  const ps = await getPushState();
  if (!ps?.on || !pushSupported()) return;
  busy = true;
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) { await db.kv.put({ k: 'push', v: { ...ps, on: false } }); return; }
    // Avisos avulsos (como o de teste) ficam guardados até a hora deles: senão a próxima
    // atualização automática da lista (por exemplo ao fechar o app) apagaria o aviso antes de ele sair.
    const now = Date.now();
    const kept = (((await db.kv.get('pushExtra'))?.v as PushItem[] | undefined) ?? []).filter((i) => i.at > now);
    const extras = [...kept, ...extra];
    if (extra.length || kept.length !== extras.length) await db.kv.put({ k: 'pushExtra', v: extras });
    const items = [...extras, ...(await currentItems(now))].sort((a, b) => a.at - b.at);
    const sig = stableStringify(items.map((i) => [Math.round(i.at / 1000), i.title, i.tag]));
    if (!force && sig === ps.sent && ps.at && Date.now() - ps.at < 6 * 3600_000) return items.length;
    await call('/v1/push', { method: 'PUT', body: JSON.stringify({ device: ps.device, subscription: sub.toJSON(), items }) });
    await db.kv.put({ k: 'push', v: { ...ps, sent: sig, at: Date.now() } });
    return items.length;
  } finally {
    busy = false;
  }
}

export async function testPush(): Promise<void> {
  await refreshPush(true, [{ at: Date.now() + 20_000, title: 'Teste do Farol', body: 'Se você está lendo isto, os avisos funcionam. 🌅', tag: `teste-${Date.now()}` }]);
}

let started = false;
export function startAutoPush() {
  if (started) return;
  started = true;
  let t: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(t); t = setTimeout(() => { void refreshPush().catch(() => {}); }, 4000); };
  onLocalChange(soon);
  document.addEventListener('visibilitychange', soon);
  setInterval(soon, 10 * 60_000);
  soon();
}
