// Varredura de layout: procura texto sobreposto e botões fora da tela em todas as telas e folhas de edição.
// Roda em tela estreita (iPhone SE), iPhone comum e Mac. Usa só dados criados no próprio teste.
import { chromium, devices } from 'playwright-core';
const URL = process.env.URL ?? 'http://localhost:4173/minha-vida/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const problems = [];

function scanInPage() {
  const root = document.querySelector('.sheet') ?? document.querySelector('.drawer') ?? document.body;
  const vw = window.innerWidth;
  const skip = (el) => el.closest('.tabbar, .fab, .toast, .chips.scroll, .seg, svg, .dragghost, [aria-hidden=true]');
  const scrollsX = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true;
    }
    return false;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const out = [];
  const els = [...root.querySelectorAll('*')].filter((el) => visible(el) && !skip(el));
  for (const el of els) {
    if (el.matches('button, a, input, select, textarea, h1, h2, h3, .ttl, .meta, span, b, p, label')) {
      const r = el.getBoundingClientRect();
      if ((r.right > vw + 1 || r.left < -1) && !scrollsX(el)) out.push(`fora da tela: <${el.tagName.toLowerCase()} class="${el.className}"> "${(el.textContent || el.getAttribute('placeholder') || '').trim().slice(0, 40)}"`);
    }
  }
  // texto sobre texto: elementos com texto próprio que se cruzam sem um conter o outro
  const texty = els.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1) || el.matches('input, select, textarea, button'));
  const rects = texty.map((el) => [el, el.getBoundingClientRect()]);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const [a, ra] = rects[i];
      const [b, rb] = rects[j];
      if (a.contains(b) || b.contains(a)) continue;
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 3 && h > 3) out.push(`sobreposto: "${a.textContent.trim().slice(0, 30)}" × "${b.textContent.trim().slice(0, 30)}"`);
    }
  }
  return [...new Set(out)];
}

async function scan(page, where) {
  await page.waitForTimeout(250);
  const r = await page.evaluate(scanInPage);
  for (const x of r) problems.push(`${where}: ${x}`);
}

async function openAndScan(page, where, names) {
  for (const n of names) {
    const btns = page.getByRole('button', { name: n });
    const count = await btns.count();
    for (let k = 0; k < Math.min(count, 3); k++) {
      const b = btns.nth(k);
      if (!(await b.isVisible().catch(() => false))) continue;
      await b.click().catch(() => {});
      await scan(page, `${where} › ${String(n)}`);
      const close = page.locator('.sheet').getByRole('button', { name: 'Fechar', exact: true });
      if (await close.count()) await close.first().click().catch(() => {});
      else await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(150);
    }
  }
}

const LONG = 'Rotina da manhã com um nome bem comprido para testar quebra de linha';
async function run(label, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${label}: erro ${e}`));
  await page.clock.install({ time: new Date('2026-12-21T10:05:00-04:00') });
  await page.goto(URL);
  await page.getByRole('button', { name: 'Começar' }).click();
  await page.getByRole('button', { name: 'Levantei' }).click().catch(() => {});
  await scan(page, `${label} Hoje`);
  await openAndScan(page, `${label} Hoje`, ['Mudar horário', 'Preciso de ajuda', 'Ver o dia inteiro']);
  for (const tab of ['Semana', 'Objetivos']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await scan(page, `${label} ${tab}`);
    await openAndScan(page, `${label} ${tab}`, ['+ Novo', /^\+ /]);
  }
  // menu lateral aberto, com todas as seções abertas
  await page.getByRole('button', { name: 'Abrir o menu' }).click();
  for (const lab of ['Abrir Hoje', 'Abrir Objetivos', 'Abrir Estudos', 'Abrir Cuidar de mim', 'Abrir Dinheiro', 'Abrir Ajustes']) {
    const b = page.getByRole('button', { name: lab, exact: true });
    if (await b.count()) { await b.click(); await scan(page, `${label} menu ${lab}`); }
  }
  await page.locator('.drawer').getByRole('button', { name: 'Fechar', exact: true }).click();
  // + registro rápido e refeição
  await page.getByRole('button', { name: 'Registrar ou tirar da cabeça' }).click();
  await scan(page, `${label} +`);
  await page.locator('.topsheet').getByRole('button', { name: /^Refeição/ }).click();
  await scan(page, `${label} + refeição`);
  await page.locator('.topsheet').getByRole('button', { name: 'Voltar', exact: true }).click();
  await page.locator('.topsheet').getByRole('button', { name: 'Fechar', exact: true }).click();
  for (const pg of ['Pendências', 'A receber', 'Gastos']) {
    await page.getByRole('button', { name: 'Abrir o menu' }).click();
    if (pg !== 'Pendências') { const ab = page.getByRole('button', { name: 'Abrir Dinheiro', exact: true }); if (await ab.count()) await ab.click(); }
    await page.locator('.drawer').getByRole('button', { name: new RegExp(pg) }).first().click();
    await scan(page, `${label} ${pg}`);
    await openAndScan(page, `${label} ${pg}`, [/^\+ /, 'Novo']);
  }
  const pages = ['Autocuidado', 'Remédios e estoque', 'Treino e corpo', 'Comida, água e sono', 'Estudos', 'Dinheiro', 'Ideias', 'Ajustes'];
  for (const p of pages) {
    await page.getByRole('button', { name: 'Abrir o menu' }).click(); await page.locator('.drawer').getByRole('button', { name: /^Ver tudo em quadros/ }).click();
    await page.getByRole('button', { name: new RegExp('^' + p) }).first().click();
    await scan(page, `${label} ${p}`);
    // abas internas (seg) e formulários
    const segs = page.locator('.seg button');
    const ns = await segs.count();
    for (let k = 0; k < ns; k++) {
      await segs.nth(k).click().catch(() => {});
      await scan(page, `${label} ${p} [${await segs.nth(k).textContent()}]`);
      await openAndScan(page, `${label} ${p} [${await segs.nth(k).textContent()}]`, [/^\+ /, 'Editar', 'Novo']);
      // abre o primeiro item editável com nome longo
      const name = page.locator('.sheet input[type=text]').first();
      void name;
    }
    if (!ns) await openAndScan(page, `${label} ${p}`, [/^\+ /, 'Editar', 'Novo']);
  }
  // modelos de dia com nome longo: abre o editor de um modelo e de uma rotina
  await page.getByRole('button', { name: 'Abrir o menu' }).click(); await page.locator('.drawer').getByRole('button', { name: /^Ver tudo em quadros/ }).click();
  await page.getByRole('button', { name: /^Autocuidado/ }).first().click();
  const card = page.locator('.card.tap, .card button.tap').first();
  if (await card.count()) {
    await card.click().catch(() => {});
    const inp = page.locator('.sheet input[type=text]').first();
    if (await inp.count()) {
      await inp.fill(LONG);
      await scan(page, `${label} Autocuidado › editar rotina (nome longo)`);
    }
  }
  await ctx.close();
}

await run('SE', { ...devices['iPhone SE'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
await run('iPhone', { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
await run('Mac', { viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
console.log(problems.length ? problems.join('\n') : 'Sem problemas de layout.');
await browser.close();
process.exit(problems.length ? 1 : 0);
