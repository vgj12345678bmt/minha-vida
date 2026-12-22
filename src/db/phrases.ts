// Frases: tirar, devolver, acrescentar as dela e lembrar quais já saíram nesta volta.
import type { Phrase, PhraseState } from '../core/phrases';
import { db } from './db';
import type { Undo } from './actions';

async function get(): Promise<PhraseState> {
  return (await db.settings.get('main'))?.phrases ?? {};
}
async function put(st: PhraseState) {
  const s = await db.settings.get('main');
  if (s) await db.settings.put({ ...s, phrases: st });
}
async function change(fn: (st: PhraseState) => PhraseState): Promise<Undo> {
  const before = await get();
  await put(fn(before));
  return () => put(before);
}

export async function markSeen(moment: string, seen: string[]): Promise<void> {
  const st = await get();
  await put({ ...st, seen: { ...(st.seen ?? {}), [moment]: seen } });
}

export function togglePhrase(id: string): Promise<Undo> {
  return change((st) => {
    const off = new Set(st.off ?? []);
    if (off.has(id)) off.delete(id);
    else off.add(id);
    return { ...st, off: [...off] };
  });
}

export function addMyPhrase(p: Omit<Phrase, 'id'>): Promise<Undo> {
  return change((st) => ({ ...st, mine: [...(st.mine ?? []), { ...p, id: 'm' + Date.now().toString(36), mine: true }] }));
}

export function removeMyPhrase(id: string): Promise<Undo> {
  return change((st) => ({ ...st, mine: (st.mine ?? []).filter((p) => p.id !== id) }));
}

/** Frases e destino vindos do arquivo privado: substitui as privadas antigas, mantém as que ela escreveu no app. */
export async function setPrivateExtras(frases: Phrase[] | undefined, hospital: string | undefined): Promise<void> {
  const s = await db.settings.get('main');
  if (!s) return;
  const st = s.phrases ?? {};
  const mine = frases ? [...(st.mine ?? []).filter((p) => !p.privada), ...frases.map((f) => ({ ...f, privada: true, mine: true }))] : st.mine;
  await db.settings.put({ ...s, hospital: hospital ?? s.hospital, phrases: { ...st, mine } });
}
