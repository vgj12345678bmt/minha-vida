// Fluxo do plano de estudos com dados sintéticos (nada do plano real entra no repositório).
import { chromium, devices } from 'playwright-core';
const URL = process.env.URL ?? 'http://localhost:4173/minha-vida/';
const shots = process.env.SHOTS ?? '/tmp/shots';
const FILE = process.env.STUDY_FILE; // opcional: arquivo local para conferência visual, nunca versionado
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];

function synthetic() {
  const items = [];
  let order = 0;
  const add = (p) => items.push({ title: `Tema ${p.id} — Pergunta de exemplo?`, minutes: 30, kind: 'avulso', priority: 'essencial', order: ++order, ...p });
  for (let k = 1; k <= 3; k++) add({ id: `C1-0${k}`, date: '2026-12-21', kind: 'aula', course: 'Curso Um', seq: k, minutes: 25, pergunta: 'O que muda?' });
  add({ id: 'AV-01', date: '2026-12-21', group: 'Grupo A', cenario: 'Ambulatório', minutes: 20, topicos: ['Tópico 1', 'Tópico 2'] });
  add({ id: 'PX01', date: '2026-12-21', kind: 'projeto', step: 'executar', minutes: 15, title: '1A · Modelo', note: 'Conferir a entrega.' });
  add({ id: 'PP01', date: '2026-12-21', kind: 'projeto', step: 'planejar', minutes: 20, title: 'Planejar em Papéis', note: 'Planejar o primeiro papel. Conferir a parte A. Anotar o que falta.' });
  add({ id: 'PP02', date: '2026-12-22', kind: 'projeto', step: 'planejar', minutes: 20, title: 'Planejar em Papéis', note: 'Planejar o segundo papel. Revisar.' });
  add({ id: 'AV-02', date: '2026-12-21', group: 'Grupo B', priority: 'complementar' });
  add({ id: 'C1-04', date: '2026-12-22', kind: 'aula', course: 'Curso Um', seq: 4 });
  add({ id: 'C2-01', date: '2026-12-23', kind: 'aula', course: 'Curso Dois', seq: 1, priority: 'complementar' });
  add({ id: 'AV-03', date: '2026-12-24', group: 'Grupo A', minutes: 10 });
  return { format: 'minha-vida-estudos', version: 1, deadline: '2026-12-27', protected: ['2026-12-28', '2026-12-31'], goals: [{ key: 'a', name: 'Meta de estudo' }, { key: 'b', name: 'Projeto' }], courses: ['Curso Um', 'Curso Dois'], groups: ['Grupo A', 'Grupo B'], days: [{ date: '2026-12-25', holiday: 'Feriado' }], items };
}

