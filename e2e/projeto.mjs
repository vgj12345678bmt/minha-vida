// Projeto sem cronograma: só a meta (sem tarefas) liga o lembrete "N etapas" no Montar meu dia.
// Dados sintéticos; nenhum nome real.
import { chromium, devices } from 'playwright-core';
const URL = process.env.URL ?? 'http://localhost:4173/minha-vida/';
const shots = process.env.SHOTS ?? '/tmp/shots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const T0 = '2026-12-21T09:00:00-03:00';

function file(withTasks) {
  const items = [];
  let order = 0;
  const add = (p) => items.push({ title: `Tema ${p.id} — Pergunta?`, minutes: 30, kind: 'avulso', priority: 'essencial', order: ++order, date: '2026-12-21', ...p });
  for (let k = 1; k <= 2; k++) add({ id: `C1-0${k}`, kind: 'aula', course: 'Curso Um', seq: k, minutes: 25 });
  add({ id: 'AV-09', priority: 'complementar', minutes: 40 });
  if (withTasks) { add({ id: 'PP01', kind: 'projeto', step: 'planejar', title: 'Planejar A', minutes: 20 }); add({ id: 'PP02', kind: 'projeto', step: 'planejar', title: 'Planejar B', minutes: 20 }); }
  return { format: 'minha-vida-estudos', version: 1, generatedAt: withTasks ? '2026-12-26T00:00:00Z' : '2026-12-27T00:00:00Z', deadline: '2026-12-27', protected: [], goals: [{ key: 'r1', name: 'Meta de estudo' }, { key: 'projeto', name: 'Projeto X' }], courses: ['Curso Um'], groups: [], days: [], items };
}

async function run(name, ctxOpts) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const step = async (n, fn) => { try { await fn(); console.log('ok  ', name, n); } catch (e) { console.log('FAIL', name, n, '-', e.message.split('\n')[0]); errors.push(n); await page.screenshot({ path: `${shots}/proj-fail-${name}.png`, fullPage: true }); } };
  const tab = (t) => page.locator('.tabbar').getByRole('button', { name: t, exact: true });
  const imp = async (withTasks) => {
    await tab('Estudos').click();
    await page.locator('input[type=file][accept*=json]').first().setInputFiles({ name: 'plano.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file(withTasks))) });
    await page.waitForTimeout(600);
  };
  await page.clock.install({ time: new Date(T0) });
  await page.goto(URL);
  await page.getByRole('button', { name: 'Começar' }).click();
  await page.getByRole('button', { name: 'Levantei' }).click();
  await step('com tarefas do projeto: aba aparece', async () => {
    await imp(true);
    await page.locator('.seg').getByRole('button', { name: 'Projeto X', exact: true }).waitFor();
  });
  await step('dia montado com uma tarefa do projeto', async () => {
    await tab('Hoje').click();
    await page.getByRole('button', { name: 'Montar meu dia' }).first().click();
    const wz = page.locator('.wz');
    await wz.getByRole('button', { name: 'Não', exact: true }).click();
    await wz.getByRole('button', { name: 'Continuar' }).click();
    if (await wz.getByText('Projeto X · 2 etapas').count()) throw new Error('lembrete apareceu com cronograma');
    await wz.getByRole('button', { name: 'Continuar' }).click();
    await wz.locator('.opt', { hasText: 'Planejar A' }).first().click();
    await wz.getByRole('button', { name: 'Continuar' }).click();
    await wz.getByRole('button', { name: 'Continuar' }).click();
    await wz.getByRole('button', { name: 'Está pronto' }).click();
    await page.locator('.acw', { hasText: 'Planejar A' }).first().waitFor();
  });
  await step('plano novo sem tarefas: aba some, tarefa sai do dia sem erro', async () => {
    await imp(false);
    await page.locator('.seg').getByRole('button', { name: 'Cursos', exact: true }).waitFor();
    if (await page.locator('.seg').getByRole('button', { name: 'Projeto X' }).count()) throw new Error('aba do projeto ainda aparece');
    await tab('Hoje').click();
    await page.waitForTimeout(500);
    if (await page.locator('.acw', { hasText: 'Planejar A' }).count()) throw new Error('tarefa removida ficou no dia');
  });
  await step('Montar: lembrete com − e +, entra antes do complementar', async () => {
    await page.getByRole('button', { name: 'Acrescentar ou mudar o dia' }).first().click();
    const wz = page.locator('.wz');
    await wz.getByRole('button', { name: 'Não', exact: true }).click().catch(() => {});
    await wz.getByRole('button', { name: 'Continuar' }).click();
    await wz.getByText('Projeto X · 2 etapas').waitFor();
    await wz.getByRole('button', { name: 'Mais uma etapa' }).click();
    await wz.locator('.opt', { hasText: 'Projeto X · 3 etapas' }).click();
    await wz.getByRole('button', { name: 'Menos uma etapa' }).click();
    await wz.locator('.opt[aria-pressed=true]', { hasText: 'Projeto X · 2 etapas' }).waitFor();
    await wz.getByRole('button', { name: 'Continuar' }).click();
    await wz.locator('.opt', { hasText: 'Tema AV-09' }).first().click();
    await wz.getByRole('button', { name: 'Continuar' }).click();
    await wz.getByRole('button', { name: 'Continuar' }).click();
    await page.screenshot({ path: `${shots}/proj-${name}-revisao.png`, fullPage: true });
    await wz.getByRole('button', { name: 'Está pronto' }).click();
    await page.locator('.acw', { hasText: 'Projeto X · 2 etapas' }).first().waitFor();
  });
  await step('Objetivos e mapa sem o projeto', async () => {
    await tab('Objetivos').click();
    await page.waitForTimeout(400);
    const t = await page.locator('main').innerText();
    if (/Projeto X/.test(t) && /tarefas/.test(t)) throw new Error('bandeira do projeto sem tarefas');
  });
  await page.screenshot({ path: `${shots}/proj-${name}-hoje.png`, fullPage: true });
  await ctx.close();
}
await run('iphone', { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
console.log(errors.length ? `\nERROS: ${errors.join(' | ')}` : '\nSem erros.');
await browser.close();
process.exit(errors.length ? 1 : 0);
