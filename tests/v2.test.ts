import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { MinhaVidaDB, setDb, db } from '../src/db/db';
import * as A from '../src/db/actions';
import * as M from '../src/db/modules';
import { snapshot, incomeGoal } from '../src/core/finance';
import type { FinAccount, FinBill, FinBucket, WorkLog } from '../src/core/types';

let n = 0;
beforeEach(async () => {
  setDb(new MinhaVidaDB('v2-' + n++));
  await A.onboard({ wakeTime: '08:00', sleepTime: '23:00', meds: [] });
});

describe('versão 2', () => {
  it('"Apertei sem querer" apaga o início e volta a pendente', async () => {
    const date = '2026-12-21';
    const p = await A.ensurePlan(date);
    const id = p.blocks[0].id;
    await A.startBlock(date, id);
    await A.cancelStart(date, id);
    const plan = await db.plans.get(date);
    expect(plan!.blocks.find((b) => b.id === id)!.status).toBe('planned');
    const live = (await db.events.toArray()).filter((e) => e.blockId === id && !e.undone);
    expect(live.length).toBe(0);
  });

  it('produto acabando cria a compra uma única vez', async () => {
    const { saved } = await M.put('products', { name: 'Hidratante', mode: 'level', level: 'cheio', restock: 'ok', updatedAt: Date.now() } as never);
    await M.setLevel(saved.id, 'acabando');
    await M.setLevel(saved.id, 'acabou');
    const buys = (await db.items.toArray()).filter((i) => i.title.includes('Hidratante'));
    expect(buys.length).toBe(1);
  });

  it('finanças: cada real conta uma vez; feito e não pago não é livre', () => {
    const month = '2026-12';
    const acc: FinAccount[] = [{ id: 'a', name: 'Conta', balance: 5000, updatedAt: 0, history: [] }];
    const buckets: FinBucket[] = [{ id: 'b', name: 'Viagem', kind: 'meta', reserved: 1000, monthly: 500, history: [] }];
    const bills: FinBill[] = [
      { id: 'c', name: 'Aluguel', amount: 2000, group: 'essencial', paidMonths: [], active: true },
      { id: 'd', name: 'Lazer', amount: 500, group: 'conforto', paidMonths: [month], active: true },
    ];
    const logs: WorkLog[] = [
      { id: 'w1', typeId: 't', name: 'Plantão', unitNet: 1500, qty: 1, date: '2026-12-05', status: 'realizado' } as WorkLog,
      { id: 'w2', typeId: 't', name: 'Plantão', unitNet: 1500, qty: 1, date: '2026-12-02', status: 'recebido', receivedAt: '2026-12-10' } as WorkLog,
    ];
    const s = snapshot(acc, buckets, bills, logs, month);
    expect(s.free).toBe(2000);
    expect(s.toReceive).toBe(1500);
    const g = incomeGoal('objetivos', bills, buckets, logs, month, 0);
    expect(g.needs).toBe(3000);
    expect(g.missing).toBe(1500);
    expect(g.pending).toBe(1500);
  });
});