async function run(name, ctxOpts, time) {
  const ctx = await browser.newContext(ctxOpts);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const step = async (n, fn) => { try { await fn(); console.log('ok  ', name, n); } catch (e) { console.log('FAIL', name, n, '-', e.message.split('\n')[0]); errors.push(n); await page.screenshot({ path: `${shots}/study-fail-${errors.length}.png` }).catch(() => {}); } };
  await page.clock.install({ time: new Date(time) });
  await page.goto(URL);
  await step('onboarding', async () => {
    await page.getByText('Que horas você quer acordar?').waitFor();
    await page.getByRole('button', { name: 'Começar' }).click();
    if (!FILE) await page.getByRole('button', { name: 'Levantei' }).click();
  });
  await step('importar o plano pelo arquivo', async () => {
    await page.getByRole('button', { name: 'Abrir o menu' }).click(); await page.locator('.drawer').getByRole('button', { name: /^Ver tudo em quadros/ }).click();
    await page.getByRole('button', { name: /Estudos/ }).first().click();
    await page.getByText('Importar meu plano').waitFor();
    const buf = FILE ? undefined : Buffer.from(JSON.stringify(synthetic()));
    await page.locator('input[type=file][accept*=json]').setInputFiles(FILE ? FILE : { name: 'plano.json', mimeType: 'application/json', buffer: buf });
    await page.getByText(/importados/).waitFor();
    await page.getByRole('button', { name: 'Copiar meu progresso' }).waitFor();
  });
  await page.screenshot({ path: `${shots}/${name}-estudos.png`, fullPage: true });
  if (!FILE) {
    await step('reimportar não duplica', async () => {
      await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'plano.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(synthetic())) });
      await page.getByText(/8 temas e 3 tarefas/).waitFor();
    });
    await step('filtros e classificação', async () => {
      await page.getByRole('button', { name: 'Avulsos', exact: true }).click();
      await page.getByText('Grupo A').first().click();
      await page.locator('.studyrow', { hasText: 'Tema AV-01' }).first().waitFor();
      await page.getByRole('button', { name: 'Dias', exact: true }).click();
      await page.getByText('Hoje').first().waitFor();
      await page.getByRole('button', { name: 'Cursos', exact: true }).click();
    });
  }
  await step('Hoje: a aula aparece dentro da atividade de agora, sem cartão repetido', async () => {
    await page.getByRole('button', { name: 'Hoje', exact: true }).click();
    await page.locator('.daylist .dl', { hasText: 'Tema C1-01' }).first().waitFor();
    if (await page.locator('.studyfocus').count()) throw new Error('cartão de estudo repetido na Hoje');
  });
  await step('Estudos mostra uma tarefa por vez', async () => {
    await page.getByRole('button', { name: 'Estudos', exact: true }).click();
    await page.locator('.courselist').first().waitFor();
  });
  await page.screenshot({ path: `${shots}/${name}-hoje.png`, fullPage: true });
  if (FILE) return ctx.close();
  await step('Parei aqui guarda o ponto', async () => {
    await page.locator('.studyfocus').getByRole('button', { name: 'Parei aqui' }).click();
    await page.getByRole('button', { name: 'Prática', exact: true }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await page.getByText(/Retomar de: Prática/).waitFor();
  });
  await step('Não fiz passa para a próxima, sem concluir', async () => {
    await page.locator('.studyfocus').getByRole('button', { name: 'Não fiz' }).click();
    await page.locator('.studyfocus h2', { hasText: 'Tema C1-02' }).waitFor();
  });
  await step('Feito + Desfazer', async () => {
    await page.locator('.studyfocus').getByRole('button', { name: 'Feito', exact: true }).click();
    await page.locator('.studyfocus h2', { hasText: 'Tema C1-03' }).waitFor();
    await page.locator('.toast').getByRole('button', { name: 'Desfazer' }).click();
    await page.locator('.studyfocus h2', { hasText: 'Tema C1-02' }).waitFor();
  });
  await step('Projeto: Enviei ao Codex sugere um avulso curto', async () => {
    await page.locator('.studyfocus').getByRole('button', { name: 'Feito', exact: true }).click();
    await page.locator('.studyfocus').getByRole('button', { name: 'Feito', exact: true }).click();
    await page.locator('.studyfocus').getByRole('button', { name: 'Feito', exact: true }).click();
    await page.locator('.studyfocus h2', { hasText: 'Codex 1A: Conferir a entrega' }).waitFor();
    await page.getByRole('button', { name: 'Enviei ao Codex' }).click();
    await page.getByText('Enquanto o Codex trabalha').waitFor();
  });
  await step('projeto: nome com assunto, passos marcáveis e horário', async () => {
    await page.getByRole('button', { name: /Ver o resto do dia/ }).click();
    await page.locator('.studyrow', { hasText: 'Papéis: Primeiro papel' }).click();
    await page.getByRole('button', { name: 'Conferir a parte A' }).click();
    await page.getByText(/Parcial · faltam 10 min/).waitFor();
    await page.locator('.sheet input[type=time]').fill('15:30');
    await page.getByText(/PP01 às 15:30/).waitFor();
    await page.getByRole('button', { name: 'Fechar', exact: true }).last().click();
    await page.getByRole('button', { name: /Recolher o resto do dia/ }).click();
  });
  await step('resto do dia recolhido e detalhe do tema', async () => {
    await page.getByRole('button', { name: /Ver o resto do dia/ }).click();
    await page.getByText('Complementares').first().waitFor();
    await page.locator('.studyrow', { hasText: 'Tema AV-02' }).click();
    await page.getByText('Prevista para 21/12').waitFor();
    await page.getByRole('button', { name: 'Fechar', exact: true }).last().click();
  });
  await step('dia seguinte: pendências continuam e Reorganizar remarca', async () => {
    await page.clock.runFor(24 * 3600 * 1000);
    await page.reload();
    await page.getByRole('button', { name: 'Hoje', exact: true }).click();
    await page.getByRole('button', { name: 'Levantei' }).click();
    await page.locator('.reorgbtn').click();
    await page.getByText(/tarefas que ficaram de dias anteriores/).waitFor();
    await page.getByRole('button', { name: /Deixar o resto para outros dias/ }).click();
    await page.getByText(/redistribuídas até o prazo/).first().waitFor();
    await page.getByRole('button', { name: 'Estudos', exact: true }).click();
    await page.locator('.courselist').first().waitFor();
  });
  await page.screenshot({ path: `${shots}/${name}-amanha.png`, fullPage: true });
  await step('mapa das metas em Objetivos', async () => {
    await page.getByRole('button', { name: 'Objetivos', exact: true }).click();
    await page.locator('.goallist').getByText('Meta de estudo').first().waitFor();
    await page.locator('.goallist').getByText(/temas/).first().waitFor();
    await page.locator('.goalscene').waitFor();
  });
  await page.screenshot({ path: `${shots}/${name}-mapa.png`, fullPage: true });
  await step('copiar meu progresso', async () => {
    await page.locator('.goallist').getByText('Meta de estudo').first().click();
    await page.getByRole('button', { name: 'Copiar meu progresso' }).click();
    await page.getByText(/Progresso copiado|Não consegui copiar/).waitFor();
  });
  await ctx.close();
}

const T0 = process.env.STUDY_TIME ?? '2026-12-21T09:05:00-04:00';
await run('iphone', { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }, T0);
await run('mac', { viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }, T0);
console.log(errors.length ? `\nERROS: ${errors.join(' | ')}` : '\nSem erros.');
await browser.close();
process.exit(errors.length ? 1 : 0);
