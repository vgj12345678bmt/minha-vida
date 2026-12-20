// Teste de fumaça no Chrome com tela de iPhone: percorre os fluxos principais.
import { chromium, devices } from 'playwright-core';
const URL = process.env.URL ?? 'http://localhost:4173/minha-vida/';
const shots = process.env.SHOTS ?? '/tmp/shots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Cuiaba' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '-', e.message.split('\n')[0]); errors.push(name); } };
// fixa o relógio às 08:05 de uma segunda-feira
await page.clock.install({ time: new Date('2026-12-21T08:05:00-04:00') });
await page.goto(URL);
await step('onboarding', async () => {
  await page.getByText('Que horas você quer acordar?').waitFor();
  await page.getByRole('button', { name: '+ Adicionar medicação' }).click();
  await page.getByPlaceholder('Nome').fill('Remédio A');
  await page.getByPlaceholder('08:00, 20:00').fill('08:00');
  await page.getByRole('button', { name: 'Começar' }).click();
  await page.getByText('Banho da manhã').first().waitFor();
});
await page.screenshot({ path: `${shots}/1-hoje.png` });
await step('Tomei aparece e registra', async () => {
  await page.getByRole('button', { name: /Tomei/ }).click();
  await page.getByText(/Registrado: Remédio A/).waitFor();
});
await step('água: primeira vez pergunta o volume', async () => {
  await page.getByRole('button', { name: /^Água/ }).click();
  await page.getByRole('button', { name: '500 ml' }).click();
  await page.getByRole('button', { name: 'Salvar e registrar' }).click();
  await page.getByText(/\+500 ml/).first().waitFor();
});
await step('Comecei abre o Piloto', async () => {
  await page.getByRole('button', { name: 'Comecei' }).first().click();
  await page.getByText('Concentração').waitFor();
});
await page.clock.runFor(5 * 60 * 1000);
await step('Pausei e Voltei', async () => {
  await page.getByRole('button', { name: 'Pausei' }).click();
  await page.getByRole('button', { name: '10 min' }).click();
  await page.getByPlaceholder('Ex.: questão 14').fill('meio do banho');
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.getByRole('button', { name: 'Voltei' }).click();
  await page.getByText('Em andamento', { exact: false }).first().waitFor();
});
await page.screenshot({ path: `${shots}/2-piloto.png` });
await step('Concluí', async () => {
  await page.getByRole('button', { name: 'Concluí' }).click();
  await page.getByRole('button', { name: 'Fiz tudo' }).click();
});
await step('captura rápida', async () => {
  await page.getByRole('button', { name: /Capturar por voz ou texto/ }).click();
  await page.locator('textarea').fill('Comprar lentes de contato');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Guardado na caixa de entrada').waitFor();
});
await step('Percebi', async () => {
  await page.getByRole('button', { name: 'Hoje' }).click();
  await page.getByRole('button', { name: 'Percebi' }).click();
  await page.getByRole('button', { name: 'Estudo' }).click();
  await page.getByRole('button', { name: 'Voltar ao que eu fazia' }).click();
});
await step('Recomeçar meu dia às 16h', async () => {
  await page.clock.setFixedTime(new Date('2026-12-21T16:00:00-04:00'));
  await page.reload();
  await page.getByRole('button', { name: 'Preciso de ajuda' }).first().click();
  await page.getByRole('button', { name: 'Recomeçar meu dia' }).click();
  await page.getByRole('button', { name: 'Usar esta versão' }).click();
  await page.getByText('Dia reorganizado').waitFor();
});
await page.screenshot({ path: `${shots}/3-recomecar.png` });
await step('Agenda dia/semana/mês', async () => {
  await page.getByRole('button', { name: 'Agenda' }).click();
  await page.getByText('real ', { exact: false }).first().waitFor();
  await page.getByRole('button', { name: 'Semana' }).click();
  await page.getByRole('button', { name: 'Mês' }).click();
  await page.getByRole('button', { name: 'Dia', exact: true }).click();
});
await step('Revisão noturna', async () => {
  await page.clock.setFixedTime(new Date('2026-12-21T21:40:00-04:00'));
  await page.getByRole('button', { name: 'Hoje' }).click();
  await page.reload();
  await page.getByText('Seu amanhã está pronto para revisar').click();
  await page.getByText('Agenda de amanhã').waitFor();
  await page.screenshot({ path: `${shots}/4-revisao.png`, fullPage: true });
  await page.getByRole('button', { name: 'Está bom' }).click();
  await page.getByText('Amanhã está pronto').waitFor();
});
await step('Caixa de entrada e objetivos', async () => {
  await page.getByRole('button', { name: 'Minha Vida' }).click();
  await page.getByText('Caixa de entrada').click();
  await page.getByRole('button', { name: 'Compra' }).first().click();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await page.getByText('Objetivos').first().click();
  await page.getByRole('button', { name: '+ Novo objetivo' }).click();
  await page.getByPlaceholder(/Objetivo\. Ex/).fill('Curso de ATB');
  await page.getByRole('button', { name: 'Mais detalhes (opcional)' }).click();
  await page.getByPlaceholder('Quantidade total').fill('50');
  await page.getByPlaceholder('unidade (aulas)').fill('aulas');
  await page.locator('input[type=date]').fill('2026-12-27');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByText(/Ritmo necessário|No ritmo atual/).waitFor();
  await page.screenshot({ path: `${shots}/5-objetivos.png` });
});
await step('backup exporta arquivo', async () => {
  await page.getByRole('button', { name: 'Voltar' }).click();
  await page.getByText('Dados e backup').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Fazer backup agora' }).click()]);
  const path = await dl.path();
  const fs = await import('node:fs');
  const j = JSON.parse(fs.readFileSync(path, 'utf8'));
  if (j.app !== 'minha-vida' || !j.counts.events) throw new Error('backup vazio');
});
await step('dados sobrevivem a recarregar', async () => {
  await page.reload();
  await page.getByText('Último backup').waitFor();
});
console.log(errors.length ? `\nERROS: ${errors.join(' | ')}` : '\nSem erros.');
await browser.close();
process.exit(errors.length ? 1 : 0);
