import { describe, expect, it } from 'vitest';
import { parsePastedExpenses, parseMoneyBR } from '../src/core/pasteExpenses';

describe('colar gastos', () => {
  it('lê o formato e valores em reais', () => {
    expect(parseMoneyBR('R$ 1.234,56')).toBe(1234.56);
    expect(parseMoneyBR('32,9')).toBe(32.9);
    const r = parsePastedExpenses('FAROL-GASTOS\n12/12/2026; Almoço; 32,90\n13/12; Uber; R$ 18,50\nlixo', [], 2026);
    expect(r.items.map((i) => [i.date, i.what, i.amount])).toEqual([['2026-12-12', 'Almoço', 32.9], ['2026-12-13', 'Uber', 18.5]]);
    expect(r.errors).toEqual([4]);
  });
  it('marca o que já está registrado, sem esconder repetições novas', () => {
    const ex = [{ id: 'a', date: '2026-12-12', amount: 5, what: 'Café', createdAt: 0 }];
    const r = parsePastedExpenses('12/12/2026; Café; 5,00\n12/12/2026; Café; 5,00', ex, 2026);
    expect(r.items.map((i) => i.dup)).toEqual([true, false]);
  });
});
