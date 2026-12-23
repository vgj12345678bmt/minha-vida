import { describe, expect, it } from 'vitest';
import { merge3, stableStringify } from '../src/core/syncMerge';

describe('merge3', () => {
  const base = { items: { a: { id: 'a', t: 1 }, b: { id: 'b', t: 1 }, c: { id: 'c', t: 1 } } };
  it('junta mudanças dos dois lados sem perder nada', () => {
    const local = { items: { a: { id: 'a', t: 2 }, b: { id: 'b', t: 1 }, c: { id: 'c', t: 1 }, n1: { id: 'n1' } } };
    const remote = { items: { a: { id: 'a', t: 1 }, b: { id: 'b', t: 3 }, c: { id: 'c', t: 1 }, n2: { id: 'n2' } } };
    const r = merge3(base, local, remote);
    expect(r.merged.items).toEqual({ a: { id: 'a', t: 2 }, b: { id: 'b', t: 3 }, c: { id: 'c', t: 1 }, n1: { id: 'n1' }, n2: { id: 'n2' } });
    expect(r.localPuts.items).toEqual([{ id: 'b', t: 3 }, { id: 'n2' }]);
    expect(r.remoteChanged).toBe(true);
  });
  it('apagar de um lado vale se o outro não mexeu', () => {
    const local = { items: { a: base.items.a, b: base.items.b } };
    const remote = { items: { ...base.items } };
    const r = merge3(base, local, remote);
    expect(Object.keys(r.merged.items)).toEqual(['a', 'b']);
    expect(r.localChanged).toBe(false);
    expect(r.remoteChanged).toBe(true);
    const r2 = merge3(base, remote, local);
    expect(r2.localDeletes.items).toEqual(['c']);
  });
  it('apagar nunca vence uma mudança', () => {
    const local = { items: { a: base.items.a, b: base.items.b } };
    const remote = { items: { ...base.items, c: { id: 'c', t: 9 } } };
    const r = merge3(base, local, remote);
    expect(r.merged.items.c).toEqual({ id: 'c', t: 9 });
  });
  it('os dois mudaram: fica o deste aparelho', () => {
    const r = merge3(base, { items: { ...base.items, a: { id: 'a', t: 5 } } }, { items: { ...base.items, a: { id: 'a', t: 6 } } });
    expect(r.merged.items.a).toEqual({ id: 'a', t: 5 });
  });
  it('ordem das chaves não conta como mudança', () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: 3 } })).toBe(stableStringify({ a: { c: 3, d: 2 }, b: 1 }));
    const r = merge3(base, { items: { ...base.items, a: { t: 1, id: 'a' } } }, base);
    expect(r.remoteChanged).toBe(false);
    expect(r.localChanged).toBe(false);
  });
});
