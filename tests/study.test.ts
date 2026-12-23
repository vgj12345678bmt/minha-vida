import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeDay, expectedBy, nextTask, progressOf, progressText, shortWhileWaiting, viableDays, type StudyFile, type StudyItem, type StudyMeta } from '../src/core/study';
import * as S from '../src/db/study';
import { db } from '../src/db/db';

// Dados sintéticos e neutros (nada do plano real entra no repositório).
function file(): StudyFile {
  const items: StudyFile['items'] = [];
  let order = 0;
  const add = (p: Partial<StudyFile['items'][number]> & { id: string; date: string }) => items.push({ title: 'Tema ' + p.id, minutes: 30, kind: 'avulso', priority: 'essencial', order: ++order, ...p } as StudyFile['items'][number]);
  add({ id: 'X01', date: '2030-01-01', kind: 'aula', course: 'Curso 1', seq: 1 });
  add({ id: 'X02', date: '2030-01-01', kind: 'aula', course: 'Curso 1', seq: 2 });
  add({ id: 'V01', date: '2030-01-01', group: 'Grupo A', minutes: 15 });
  add({ id: 'R01', date: '2030-01-01', kind: 'projeto', step: 'executar', minutes: 20 });
  add({ id: 'V02', date: '2030-01-01', priority: 'complementar', group: 'Grupo B' });
  add({ id: 'X03', date: '2030-01-02', kind: 'aula', course: 'Curso 1', seq: 3 });
  add({ id: 'Y01', date: '2030-01-03', kind: 'aula', course: 'Curso 2', seq: 1, priority: 'complementar' });
  add({ id: 'V03', date: '2030-01-04', group: 'Grupo A', minutes: 10 });
  return {
    format: 'minha-vida-estudos', version: 1, deadline: '2030-01-05', protected: ['2030-01-06', '2030-01-08'],
    goals: [{ key: 'a', name: 'Meta A' }], courses: ['Curso 1', 'Curso 2'], groups: ['Grupo A', 'Grupo B'],
    days: [{ date: '2030-01-03', holiday: 'Feriado' }], items,
  };
}
const meta = (f = file()): StudyMeta => ({ id: 'main', deadline: f.deadline, protected: f.protected, goals: f.goals, courses: f.courses, groups: f.groups, days: f.days, importedAt: 0, overloadMin: 60 });

beforeEach(async () => {
  await db.studyItems.clear();
  await db.studyMeta.clear();
});

