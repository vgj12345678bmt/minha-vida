// Junta três versões dos dados (a última sincronizada, a deste aparelho e a da nuvem),
// registro por registro. Nunca perde algo que só um dos lados mudou.
// Se os dois mudaram o mesmo registro, fica o deste aparelho.
// Se um lado apagou e o outro mudou, o registro fica (apagar nunca vence uma mudança).

export type Snapshot = Record<string, Record<string, unknown>>; // tabela -> chave -> registro

export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(',')}}`;
}

export interface MergeResult {
  merged: Snapshot;
  /** O que mudar neste aparelho para ficar igual ao resultado. */
  localPuts: Record<string, unknown[]>;
  localDeletes: Record<string, string[]>;
  /** Se o resultado é diferente do que está na nuvem (precisa enviar). */
  remoteChanged: boolean;
  localChanged: boolean;
}

export function merge3(base: Snapshot, local: Snapshot, remote: Snapshot): MergeResult {
  const merged: Snapshot = {};
  const localPuts: Record<string, unknown[]> = {};
  const localDeletes: Record<string, string[]> = {};
  let remoteChanged = false;
  let localChanged = false;
  const tables = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  for (const t of tables) {
    const B = base[t] ?? {}, L = local[t] ?? {}, R = remote[t] ?? {};
    const out: Record<string, unknown> = {};
    const keys = new Set([...Object.keys(B), ...Object.keys(L), ...Object.keys(R)]);
    for (const k of keys) {
      const b = k in B ? stableStringify(B[k]) : undefined;
      const l = k in L ? stableStringify(L[k]) : undefined;
      const r = k in R ? stableStringify(R[k]) : undefined;
      let pick: 'l' | 'r';
      if (l === r) pick = 'l';
      else if (l === b) pick = 'r'; // só a nuvem mudou (ou apagou)
      else if (r === b) pick = 'l'; // só este aparelho mudou (ou apagou)
      else if (l === undefined) pick = 'r'; // apagou aqui, mudou lá: fica
      else pick = 'l'; // os dois mudaram: fica o deste aparelho
      const val = pick === 'l' ? L[k] : R[k];
      const vs = pick === 'l' ? l : r;
      if (vs !== undefined) out[k] = val;
      if (vs !== l) {
        localChanged = true;
        if (vs === undefined) (localDeletes[t] ??= []).push(k);
        else (localPuts[t] ??= []).push(val);
      }
      if (vs !== r) remoteChanged = true;
    }
    merged[t] = out;
  }
  return { merged, localPuts, localDeletes, remoteChanged, localChanged };
}

export function isEmptySnapshot(s: Snapshot): boolean {
  return Object.values(s).every((t) => Object.keys(t).length === 0);
}
