import { describe, expect, it } from 'vitest';
import { pushItems } from '../src/core/pushPlan';
import { tsOf } from '../src/core/dates';
import type { DayPlan } from '../src/core/types';

const plan = {
  date: '2026-12-21',
  blocks: [
    { id: 'b1', title: 'Academia', start: '10:00', duration: 60, status: 'planned', category: 'treino', kind: 'flex' },
    { id: 'b2', title: 'Feito já', start: '09:00', duration: 30, status: 'done', category: 'outro', kind: 'flex' },
    { id: 's', title: 'Dormir', start: '23:00', duration: 480, status: 'planned', category: 'sono', kind: 'anchor' },
  ],
} as unknown as DayPlan;

describe('avisos com o app fechado', () => {
  it('10 min antes de cada coisa e 45 min antes de dormir, só no futuro', () => {
    const now = tsOf('2026-12-21', '09:30', 4);
    const items = pushItems({ plans: [plan], now, dayStartHour: 4, sleepTime: '23:00', woke: true });
    expect(items.map((i) => i.title)).toEqual(['Daqui a 10 min: Academia', 'Daqui a 45 min você vai dormir']);
    expect(items[0].tag).not.toBe(items[1].tag);
    expect(items[0].at).toBe(tsOf('2026-12-21', '09:50', 4));
    expect(items[1].at).toBe(tsOf('2026-12-21', '22:15', 4));
  });
  it('nada do que já passou', () => {
    const now = tsOf('2026-12-21', '23:30', 4);
    expect(pushItems({ plans: [plan], now, dayStartHour: 4, sleepTime: '23:00', woke: true })).toEqual([]);
  });
});
