// Sincronização entre dois aparelhos (iPhone e Mac) contra o servidor local (wrangler dev).
// Precisa: build com VITE_SYNC_URL=http://127.0.0.1:8787, vite preview e wrangler dev.
import { chromium, devices } from 'playwright-core';
const URL = process.env.URL ?? 'http://localhost:4173/minha-vida/';
const shots = process.env.SHOTS ?? '/tmp/shots';
const PW = 'senha-teste-' + Math.random().toString(36).slice(2, 8);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const mk = async (dev) => {
  const ctx = await browser.newContext({ ...dev, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.addLocatorHandler(p.getByRole('dialog', { name: 'O que você está fazendo?' }), async () => { await p.getByRole('dialog', { name: 'O que você está fazendo?' }).getByRole('button', { name: 'Fechar' }).first().click(); });
  return p;
};
const step = async (p, name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '-', e.message.split('\n').slice(0, 3).join(' | ')); errors.push(name); await p.screenshot({ path: `${shots}/sync-fail-${errors.length}.png` }).catch(() => {}); } };
const onboard = async (p) => {
  await p.clock.install({ time: new Date('2026-12-21T08:05:00-04:00') });
  await p.goto(URL);
  await p.getByText('Que horas você quer acordar?').waitFor();
  await p.getByRole('button', { name: 'Começar' }).click();
  await p.locator('.daylist').waitFor();
};
const openSync = async (p) => {
  await p.getByRole('button', { name: 'Menu' }).first().click();
  if (!(await p.getByRole('button', { name: 'iPhone, Mac e avisos' }).isVisible())) await p.getByRole('button', { name: 'Ajustes', exact: true }).first().click();
  await p.getByRole('button', { name: 'iPhone, Mac e avisos' }).click();
  await p.getByText('Usar no iPhone e no Mac', { exact: true }).waitFor();
};
const count = (p, type) => p.evaluate((type) => new Promise((res) => {
  const r = indexedDB.open('minha-vida');
  r.onsuccess = () => { const q = r.result.transaction('events').objectStore('events').getAll(); q.onsuccess = () => res(q.result.filter((e) => e.type === type && !e.undone).length); };
}), type);

const A = await mk(devices['iPhone 13']);
await step(A, 'iPhone: começa e levanta', async () => {
  await onboard(A);
  await A.getByRole('button', { name: 'Levantei' }).click();
  await A.getByText(/Acordou às/).waitFor();
});
await step(A, 'iPhone: começar a sincronizar', async () => {
  await openSync(A);
  await A.getByText('Abra o Farol pelo ícone da Tela de Início para ligar os avisos.').waitFor({ state: 'detached', timeout: 1000 }).catch(() => {});
  await A.getByLabel('Senha da sincronização').fill(PW);
  await A.getByRole('button', { name: 'Começar neste aparelho' }).click();
  await A.getByText(/Ligado\. Última sincronização às/).waitFor();
  await A.getByText('Abra o Farol pelo ícone da Tela de Início para ligar os avisos.').waitFor();
});
await A.screenshot({ path: `${shots}/sync-1-iphone.png` });

const B = await mk({ viewport: { width: 1280, height: 800 } });
await step(B, 'Mac: senha errada não apaga nada', async () => {
  await onboard(B);
  await openSync(B);
  await B.getByLabel('Senha da sincronização').fill(PW + 'x');
  await B.getByRole('button', { name: 'Conectar este aparelho' }).click();
  await B.getByText(/Não achei nenhum Farol com essa senha/).waitFor();
});
await step(B, 'Mac: conecta e recebe o que foi feito no iPhone', async () => {
  await B.getByLabel('Senha da sincronização').fill(PW);
  await B.getByRole('button', { name: 'Conectar este aparelho' }).click();
  await B.getByText(/Ligado\. Última sincronização às/).waitFor();
  await B.getByRole('button', { name: 'Baixar a cópia de antes de conectar' }).waitFor();
  if ((await count(B, 'wake')) !== 1) throw new Error('o Levantei do iPhone não chegou');
});
await B.screenshot({ path: `${shots}/sync-2-mac.png` });
await step(B, 'Mac muda, iPhone recebe; iPhone muda, Mac recebe', async () => {
  await B.getByRole('button', { name: 'Menu' }).first().click();
  await B.getByRole('button', { name: 'Hoje' }).first().click();
  await B.getByRole('button', { name: 'Ver o dia inteiro' }).click();
  await B.locator('.watercard').getByRole('button', { name: /^\+ 1/ }).click();
  await B.getByRole('button', { name: 'Salvar e registrar' }).click();
  await B.getByText(/água/i).first().waitFor();
  await A.locator('.watercard').waitFor({ timeout: 1 }).catch(() => {});
  await A.getByRole('button', { name: 'Menu' }).first().click();
  await A.getByRole('button', { name: 'Hoje' }).first().click();
  await A.getByRole('button', { name: 'Ver o dia inteiro' }).click();
  await A.locator('.watercard').getByRole('button', { name: /^\+ 1/ }).click();
  await A.getByRole('button', { name: 'Salvar e registrar' }).click();
  await A.getByText(/água/i).first().waitFor();
  // os dois mudaram ao mesmo tempo: depois de sincronizar, os dois têm as duas águas
  await new Promise((r) => setTimeout(r, 10000));
  await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await new Promise((r) => setTimeout(r, 3000));
  await B.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await new Promise((r) => setTimeout(r, 3000));
  await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await new Promise((r) => setTimeout(r, 3000));
  const a = await count(A, 'water'), b = await count(B, 'water');
  if (a !== 2 || b !== 2) throw new Error(`águas: iPhone ${a}, Mac ${b} (esperado 2 e 2)`);
});
console.log(errors.length ? `${errors.length} erro(s): ${errors.join(' ; ')}` : 'Sem erros.');
await browser.close();
