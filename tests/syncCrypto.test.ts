import { describe, expect, it } from 'vitest';
import { deriveKeys, open, seal } from '../src/sync/crypto';

describe('cifra da sincronização', () => {
  it('a mesma senha dá o mesmo token e abre o que trancou', async () => {
    const a = await deriveKeys('senha boa 123', 1000);
    const b = await deriveKeys('senha boa 123', 1000);
    expect(a).toEqual(b);
    expect(a.token).toMatch(/^[0-9a-f]{64}$/);
    const text = JSON.stringify({ x: 'ação', n: [1, 2, 3] });
    const s = await seal(text, a.keyRaw);
    expect(s).not.toContain('ação');
    expect(await open(s, b.keyRaw)).toBe(text);
  });
  it('outra senha não abre', async () => {
    const a = await deriveKeys('uma', 1000);
    const b = await deriveKeys('outra', 1000);
    expect(a.token).not.toBe(b.token);
    await expect(open(await seal('oi', a.keyRaw), b.keyRaw)).rejects.toThrow();
  });
});
