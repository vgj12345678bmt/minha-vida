import { describe, expect, it } from 'vitest';
import { dayMin, logicalDate, tsOf } from '../src/core/dates';
import { computeTimer } from '../src/core/timer';
import { defaultTemplates } from '../src/core/templates';
import { currentFocus, dueDose, planFromTemplate, proposeRestart } from '../src/core/plan';
import { alignment } from '../src/core/objectives';
import { buildIcs } from '../src/core/ics';
import type { AppEvent, Objective } from '../src/core/types';

const D = '2026-12-21';
const at = (hhmm: string) => tsOf(D, hhmm);

describe('dia lógico', () => {
  it('2h da manhã ainda pertence ao dia anterior', () => {
    expect(logicalDate(new Date(2026, 11, 22, 2, 0))).toBe('2026-12-21');
    expect(logicalDate(new Date(2026, 11, 22, 5, 0))).toBe('2026-12-22');
  });
  it('horários de madrugada ficam no fim do dia', () => {
    expect(dayMin('01:00')).toBe(25 * 60);
  });
});

describe('cronômetro por horários', () => {
  const ev = (type: AppEvent['type'], hhmm: string): AppEvent => ({ id: hhmm + type, ts: at(hhmm), date: D, type, blockId: 'b' });
  it('desconta pausas e não depende de app aberto', () => {
    const evs = [ev('start', '09:00'), ev('pause', '09:20'), ev('resume', '09:30'), ev('finish', '10:00')];
    const t = computeTimer(evs, 'b', at('12:00'));
    expect(t.activeMs).toBe(50 * 60000);
    expect(t.pauseMs).toBe(10 * 60000);
    expect(t.running).toBe(false);
  });
  it('em andamento conta até agora', () => {
    const t = computeTimer([ev('start', '09:00')], 'b', at('09:32'));
    expect(t.running).toBe(true);
    expect(t.activeMs).toBe(32 * 60000);
  });
  it('evento desfeito é ignorado', () => {
    const e = { ...ev('start', '09:00'), undone: true };
    expect(computeTimer([e], 'b', at('10:00')).activeMs).toBe(0);
  });
});

describe('plano e foco', () => {
  const [estudos] = defaultTemplates('08:00', '23:00');
  it('modelo começa pelo banho e termina no sono', () => {
    const p = planFromTemplate(D, estudos);
    expect(p.blocks[0].title).toMatch(/Banho/);
    expect(p.blocks.at(-1)?.category).toBe('sono');
  });
  it('mostra uma única atividade: o banho às 08:05', () => {
    const p = planFromTemplate(D, estudos);
    const f = currentFocus(p, at('08:05'));
    expect(f.kind).toBe('now');
    expect(f.block?.title).toMatch(/Banho/);
  });
  it('pouco atrasado vira "late" (ainda dá tempo)', () => {
    const p = planFromTemplate(D, estudos);
    const f = currentFocus(p, at('08:40'));
    expect(f.kind).toBe('late');
    expect(f.block?.title).toMatch(/Banho/);
  });
  it('muito atrasado não vira "agora": vai para Vamos retomar, sem sumir', () => {
    const p = planFromTemplate(D, estudos);
    const f = currentFocus(p, at('11:00'));
    expect(f.block?.title).not.toMatch(/Banho/);
    expect(f.missed.map((b) => b.title).join()).toMatch(/Banho/);
  });
  it('acabou de acordar tarde: o banho vem primeiro', () => {
    const p = planFromTemplate(D, estudos);
    const f = currentFocus(p, at('11:00'), 4, at('10:55'));
    expect(f.kind).toBe('now');
    expect(f.block?.title).toMatch(/Banho/);
    expect(f.after[0].title).toMatch(/Vestir/);
    expect(f.missed.map((b) => b.title).join()).not.toMatch(/Vestir/);
  });
  it('às 23h encerra o dia: nada da manhã, nem jantar', () => {
    const p = planFromTemplate(D, estudos);
    for (const t of ['22:45', '23:02']) {
      const f = currentFocus(p, at(t));
      expect(f.kind).toBe('night');
      expect(f.block?.title ?? '').not.toMatch(/Banho|Jantar|manhã/);
      expect(f.missed).toEqual([]);
    }
  });
  it('mostra as próximas 3 em "Depois"', () => {
    const p = planFromTemplate(D, estudos);
    const f = currentFocus(p, at('08:05'));
    expect(f.after).toHaveLength(3);
    expect(f.after[0].title).toMatch(/Vestir/);
  });
  it('Recomeçar: banho primeiro, sono intacto, nada empilhado depois do sono', () => {
    const p = planFromTemplate(D, estudos);
    const r = proposeRestart(p, at('16:00'));
    const open = r.blocks.filter((b) => b.status === 'planned' && b.category !== 'sono');
    expect(open[0].title).toMatch(/Banho/);
    expect(dayMin(open[0].start)).toBeGreaterThanOrEqual(16 * 60);
    const sleep = r.blocks.find((b) => b.category === 'sono')!;
    expect(sleep.start).toBe('23:00');
    for (const b of open) expect(dayMin(b.start) + b.duration).toBeLessThanOrEqual(23 * 60);
    expect(r.removed.length).toBeGreaterThan(0);
  });
});

describe('medicação', () => {
  const meds = [{ id: 'm1', name: 'A', times: ['08:00', '20:00'], active: true }];
  it('dose das 8h aparece a partir das 7h e some depois de tomada', () => {
    expect(dueDose(meds, [], D, at('06:30'))).toBeUndefined();
    expect(dueDose(meds, [], D, at('07:10'))?.time).toBe('08:00');
    const taken: AppEvent = { id: 'e', ts: at('08:01'), date: D, type: 'med', data: { medId: 'm1', time: '08:00' } };
    expect(dueDose(meds, [taken], D, at('09:00'))).toBeUndefined();
  });
});

describe('verificador de alinhamento', () => {
  it('50 aulas em 7 dias com 1 por dia fica em risco', () => {
    const created = new Date(2026, 11, 14).getTime();
    const o: Objective = { id: 'o', title: 'Curso', horizon: '1s', total: 50, done: 7, unit: 'aulas', deadline: '2026-12-27', state: 'active', createdAt: created };
    const a = alignment(o, '2026-12-21');
    expect(a.status).toBe('risco');
    expect(a.remaining).toBe(43);
  });
  it('sem prazo não inventa porcentagem', () => {
    const o: Objective = { id: 'o', title: 'X', horizon: '1m', state: 'active', createdAt: Date.now() };
    expect(alignment(o, D).status).toBe('sem-dados');
  });
});

describe('calendário', () => {
  it('gera alarmes discretos para âncoras', () => {
    const [estudos] = defaultTemplates('08:00', '23:00');
    const ics = buildIcs(planFromTemplate(D, estudos), '08:00');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('Acordar');
    expect(ics).not.toMatch(/feridas/i);
    expect(ics).toContain('DTSTART:20261221T080000');
  });
});
