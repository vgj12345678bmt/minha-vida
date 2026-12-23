import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { MinhaVidaDB, setDb, db } from '../src/db/db';
import * as A from '../src/db/actions';
import { actionOccursOn } from '../src/core/objplan';

let n = 0;
beforeEach(async () => {
  setDb(new MinhaVidaDB('v3-' + n++));
  await A.onboard({ wakeTime: '08:00', sleepTime: '23:00', meds: [] });
  await db.settings.update('main', { dayMode: 'modelo' });
});

describe('versão 3', () => {
  it('ação semanal cai só no dia certo (sábado por padrão)', () => {
    const a = { id: 'a', text: 'x', freq: 'semana' as const, time: '10:00', duration: 30 };
    expect(actionOccursOn(a, '2026-12-26')).toBe(true); // sábado
    expect(actionOccursOn(a, '2026-12-21')).toBe(false);
  });

  it('ação de objetivo entra na agenda uma vez, e sai quando apagada', async () => {
    const o = await A.saveObjective({ title: 'Me alimentar bem', horizon: '1m', actions: [{ id: 'act1', text: 'Escolher bem o prato', freq: 'dia', time: '12:00', duration: 10 }] });
    const p = await A.ensurePlan('2036-12-08');
    expect(p.blocks.filter((b) => b.actionId === 'act1').length).toBe(1);
    await A.syncObjectiveBlocks(o.id, '2036-12-08');
    expect((await db.plans.get('2036-12-08'))!.blocks.filter((b) => b.actionId === 'act1').length).toBe(1);
    await A.saveObjective({ ...o, actions: [] });
    await A.syncObjectiveBlocks(o.id, '2036-12-08');
    expect((await db.plans.get('2036-12-08'))!.blocks.some((b) => b.actionId === 'act1')).toBe(false);
  });

  it('Estou atrasada empurra o que não começou e não mexe em compromissos', async () => {
    const date = '2036-12-08';
    await A.ensurePlan(date);
    await A.saveAppt({ title: 'Consulta', date, start: '15:00', duration: 60, category: 'outro', source: { type: 'manual' } });
    const now = new Date('2036-12-08T09:00:00').getTime();
    const before = (await db.plans.get(date))!;
    const r = await A.runLate(date, 30, now);
    const after = (await db.plans.get(date))!;
    expect(r.moved).toBeGreaterThan(0);
    expect(after.blocks.find((b) => b.title === 'Consulta')!.start).toBe('15:00');
    const lunchB = before.blocks.find((b) => b.category === 'alimentacao' && b.start >= '12:00')!;
    const lunchA = after.blocks.find((b) => b.id === lunchB.id)!;
    expect(lunchA.start === lunchB.start).toBe(false);
    await r.undo();
    expect((await db.plans.get(date))!.blocks.find((b) => b.id === lunchB.id)!.start).toBe(lunchB.start);
  });
});
