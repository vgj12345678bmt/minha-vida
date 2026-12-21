// Teste de fumaça no Chrome com tela de iPhone: percorre os fluxos principais.
import { chromium, devices } from 'playwright-core';
const URL = process.env.URL ?? 'http://localhost:4173/minha-vida/';
const shots = process.env.SHOTS ?? '/tmp/shots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '-', e.message.split('\n')[0]); errors.push(name); await page.screenshot({ path: `${shots}/fail-${errors.length}.png` }).catch(() => {}); } };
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
await page.screenshot({ path: `${shots}/1-hoje.png` });
await step('Comecei por engano: Desfazer no aviso', async () => {
  await page.getByRole('button', { name: 'Comecei' }).first().click();
  await page.getByText('Fazendo agora').first().waitFor();
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await page.getByRole('button', { name: 'Comecei' }).first().waitFor();
});
await step('Comecei vira Fazendo agora', async () => {
  await page.getByRole('button', { name: 'Comecei' }).first().click();
  await page.getByText('Fazendo agora').first().waitFor();
});
await page.clock.runFor(5 * 60 * 1000);
await step('Pausar e Voltei', async () => {
  await page.getByRole('button', { name: 'Pausar' }).click();
  await page.getByRole('button', { name: '10 min' }).click();
  await page.getByPlaceholder('Ex.: questão 14').fill('meio do banho');
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.getByRole('button', { name: 'Voltei' }).click();
  await page.getByText('Fazendo agora').first().waitFor();
});
await page.screenshot({ path: `${shots}/2-piloto.png` });
await step('Concluí', async () => {
  await page.getByRole('button', { name: 'Concluí' }).first().click();
  await page.getByRole('button', { name: 'Fiz tudo' }).click();
});
await step('captura rápida', async () => {
  await page.getByRole('button', { name: 'Hoje', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar pensamento ou registro' }).click();
  await page.locator('textarea').fill('Comprar lentes de contato');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByText('Guardado na caixa de entrada').waitFor();
});
await step('Preciso de ajuda › pele', async () => {
  await page.getByRole('button', { name: 'Preciso de ajuda' }).first().click();
  await page.getByRole('button', { name: 'Estou mexendo na pele' }).click();
  await page.getByRole('button', { name: 'Estudo' }).click();
  await page.getByRole('button', { name: 'Voltar ao que eu fazia' }).click();
});
await step('desafios do dia aparecem e trocam', async () => {
  await page.getByRole('button', { name: 'Semana', exact: true }).click();
  await page.getByText('Desafios do dia').waitFor();
  await page.getByRole('button', { name: 'Trocar', exact: true }).first().click();
  await page.getByText('Desafio trocado').waitFor();
});
await page.screenshot({ path: `${shots}/1b-hoje-full.png`, fullPage: true });
await step('Recomeçar meu dia às 16h', async () => {
  await page.clock.setFixedTime(new Date('2026-12-21T16:00:00-04:00'));
  await page.reload();
  await page.getByRole('button', { name: 'Hoje', exact: true }).click();
  await page.getByRole('button', { name: 'Preciso de ajuda' }).first().click();
  await page.getByRole('button', { name: 'Recomeçar meu dia' }).click();
  await page.getByRole('button', { name: 'Usar esta versão' }).click();
  await page.getByText('Dia reorganizado').waitFor();
});
await page.screenshot({ path: `${shots}/3-recomecar.png` });
await step('Semana: linha do dia, Estou atrasada, compromisso com cadeado', async () => {
  await page.getByRole('button', { name: 'Semana', exact: true }).click();
  await page.locator('.dayline .blk').first().waitFor();
  await page.screenshot({ path: `${shots}/6-semana.png`, fullPage: true });
  await page.getByRole('button', { name: 'Estou atrasada' }).click();
  await page.getByRole('button', { name: '15 min' }).click();
  await page.getByText(/Dia empurrado 15 min/).waitFor();
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await page.getByRole('button', { name: '+ Adicionar neste dia' }).click();
  await page.getByPlaceholder(/O quê/).fill('Consulta dermatologista');
  await page.getByText('Compromisso com hora marcada').click();
  await page.locator('.stepper button').last().click();
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.getByText('Arrumar-se e sair · Consulta dermatologista').waitFor();
  await page.getByRole('button', { name: /^\d\d:\d\d Consulta dermatologista, horário fixo$/ }).waitFor();
  await page.getByRole('button', { name: 'Ver mês' }).click();
  await page.getByRole('button', { name: 'Ver semana' }).click();
});
await step('Revisão noturna', async () => {
  await page.clock.setFixedTime(new Date('2026-12-21T21:40:00-04:00'));
  await page.getByRole('button', { name: 'Hoje', exact: true }).click();
  await page.reload();
  await page.getByText('Seu amanhã já está montado').click();
  await page.getByText('Agenda de amanhã').waitFor();
  await page.screenshot({ path: `${shots}/4-revisao.png`, fullPage: true });
  await page.getByRole('button', { name: 'Está bom' }).click();
  await page.getByText('Amanhã está pronto').waitFor();
});
await step('Objetivos: centro + todo dia / toda semana → agenda', async () => {
  await page.getByRole('button', { name: 'Objetivos', exact: true }).click();
  await page.getByRole('button', { name: 'Criar meu primeiro objetivo' }).click();
  await page.getByPlaceholder(/Objetivo\. Ex/).fill('Me alimentar bem');
  await page.getByRole('button', { name: '1 mês' }).click();
  await page.locator('.sheet').getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('button', { name: 'Todo dia +' }).click();
  await page.getByPlaceholder(/Escolher bem/).fill('Escolher bem meu prato no almoço');
  await page.getByRole('button', { name: 'Salvar e colocar na agenda' }).click();
  await page.getByText('Ação colocada na agenda').waitFor();
  await page.getByRole('button', { name: 'Toda semana +' }).click();
  await page.getByPlaceholder(/Escolher bem/).fill('Comprar comida ou encomendar marmitas');
  await page.getByRole('button', { name: 'Salvar e colocar na agenda' }).click();
  await page.getByText('Ação colocada na agenda').waitFor();
  await page.screenshot({ path: `${shots}/5b-mapa.png`, fullPage: true });
  await page.getByRole('button', { name: 'Semana', exact: true }).click();
  await page.getByText('Escolher bem meu prato no almoço').first().waitFor();
  await page.getByText('Esta semana pelos seus objetivos').waitFor();
});
await step('Objetivo com números: verificador de alinhamento', async () => {
  await page.getByRole('button', { name: 'Objetivos', exact: true }).click();
  await page.getByRole('button', { name: '+ Novo' }).click();
  await page.getByPlaceholder(/Objetivo\. Ex/).fill('Curso de ATB');
  await page.getByRole('button', { name: '1 semana' }).click();
  await page.getByRole('button', { name: /Mais detalhes/ }).click();
  await page.getByLabel('Quantidade total').fill('50');
  await page.getByLabel('Unidade', { exact: true }).fill('aulas');
  await page.getByLabel('Já feito').fill('0');
  await page.getByLabel('Prazo').fill('2026-12-27');
  await page.getByLabel('Minutos por unidade').fill('30');
  await page.getByLabel('Horas por semana reservadas').fill('7');
  await page.locator('.sheet').getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('button', { name: 'Detalhes e progresso' }).click();
  await page.getByText(/O plano não cabe/).waitFor();
  await page.screenshot({ path: `${shots}/5-objetivo.png` });
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('button', { name: 'Mais', exact: true }).click();
  await page.screenshot({ path: `${shots}/7-mais.png` });
});
await step('Finanças: conta, tipo de plantão, meta do mês, compra consciente', async () => {
  await page.getByText('Dinheiro').click();
  await page.getByRole('button', { name: '+ Conta' }).first().click();
  await page.getByPlaceholder(/Nome \(ex\.: Conta corrente\)/).fill('Conta corrente');
  await page.getByLabel('Saldo atual').fill('3000');
  await page.locator('.sheet').getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByText('R$ 3.000').first().waitFor();
  await page.getByRole('button', { name: 'Renda' }).click();
  await page.getByRole('button', { name: '+ Tipo' }).click();
  await page.getByPlaceholder(/Plantão 12 h/).fill('Plantão 12 h');
  await page.getByLabel('Valor líquido habitual').fill('1200');
  await page.getByLabel('Duração (horas)').fill('12');
  await page.locator('.sheet').getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('button', { name: /Plantão 12 h/ }).first().click();
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await page.getByText('Registrado').first().waitFor();
  await page.screenshot({ path: `${shots}/8-renda.png`, fullPage: true });
  await page.getByRole('button', { name: 'Compras' }).click();
  await page.getByRole('button', { name: 'Quero comprar algo' }).click();
  await page.getByPlaceholder('O quê?').fill('Bolsa');
  await page.getByLabel('Valor').fill('500');
  await page.getByText('Livre depois da compra').waitFor();
  await page.screenshot({ path: `${shots}/9-compra.png`, fullPage: true });
  await page.getByRole('button', { name: 'Esperar 7 dias' }).click();
});
await step('Estoque: acabando cria compra uma vez', async () => {
  await page.getByRole('button', { name: 'Voltar' }).click();
  await page.getByText('Remédios e estoque').click();
  await page.getByRole('button', { name: 'Produtos' }).click();
  await page.getByRole('button', { name: '+ Produto' }).click();
  await page.getByPlaceholder(/Protetor solar/).fill('Hidratante');
  await page.locator('.sheet').getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('button', { name: 'Acabando' }).click();
  await page.getByText('Entrou na lista de compras').waitFor();
  await page.getByRole('button', { name: 'Acabou' }).click();
  await page.getByText('Precisa comprar').waitFor();
});
await step('Autocuidado: ciclo da sobrancelha', async () => {
  await page.getByRole('button', { name: 'Voltar' }).click();
  await page.getByText('Autocuidado').first().click();
  await page.getByRole('button', { name: 'Agendamentos' }).click();
  await page.getByRole('button', { name: '+ Sobrancelha' }).click();
  await page.locator('.sheet').getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('button', { name: /^Sobrancelha/ }).click();
  await page.getByRole('button', { name: 'Colocar na agenda' }).click();
  await page.getByText('Na agenda').waitFor();
});
await step('backup exporta arquivo', async () => {
  await page.getByRole('button', { name: 'Voltar' }).click();
  await page.getByRole('button', { name: /^Ajustes/ }).click();
  await page.getByRole('button', { name: 'Tempo real' }).waitFor();
  await page.screenshot({ path: `${shots}/10-tempo.png`, fullPage: true });
  await page.getByRole('button', { name: 'Dados e backup' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Fazer backup agora' }).click()]);
  const path = await dl.path();
  const fs = await import('node:fs');
  const j = JSON.parse(fs.readFileSync(path, 'utf8'));
  if (j.app !== 'minha-vida' || !j.counts.events || !j.counts.workLogs || !j.counts.objectives) throw new Error('backup incompleto');
});
await step('dados sobrevivem a recarregar', async () => {
  await page.reload();
  await page.getByText('Último backup').waitFor();
});
// Mac: mesma conta, tela larga
await step('layout de Mac', async () => {
  const mac = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const p2 = await mac.newPage();
  await p2.clock.install({ time: new Date('2026-12-21T09:05:00-04:00') });
  await p2.goto(URL);
  await p2.getByText('Que horas você quer acordar?').waitFor();
  await p2.getByRole('button', { name: 'Começar' }).click();
  await p2.getByText('Banho da manhã').first().waitFor();
  await p2.screenshot({ path: `${shots}/mac-hoje.png` });
  await p2.getByRole('button', { name: 'Semana', exact: true }).click();
  const blk = p2.locator('.dayline .blk:not(.done)').nth(3);
  const box = await blk.boundingBox();
  await p2.mouse.move(box.x + 60, box.y + 8);
  await p2.mouse.down();
  await p2.mouse.move(box.x + 60, box.y + 40, { steps: 4 });
  await p2.mouse.move(box.x + 60, box.y + 74, { steps: 4 });
  await p2.mouse.up();
  await p2.getByText(/Movido para/).waitFor();
  await p2.screenshot({ path: `${shots}/mac-semana.png` });
  await p2.getByRole('button', { name: 'Mais', exact: true }).click();
  await p2.screenshot({ path: `${shots}/mac-mais.png` });
  await mac.close();
});
console.log(errors.length ? `\nERROS: ${errors.join(' | ')}` : '\nSem erros.');
await browser.close();
process.exit(errors.length ? 1 : 0);
