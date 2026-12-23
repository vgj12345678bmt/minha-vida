import { describe, expect, it } from 'vitest';
import { restartPlan, planStartPassed, type StudyItem } from '../src/core/study';

const meta = { deadline: '2027-01-10', protected: ['2027-01-20', '2027-01-25'] as [string, string], days: [{ date: '2026-12-25', holiday: 'Natal' }] } as never;
const mk = (n: number): StudyItem[] => Array.from({ length: n }, (_, k) => ({ id: 'X' + k, minutes: 30, date: '2026-12-22', originalDate: '2026-12-22', order: k, title: 't' + k, priority: 'essencial', kind: k % 3 ? 'aula' : 'avulso', course: 'C', seq: k, status: 'pendente' } as unknown as StudyItem));

describe('recomeçar o plano', () => {
  it('espalha tudo a partir da data, na ordem, sem feriado e sem cortar', () => {
    const r = restartPlan(mk(60), meta, '2026-12-23');
    expect(r).toHaveLength(60);
    expect(r.every((i) => i.date >= '2026-12-23' && i.date <= '2027-01-10' && i.date !== '2026-12-25')).toBe(true);
    for (let k = 1; k < r.length; k++) expect(r[k].date >= r[k - 1].date).toBe(true);
    const per = new Map<string, number>();
    for (const i of r) per.set(i.date, (per.get(i.date) ?? 0) + 1);
    expect(Math.max(...per.values()) - Math.min(...per.values())).toBeLessThanOrEqual(2);
    expect(r[0].date).toBe('2026-12-23');
  });
  it('só oferece recomeçar se nada foi marcado e o início já passou', () => {
    expect(planStartPassed(mk(3), '2026-12-23')).toBe('2026-12-22');
    expect(planStartPassed(mk(3), '2026-12-22')).toBe('2026-12-22');
    expect(planStartPassed(mk(3), '2026-12-21')).toBeUndefined();
    const m = mk(3); m[0] = { ...m[0], status: 'feito' };
    expect(planStartPassed(m, '2026-12-23')).toBeUndefined();
  });
});
