import { createRequire } from 'node:module';
import { startServer } from '../../tools/server.mjs';
import { toBackup } from '../../js/data.js';

const { chromium } = createRequire(import.meta.url)('playwright');

export async function setup(t, { intercept, ...context } = {}) {
  const browser = await chromium.launch();
  const { server, url } = await startServer({ intercept });
  t.after(async () => {
    await browser.close();
    server.closeAllConnections();
    server.close();
  });
  const ctx = await browser.newContext({ timezoneId: 'Europe/Kyiv', locale: 'en-US', ...context });
  // Курсы валют в тестах — без настоящего банка; пустой список значит «узнать не удалось»
  await ctx.route('https://api.monobank.ua/bank/currency', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [] }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return { ctx, page, url, errors, server };
}

export const offlineReady = (page) => page.locator('#offline', { hasText: 'Готова' }).waitFor();

export const NOW = new Date('2026-12-21T10:00:00Z');
export const file = (data) => ({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : toBackup(data, NOW)) });

export async function open(t, options) {
  const env = await setup(t, options);
  await env.page.clock.setFixedTime(NOW);
  await env.page.goto(`${env.url}#more`);
  await offlineReady(env.page);
  return env;
}

export async function load(page, data) {
  await page.locator('#file').setInputFiles(file(data));
  await page.getByRole('button', { name: 'Загрузить', exact: true }).click();
  await page.locator('#message', { hasText: 'Загружено операций' }).waitFor();
}

export const balance = async (page) => {
  await tab(page, 'overview');
  return (await page.locator('#balance').textContent()).replaceAll('\u00a0', ' ');
};

// Раздел открывается не мгновенно: ждём, пока он отметится в панели
export async function tab(page, id) {
  await page.locator(`#nav a[href="#${id}"]`).click();
  await page.locator(`#nav a[href="#${id}"][aria-current="page"]`).waitFor();
}

// Замеры — после того, как экран встал на место
export const settle = (page) => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));

// «Функции приложения» разложены по группам: раскрываем все
export async function openGroups(page) {
  await page.locator('#group-write').waitFor();
  for (const x of await page.locator('details[id^="group-"]:not([open]) > summary').all().then((list) => list.reverse())) await x.click();
}
