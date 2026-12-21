import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, dayWord, logicalDate } from '../src/core/dates';
import { parseTimes, checkNum } from '../src/core/validate';
import { planFromTemplate, proposeRestart } from '../src/core/plan';
import { defaultTemplates } from '../src/core/templates';
import { isRetroactive } from '../src/core/report';
import { findConflicts } from '../src/ui/screens/Agenda';
import * as A from '../src/db/actions';
import { db } from '../src/db/db';
import { tsOf } from '../src/core/dates';

describe('validação', () => {
  it('horários', () => {
    expect(parseTimes('8:00, 20:00').times).toEqual(['08:00', '20:00']);
    expect(parseTimes('25:69').error).toMatch(/não é um horário válido/);
    expect(parseTimes('08:00 08:00').error).toMatch(/repetido/);
  });
  it('números', () => {
    expect(checkNum('-2', { min: 0 })).toBeTruthy();
    expect(checkNum(0, { min: 0, minExclusive: true })).toBeTruthy();
    expect(checkNum('abc')).toMatch(/número/);
    expect(checkNum(51, { max: 50 })).toBeTruthy();
    expect(checkNum('72,5', { min: 0 })).toBeUndefined();
  });
});

describe('datas', () => {
  it('nunca chama de amanhã um dia que não é amanhã', () => {
    expect(dayWord('2026-12-21', '2026-12-20')).toBe('amanhã');
    expect(dayWord('2026-12-24', '2026-12-20')).toBe('quinta, 24/12');
  });
});

describe('plantão e conflitos', () => {
  const t = defaultTemplates('08:00', '23:00');
  it('existem os modelos de trabalho e de dias diferentes', () => {
    const names = t.map((x) => x.name);
    for (const n of ['Plantão diurno 12 h', 'Plantão noturno 12 h', 'Plantão 24 h', 'Pós-plantão', 'Dia de procedimentos', 'Dia de descanso', 'Compromisso pela manhã']) expect(names).toContain(n);
  });
  it('comer durante o plantão não é conflito; nenhum modelo vem com conflito', () => {
    for (const tpl of t) {
      const p = planFromTemplate('2026-12-21', tpl);
      expect(findConflicts(p.blocks, 4), tpl.name).toEqual([]);
    }
  });
  it('conflito de verdade é apontado', () => {
    const p = planFromTemplate('2026-12-21', t[0]);
    const jantar = p.blocks.find((b) => b.title === 'Jantar')!;
    jantar.start = '21:20'; // cruza com Revisar amanhã (21:30)
    expect(findConflicts(p.blocks, 4).length).toBeGreaterThan(0);
  });
  it('recomeçar à noite não traz o banho da manhã de volta', () => {
    const p = planFromTemplate('2026-12-21', t[0]);
    const r = proposeRestart(p, tsOf('2026-12-21', '21:00'));
    expect(r.blocks.filter((b) => b.status === 'planned').map((b) => b.title).join()).not.toMatch(/Banho da manhã/);
  });
});

describe('consultar o passado não cria histórico', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await A.onboard({ wakeTime: '08:00', sleepTime: '23:00', meds: [] });
  });
  it('dia passado sem plano: prévia não é guardada nem conta', async () => {
    const past = addDays(logicalDate(Date.now()), -3);
    const p = await A.ensurePlan(past);
    expect(p.preview).toBe(true);
    expect(await db.plans.get(past)).toBeUndefined();
    expect(isRetroactive(p)).toBe(true);
  });
  it('registrar algo num dia passado guarda o plano', async () => {
    const past = addDays(logicalDate(Date.now()), -3);
    const p = await A.ensurePlan(past);
    await A.finishBlock(past, p.blocks[0].id);
    const saved = await db.plans.get(past);
    expect(saved?.preview).toBeUndefined();
  });
  it('hoje é guardado normalmente', async () => {
    const d = logicalDate(Date.now());
    await A.ensurePlan(d);
    expect(await db.plans.get(d)).toBeTruthy();
  });
  it('Acordei registra e desfaz', async () => {
    const u = await A.wokeUp();
    const d = logicalDate(Date.now());
    expect(await db.events.where('date').equals(d).filter((e) => e.type === 'wake' && !e.undone).count()).toBe(1);
    await u();
    expect(await db.events.where('date').equals(d).filter((e) => e.type === 'wake' && !e.undone).count()).toBe(0);
  });
});
