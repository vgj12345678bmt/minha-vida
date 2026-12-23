import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { MinhaVidaDB, setDb, db } from '../src/db/db';
import * as A from '../src/db/actions';
import { exportAll, importAll, validateBackup } from '../src/db/backup';
import { computeTimer } from '../src/core/timer';

let n = 0;
beforeEach(async () => {
  setDb(new MinhaVidaDB('test-' + n++));
  await A.onboard({ wakeTime: '08:00', sleepTime: '23:00', meds: [{ name: 'Remédio', times: ['08:00'] }] });
  await db.settings.update('main', { dayMode: 'modelo' });
});

describe('ações', () => {
  it('começar outra atividade pausa a anterior (sem dupla contagem)', async () => {
    const date = '2026-12-21';
    const p = await A.ensurePlan(date);
    const [b1, b2] = p.blocks;
    await A.startBlock(date, b1.id, 1000);
    await A.startBlock(date, b2.id, 61000);
    const plan = await db.plans.get(date);
    expect(plan!.blocks.find((b) => b.id === b1.id)!.status).toBe('paused');
    expect(plan!.blocks.find((b) => b.id === b2.id)!.status).toBe('active');
    const evs = await db.events.toArray();
    expect(computeTimer(evs, b1.id, 121000).activeMs).toBe(60000);
  });
  it('desfazer restaura o estado', async () => {
    const date = '2026-12-21';
    const p = await A.ensurePlan(date);
    const undo = await A.startBlock(date, p.blocks[0].id);
    await undo();
    const plan = await db.plans.get(date);
    expect(plan!.blocks[0].status).toBe('planned');
    expect((await db.events.toArray()).every((e) => e.undone)).toBe(true);
  });
  it('pendência programada ocupa o bloco "Pendência do dia" e conclui junto', async () => {
    const item = await A.capture('Marcar dermatologista', 'pendencia', undefined, 'open');
    await A.scheduleItem(item.id, '2026-12-22');
    const plan = await A.ensurePlan('2026-12-22');
    const b = plan.blocks.find((x) => x.itemId === item.id)!;
    expect(b.title).toBe('Marcar dermatologista');
    expect(plan.blocks.filter((x) => x.itemId === item.id)).toHaveLength(1);
    await A.finishBlock('2026-12-22', b.id);
    expect((await db.items.get(item.id))!.state).toBe('done');
  });
  it('deixar para outro dia devolve a pendência ao banco', async () => {
    const item = await A.capture('Ligar para o salão', 'pendencia', undefined, 'open');
    await A.scheduleItem(item.id, '2026-12-22');
    const plan = await A.ensurePlan('2026-12-22');
    const b = plan.blocks.find((x) => x.itemId === item.id)!;
    await A.skipBlock('2026-12-22', b.id);
    expect((await db.items.get(item.id))!.state).toBe('open');
  });
  it('backup: exportar e importar preserva tudo', async () => {
    await A.ensurePlan('2026-12-21');
    await A.capture('ideia');
    const f = await exportAll();
    const json = JSON.parse(JSON.stringify(f));
    setDb(new MinhaVidaDB('restore-' + n++));
    await importAll(validateBackup(json));
    const g = await exportAll();
    expect(g.counts).toEqual(f.counts);
    expect(() => validateBackup({ app: 'outro' })).toThrow();
  });
});