describe('plano de estudos', () => {
  it('importa, valida e não duplica', async () => {
    const r = await S.importStudyFile(file());
    expect(r.count).toBe(8);
    expect(await db.studyItems.count()).toBe(8);
    const bad = file();
    bad.items.push({ ...bad.items[0] });
    await expect(S.importStudyFile(bad)).rejects.toThrow(/repetido/);
    await expect(S.importStudyFile({ foo: 1 })).rejects.toThrow(/não é um plano/);
  });

  it('reimportar preserva o progresso e as datas remarcadas', async () => {
    await S.importStudyFile(file());
    await S.markDone('X01');
    await S.moveTo('V01', '2030-01-04');
    await S.importStudyFile(file());
    expect((await db.studyItems.get('X01'))!.status).toBe('feito');
    const v = (await db.studyItems.get('V01'))!;
    expect(v.date).toBe('2030-01-04');
    expect(v.originalDate).toBe('2030-01-01');
  });

  it('ordem do dia: essencial, projeto, complementar; "não fiz" sai do destaque mas continua pendente', async () => {
    await S.importStudyFile(file());
    let all = await db.studyItems.toArray();
    expect(nextTask(all, '2030-01-01')!.id).toBe('X01');
    await S.notToday('X01', '2030-01-01');
    all = await db.studyItems.toArray();
    expect(nextTask(all, '2030-01-01')!.id).toBe('X02');
    expect((await db.studyItems.get('X01'))!.status).toBe('pendente');
    const day = all.filter((i) => i.date === '2030-01-01').map((i) => i.id);
    expect(day).toContain('V02');
  });

  it('nunca conclui sozinho; parei aqui guarda o ponto e o que falta; desfazer volta', async () => {
    await S.importStudyFile(file());
    const undo = await S.stoppedHere('X01', 'prática', 12);
    let x = (await db.studyItems.get('X01'))!;
    expect(x.status).toBe('parcial');
    expect(x.minutesLeft).toBe(12);
    expect(x.stoppedAt).toBe('prática');
    await undo();
    x = (await db.studyItems.get('X01'))!;
    expect(x.status).toBe('pendente');
  });

  it('dias viáveis pulam feriado e semana protegida', () => {
    expect(viableDays(meta(), '2030-01-01')).toEqual(['2030-01-01', '2030-01-02', '2030-01-04', '2030-01-05']);
  });

  it('fechar o dia: redistribui pendências uma vez, sem duplicar, mantendo a ordem das aulas e a data original', async () => {
    await S.importStudyFile(file());
    await S.markDone('V01');
    await S.stoppedHere('X01', 'questões', 10);
    const all = await db.studyItems.toArray();
    const r = closeDay(all, meta(), '2030-01-01', 1);
    expect(r.items.length).toBe(all.length);
    expect(new Set(r.items.map((i) => i.id)).size).toBe(all.length);
    const by = Object.fromEntries(r.items.map((i) => [i.id, i]));
    expect(by.V01.date).toBe('2030-01-01'); // feito fica onde está
    for (const id of ['X01', 'X02', 'R01', 'V02']) {
      expect(by[id].date > '2030-01-01').toBe(true);
      expect(by[id].originalDate).toBe('2030-01-01');
      expect(by[id].moves!.length).toBeGreaterThan(0);
      expect(by[id].date).not.toBe('2030-01-03'); // feriado
    }
    expect(by.X01.status).toBe('parcial'); // nada concluído automaticamente
    // ordem do curso: X01 <= X02 <= X03 <= Y01
    expect(by.X01.date <= by.X02.date && by.X02.date <= by.X03.date && by.X03.date <= by.Y01.date).toBe(true);
    expect(r.overloaded.length).toBeGreaterThan(0); // limite de 60 min no teste: avisa, não esconde
  });

  it('no prazo final, o que sobrou fica visível (não vai para a semana protegida)', async () => {
    await S.importStudyFile(file());
    const all = await db.studyItems.toArray();
    const r = closeDay(all, meta(), '2030-01-05', 1);
    expect(r.items.every((i) => i.date <= '2030-01-05')).toBe(true);
    expect(r.leftover.length).toBe(all.length);
  });

  it('fechar o dia pelo banco tem desfazer', async () => {
    await S.importStudyFile(file());
    const before = await db.studyItems.toArray();
    const { undo } = await S.closeStudyDay('2030-01-01');
    expect((await db.studyItems.get('X01'))!.date).not.toBe('2030-01-01');
    await undo();
    const after = await db.studyItems.toArray();
    expect(after.map((i) => i.date)).toEqual(before.map((i) => i.date));
  });

  it('progresso, esperado, sugestão enquanto o Codex trabalha e texto para copiar', async () => {
    await S.importStudyFile(file());
    await S.markDone('X01');
    const all = await db.studyItems.toArray();
    const st = all.filter((i) => i.kind === 'aula' || i.kind === 'avulso');
    expect(progressOf(st).done).toBe(1);
    expect(expectedBy(st, '2030-01-01')).toBeGreaterThan(0);
    expect(shortWhileWaiting(all, '2030-01-01')!.id).toBe('V01');
    const txt = progressText(all, meta(), '2030-01-01');
    expect(txt).toMatch(/ID \| data original/);
    expect(txt).toMatch(/X01 \| 01\/01 \| 01\/01 \| feito/);
  });

  it('mudar data à mão mantém a ordem das aulas', async () => {
    await S.importStudyFile(file());
    await S.moveTo('X02', '2030-01-04');
    expect((await db.studyItems.get('X03'))!.date).toBe('2030-01-04');
    const items: StudyItem[] = await db.studyItems.toArray();
    expect(items.find((i) => i.id === 'Y01')!.date >= '2030-01-04').toBe(true);
  });
});

describe('fechar o dia não empurra o curso inteiro', () => {
  it('aula pendente vai para um dia até a próxima aula, não para o fim do prazo', async () => {
    await S.importStudyFile(file());
    const all = await db.studyItems.toArray();
    const r = closeDay(all, meta(), '2030-01-01', 1);
    const by = Object.fromEntries(r.items.map((i) => [i.id, i]));
    expect(by.X01.date).toBe('2030-01-02'); // X03 está em 02/01
    expect(by.X02.date).toBe('2030-01-02');
    expect(by.X03.date).toBe('2030-01-02'); // não se mexe
    expect(by.Y01.date).toBe('2030-01-03');
  });
});

describe('nomes e passos das tarefas do projeto', () => {
  const base = { kind: 'projeto', priority: 'essencial', minutes: 30, order: 1, originalDate: '2030-01-01', date: '2030-01-01', status: 'pendente' } as const;
  it('tarefas com o mesmo nome ganham o assunto', async () => {
    const { taskTitle, subtasks, toggleSubtask } = await import('../src/core/study');
    const p = { ...base, id: 'Z1', step: 'planejar', title: 'Planejar em Área', note: 'Planejar item um. Conferir a parte A. Anotar o que falta.' } as StudyItem;
    expect(taskTitle(p)).toBe('Área: Item um');
    expect(subtasks(p)).toEqual(['Conferir a parte A', 'Anotar o que falta']);
    const r = { ...base, id: 'Z2', step: 'aplicar', title: 'Aplicar', note: 'Assunto • fazer um exemplo. Revisar.' } as StudyItem;
    expect(taskTitle(r)).toBe('Assunto: Fazer um exemplo');
    const t = { ...base, id: 'Z3', step: 'executar', title: '1A · Modelo', note: 'Enviar o pedido. Testar a volta.' } as StudyItem;
    expect(taskTitle(t)).toBe('Codex 1A: Enviar o pedido');
    const half = toggleSubtask(p, 'Conferir a parte A');
    expect(half.status).toBe('parcial');
    expect(half.minutesLeft).toBe(15);
    const all = toggleSubtask({ ...p, ...half }, 'Anotar o que falta');
    expect(all.status).toBe('parcial'); // nunca conclui sozinho
    const none = toggleSubtask({ ...p, ...half }, 'Conferir a parte A');
    expect(none.status).toBe('pendente');
  });
  it('horário ordena o dia', async () => {
    await S.importStudyFile(file());
    await S.setTime('V02', '08:00');
    const all = await db.studyItems.toArray();
    expect(nextTask(all, '2030-01-01')!.id).toBe('V02');
  });
});

