import { describe, expect, it } from 'vitest';
import { mergeStudy, outsidePlan, planStartPassed, taskTitle, type StudyItem, type StudyMeta } from '../src/core/study';

const base = { minutes: 10, priority: 'essencial' as const, order: 1 };
describe('checklist com vencimento', () => {
  it('feita que saiu do arquivo fica guardada fora do plano; pendente sai', () => {
    const existing = [
      { ...base, id: 'X-1', title: 'velha feita', kind: 'projeto', date: '2026-12-20', originalDate: '2026-12-20', status: 'feito', doneAt: 1 },
      { ...base, id: 'X-2', title: 'velha pendente', kind: 'projeto', date: '2026-12-20', originalDate: '2026-12-20', status: 'pendente' },
    ] as StudyItem[];
    const file = { format: 'minha-vida-estudos', version: 1, deadline: '2027-02-22', protected: [], goals: [], courses: [], groups: [], days: [], items: [{ ...base, id: 'P-1', title: 'nova', kind: 'projeto', date: '2026-12-27', due: '2026-12-31' }] };
    const m = mergeStudy(file as never, existing);
    expect(m.map((i) => i.id).sort()).toEqual(['P-1', 'X-1']);
    expect(m.find((i) => i.id === 'X-1')?.outOfPlan).toBe(true);
    expect(m.find((i) => i.id === 'P-1')?.due).toBe('2026-12-31');
  });
  it('itens com vencimento não pedem recomeçar o plano', () => {
    const items = [{ ...base, id: 'P-1', title: 'a', kind: 'projeto', date: '2026-12-20', originalDate: '2026-12-20', status: 'pendente', due: '2026-12-31' }] as StudyItem[];
    expect(planStartPassed(items, '2026-12-27')).toBeUndefined();
  });
  it('título da entrega', () => {
    expect(taskTitle({ ...base, id: 'P-1', title: 'Entrega', group: 'Grupo', kind: 'projeto', date: 'x', originalDate: 'x', status: 'pendente' } as StudyItem)).toMatch(/Entrega$/);
  });
});

describe('sem tempo previsto', () => {
  it('casos do cronograma curto e entregas do checklist ficam com 0 min', async () => {
    const { leftMin } = await import('../src/core/study');
    const caso = { ...base, id: 'C', title: 'Caso', kind: 'avulso', minutes: 40, noReflow: true, date: 'x', originalDate: 'x', status: 'pendente' } as StudyItem;
    const ent = { ...base, id: 'E', title: 'Entrega', group: 'G', kind: 'projeto', minutes: 10, date: 'x', originalDate: 'x', status: 'pendente' } as StudyItem;
    const aula = { ...base, id: 'A', title: 'Aula', kind: 'aula', minutes: 25, date: 'x', originalDate: 'x', status: 'pendente' } as StudyItem;
    expect([leftMin(caso), leftMin(ent), leftMin(aula)]).toEqual([0, 0, 25]);
  });
});

describe('plano atual protegido da sincronização', () => {
  it('tira o que não está no arquivo importado e guarda o que tem registro', () => {
    const it0 = (id: string, p: Partial<StudyItem> = {}) => ({ id, title: id, date: '2026-12-27', originalDate: '2026-12-27', minutes: 25, kind: 'aula', priority: 'essencial', order: 1, status: 'pendente', ...p } as StudyItem);
    const meta = { itemIds: ['N1'] } as StudyMeta;
    const r = outsidePlan(meta, [it0('N1'), it0('V1'), it0('V2', { status: 'feito', doneAt: 1 }), it0('V3', { outOfPlan: true })]);
    expect(r.drop).toEqual(['V1']);
    expect(r.store.map((i) => [i.id, i.outOfPlan])).toEqual([['V2', true]]);
    expect(outsidePlan(undefined, [it0('V1')])).toEqual({ store: [], drop: [] });
  });
});
