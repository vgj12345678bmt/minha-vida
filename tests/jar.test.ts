import { describe, expect, it } from 'vitest';
import { computeJar } from '../src/core/jar';
import type { DayPlan, PlanBlock } from '../src/core/types';

const at = (hhmm: string) => new Date(`2026-12-22T${hhmm}:00`).getTime();
const blk = (id: string, start: string, duration: number, extra: Partial<PlanBlock> = {}): PlanBlock => ({ id, title: id, start, duration, category: 'estudo', kind: 'flex', status: 'planned', ...extra } as PlanBlock);
const plan = (blocks: PlanBlock[]): DayPlan => ({ date: '2026-12-22', templateId: 't', templateName: 't', blocks, reviewed: false, adjusted: false, essentialMode: false, createdAt: 0 });

describe('pote do tempo', () => {
  it('conta o Enrolando desde o horário previsto e empurra o resto', () => {
    const j = computeJar({ plan: plan([blk('a', '09:30', 50), blk('b', '10:20', 10)]), events: [], doses: [], now: at('09:32'), sleepTime: '23:00', dayStartHour: 4 });
    expect(j.current?.key).toBe('a');
    expect(Math.round(j.enrolandoMs / 1000)).toBe(120);
    const b = j.layers.find((l) => l.key === 'b')!;
    expect(b.begin).toBe(9 * 60 + 32 + 50);
    expect(b.late).toBe(false);
  });
  it('conta a partir do fim da anterior quando ela acabou depois do previsto', () => {
    const ev = [{ id: '1', ts: at('09:40'), date: '2026-12-22', type: 'finish' as const, blockId: 'x' }];
    const j = computeJar({ plan: plan([blk('x', '09:00', 30, { status: 'done' }), blk('a', '09:30', 50)]), events: ev, doses: [], now: at('09:45'), sleepTime: '23:00', dayStartHour: 4 });
    expect(Math.round(j.enrolandoMs / 60000)).toBe(5);
    expect(j.doneCount).toBe(1);
  });
  it('remédio nunca muda de horário', () => {
    const j = computeJar({ plan: plan([blk('a', '09:00', 120)]), events: [], doses: [{ time: '10:00', names: ['X'] }], now: at('10:30'), sleepTime: '23:00', dayStartHour: 4 });
    const d = j.layers.find((l) => l.dose)!;
    expect(d.begin).toBe(600);
    expect(d.late).toBe(false);
  });
  it('em andamento mostra o que falta e para de contar Enrolando', () => {
    const ev = [{ id: '1', ts: at('09:40'), date: '2026-12-22', type: 'start' as const, blockId: 'a' }];
    const j = computeJar({ plan: plan([blk('a', '09:30', 50, { status: 'active' })]), events: ev, doses: [], now: at('10:00'), sleepTime: '23:00', dayStartHour: 4 });
    expect(j.current?.running).toBe(true);
    expect(j.current?.remaining).toBe(30);
    expect(j.enrolandoMs).toBe(0);
  });
  it('marca o que passa da hora de dormir', () => {
    const j = computeJar({ plan: plan([blk('a', '22:00', 120)]), events: [], doses: [], now: at('22:30'), sleepTime: '23:00', dayStartHour: 4 });
    expect(j.layers[0].over).toBe(true);
    expect(j.free).toBeLessThan(0);
  });
});

describe('pote do tempo: levantar', () => {
  it('não conta Enrolando antes de ela levantar', () => {
    const j = computeJar({ plan: plan([blk('a', '08:00', 25)]), events: [], doses: [], now: at('21:55'), sleepTime: '23:00', dayStartHour: 4, wakeTs: at('21:50') });
    expect(Math.round(j.enrolandoMs / 60000)).toBe(5);
  });
});

describe('passou do previsto e tempo de atraso', () => {
  const E = (id: string, hhmm: string, type: 'start' | 'finish', blockId: string) => ({ id, ts: at(hhmm), date: '2026-12-22', type, blockId });
  it('atividade em andamento que passou do previsto entra no atraso', () => {
    const ev = [E('1', '08:00', 'start', 'banho')];
    const j = computeJar({ plan: plan([blk('banho', '08:00', 25, { status: 'active' }), blk('b', '09:00', 30)]), events: ev, doses: [], now: at('08:40'), sleepTime: '23:00', dayStartHour: 4 });
    expect(Math.round(j.overrunMs / 60000)).toBe(15);
    expect(Math.round(j.atrasoMs / 60000)).toBe(15);
  });
  it('soma o que as feitas passaram do previsto com o Enrolando de agora', () => {
    const ev = [E('1', '08:00', 'start', 'banho'), E('2', '08:35', 'finish', 'banho')];
    const j = computeJar({ plan: plan([blk('banho', '08:00', 25, { status: 'done' }), blk('b', '08:30', 30)]), events: ev, doses: [], now: at('08:45'), sleepTime: '23:00', dayStartHour: 4 });
    expect(Math.round(j.enrolandoMs / 60000)).toBe(10);
    expect(Math.round(j.atrasoMs / 60000)).toBe(20);
  });
});

describe('atraso guarda o Enrolando que já passou', () => {
  it('começar 12 min depois do previsto continua contando no atraso', () => {
    const ev = [{ id: '1', ts: at('09:12'), date: '2026-12-22', type: 'start' as const, blockId: 'banho' }];
    const j = computeJar({ plan: plan([blk('banho', '09:00', 25, { status: 'active' })]), events: ev, doses: [], now: at('09:20'), sleepTime: '23:00', dayStartHour: 4 });
    expect(Math.round(j.atrasoMs / 60000)).toBe(12);
  });
});