import { blockedByCourseOrder, enforceCourseOrder } from '../src/core/study';
describe('ordem dos cursos', () => {
  const mk = (id: string, seq: number, date: string, status: 'pendente' | 'feito' = 'pendente', skippedOn?: string) =>
    ({ id, title: `T${seq}`, minutes: 25, kind: 'aula', priority: 'essencial', course: 'C', seq, order: seq, originalDate: date, date, status, skippedOn }) as never;
  it('aula 3 nunca fica antes da 1 e da 2 pendentes', () => {
    const items = [mk('a1', 1, '2026-12-24'), mk('a2', 2, '2026-12-24'), mk('a3', 3, '2026-12-23')];
    const ch = enforceCourseOrder(items) as { id: string; date: string }[];
    const d = Object.fromEntries(ch.map((i) => [i.id, i.date]));
    expect(d.a1).toBe('2026-12-23');
    expect(d.a3).toBe('2026-12-24');
  });
  it('se a anterior ficou para depois, a seguinte não aparece hoje', () => {
    const items = [mk('a1', 1, '2026-12-23', 'feito'), mk('a2', 2, '2026-12-23', 'pendente', '2026-12-23'), mk('a3', 3, '2026-12-23')];
    expect([...blockedByCourseOrder(items, '2026-12-23')]).toEqual(['a3']);
  });
});
describe('ordem dos cursos com aulas atrasadas', () => {
  const mk = (id: string, seq: number, date: string) =>
    ({ id, title: `T${seq}`, minutes: 25, kind: 'aula', priority: 'essencial', course: 'C', seq, order: seq, originalDate: date, date, status: 'pendente' }) as never;
  it('a aula atrasada mais antiga pega o lugar de hoje; a seguinte vai para trás', () => {
    const items = [mk('a1', 1, '2026-12-22'), mk('a2', 2, '2026-12-23'), mk('a3', 3, '2026-12-24')];
    const d = Object.fromEntries((enforceCourseOrder(items, '2026-12-23') as { id: string; date: string }[]).map((i) => [i.id, i.date]));
    expect(d.a1).toBe('2026-12-23');
    expect(d.a2).toBe('2026-12-24');
    expect(d.a3).toBe('2026-12-22');
    // e a aula 3 (atrasada) fica bloqueada até a 2 ser feita
    const after = items.map((i: { id: string }) => ({ ...(i as object), ...(d[i.id] ? { date: d[i.id] } : {}) })) as never[];
    expect([...blockedByCourseOrder(after, '2026-12-23')]).toEqual(['a3']);
  });
});

describe('nome curto do curso', () => {
  it('usa o nome do arquivo, ou um corte que mantém o número da aula', async () => {
    const { setCourseShort, shortCourse, taskTitle } = await import('../src/core/study');
    setCourseShort({});
    expect(shortCourse('Curso')).toBe('Curso');
    expect(shortCourse('Curso de exemplo grande')).toBe('Curso');
    expect(shortCourse('Cursoextremamentecomprido')).toBe('Cursoextr.');
    setCourseShort({ 'Curso de exemplo grande': 'CEG' });
    const it = { id: 'X1', kind: 'aula', course: 'Curso de exemplo grande', seq: 2, title: 'Nome — detalhe' } as never;
    expect(taskTitle(it)).toBe('CEG · Aula 2 · Nome');
    setCourseShort({});
  });
});

describe('laranjeira: o que apodrece', () => {
  it('só as do fim do dia, nos últimos 45 min de folga; caídas não contam', async () => {
    const { rotOf } = await import('../src/ui/components/OrangeTree');
    const L = (key: string, begin: number, duration: number, over = false) => ({ key, title: key, begin, planned: begin, duration, remaining: duration, running: false, late: false, over });
    const a = L('a', 600, 60), b = L('b', 660, 60), c = L('c', 720, 60, true);
    const jar = { layers: [a, b, c], current: a, doneCount: 0, enrolandoMs: 0, overrunMs: 0, atrasoMs: 0, free: -30, finishAt: 780, sleepAt: 750, nowMin: 600 } as never;
    const r = rotOf(jar);
    expect(r.get('a')).toBe(0); // agora nunca apodrece
    expect(r.get('b')).toBeCloseTo(1 - 30 / 45); // folga de 30 min até dormir
  });
});
