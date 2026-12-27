import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { balance, load, offlineReady, open, setup, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';
import { VERSION } from '../../js/version.js';

const NEXT = '99.0.0';
const sha = (s) => createHash('sha256').update(s).digest('hex');
const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

// Сервер, который умеет зависать и выкладывать новую версию
function network() {
  const net = {
    hang: () => false,
    next: false,
    asked: 0, // когда приложение последний раз обращалось к серверу
    stale: false, // release.json уже новый, а version.js ещё старый
    async intercept(path) {
      net.asked = Date.now();
      if (net.hang(path)) return true;
      if (!net.next) return undefined;
      const version = (await read('js/version.js')).replace(VERSION, NEXT);
      if (path === 'js/version.js' && !net.stale) return version;
      if (path === 'release.json') {
        const release = JSON.parse(await read(path));
        release.files['js/version.js'] = sha(version);
        return JSON.stringify({ ...release, version: NEXT, id: `${NEXT}-test` });
      }
      return undefined;
    },
  };
  return net;
}

const shown = (page) => page.locator('#version').textContent();

async function timedReload(page) {
  const start = performance.now();
  await page.reload();
  await page.locator('#version').waitFor();
  return performance.now() - start;
}

// Приложение при запуске само проверяет обновления. Ждём, пока сервер секунду не спрашивали:
// иначе новая версия выйдет посреди проверки и подождёт следующей
async function checked(net) {
  while (Date.now() - net.asked < 1000) await new Promise((r) => { setTimeout(r, 100); });
}

async function installed(t) {
  const net = network();
  const env = await setup(t, { intercept: net.intercept });
  await env.page.goto(`${env.url}#more`);
  await offlineReady(env.page);
  return { ...env, net };
}

test('без сети приложение открывается целиком', async (t) => {
  const { ctx, page, url, server } = await installed(t);
  await page.close();
  server.closeAllConnections();
  await new Promise((r) => { server.close(r); });
  const again = await ctx.newPage();
  await again.goto(`${url}#more`);
  await offlineReady(again);
  assert.equal(await shown(again), VERSION);
  assert.equal(await again.locator('#nav').evaluate((n) => getComputedStyle(n).display), 'flex', 'стили загружены');
});

test('сеть зависла: сохранённая копия открывается примерно через 3 секунды', async (t) => {
  const { page, net } = await installed(t);
  net.hang = () => true;
  const ms = await timedReload(page);
  assert.ok(ms > 2500 && ms < 5000, `${Math.round(ms)} мс`);
  assert.equal(await shown(page), VERSION);
});

test('при хорошей сети новая версия открывается сразу', async (t) => {
  const { page, net } = await installed(t);
  await checked(net);
  net.next = true;
  await timedReload(page);
  assert.equal(await shown(page), NEXT);
  assert.equal(await page.locator('#update').count(), 0);
});

test('обновление застряло на середине: работает прежняя версия целиком', async (t) => {
  const { page, net, errors } = await installed(t);
  net.next = true;
  net.hang = (path) => path === 'js/shell.js';
  const ms = await timedReload(page);
  assert.ok(ms < 5000, `${Math.round(ms)} мс`);
  assert.equal(await shown(page), VERSION);
  assert.deepEqual(errors, []);
});

test('файл не от той версии не принимается', async (t) => {
  const { page, net } = await installed(t);
  net.next = true;
  net.stale = true;
  await timedReload(page);
  assert.equal(await shown(page), VERSION);
  net.stale = false;
  await timedReload(page);
  assert.equal(await shown(page), NEXT);
});

test('приложение развернули: предлагает обновиться, кнопка включает новую версию', async (t) => {
  const { page, net } = await installed(t);
  net.next = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('button', { name: 'Обновить сейчас' }).click();
  await page.locator('#version', { hasText: NEXT }).waitFor();
});

test('ход скачивания новой версии видно по полосе', async (t) => {
  const { page, net } = await installed(t);
  net.next = true;
  net.hang = (path) => path === 'js/shell.js';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('#download', { hasText: /Скачивается обновление: [1-9]\d?%/ }).waitFor();
  assert.equal(await page.locator('#update').count(), 0);
});

test('нажали «Обновить», а сеть зависла: новая версия всё равно включается сразу', async (t) => {
  const { page, net } = await installed(t);
  net.next = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const button = page.getByRole('button', { name: 'Обновить сейчас' });
  await button.waitFor();
  assert.ok(await page.locator('#download').isHidden());
  net.hang = () => true;
  // Экран «Обновляем…» может смениться быстрее, чем его застанет проверка, поэтому запоминаем сам показ
  await page.evaluate(() => new MutationObserver(([m]) => sessionStorage.setItem('seen', String(!m.target.hidden))).observe(document.getElementById('updating'), { attributes: true, attributeFilter: ['hidden'] }));
  const start = performance.now();
  await button.click();
  await page.locator('#version', { hasText: NEXT }).waitFor();
  assert.ok(performance.now() - start < 2500, `${Math.round(performance.now() - start)} мс`);
  await page.locator('#message', { hasText: `обновлено до версии ${NEXT}` }).waitFor();
  assert.equal(await page.evaluate(() => sessionStorage.getItem('seen')), 'true');
});

test('кэш других приложений на том же адресе не трогаем, свои старые версии убираем', async (t) => {
  const { page, net, url } = await installed(t);
  await page.evaluate(async (u) => {
    await (await caches.open('winter-arc-v1')).put(new URL('/winter/', u).href, new Response('чужое'));
    await caches.open('iron-budget:release:old');
  }, url);
  net.next = true;
  await timedReload(page);
  assert.equal(await shown(page), NEXT);
  const names = await page.evaluate(() => caches.keys());
  assert.ok(names.includes('winter-arc-v1'));
  assert.ok(!names.includes('iron-budget:release:old'));
});

test('если офлайн-копию стёрли, она скачивается заново', async (t) => {
  const { page } = await installed(t);
  await page.evaluate(async () => { for (const n of await caches.keys()) await caches.delete(n); });
  await page.reload();
  await offlineReady(page);
  assert.ok((await page.evaluate(() => caches.keys())).some((n) => n.startsWith('iron-budget:release:')));
});

test('вся работа без сети: запуск, запись, правка, сохранение файла, перезапуск', async (t) => {
  const { ctx, page: first, url, server } = await open(t);
  await load(first, sample());
  await first.close();
  server.closeAllConnections();
  await new Promise((r) => { server.close(r); });
  await ctx.setOffline(true);

  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  for (const id of ['operations', 'budget', 'goals', 'more', 'add']) await tab(page, id);
  await page.locator('#amount').fill('26,55');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.locator('#message', { hasText: 'Добавлено' }).waitFor();
  assert.equal(await balance(page), '4 100 ₴');
  await tab(page, 'more');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Сохранить в файл' }).click()]);
  assert.match(download.suggestedFilename(), /^iron-budget-/);
  await page.close();

  const again = await ctx.newPage();
  await again.goto(url);
  assert.equal(await balance(again), '4 100 ₴');
  assert.deepEqual(errors, []);
});

test('в первый раз сеть оборвалась: копия докачивается, когда сеть вернулась', async (t) => {
  let broken = true;
  const { page, url } = await setup(t, {
    intercept: (path, res) => {
      if (!broken || path !== 'release.json') return undefined;
      res.destroy();
      return true;
    },
  });
  await page.goto(`${url}#more`);
  await page.getByText('Приложение скачивается').waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#offline').textContent(), 'Готовится…');
  broken = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await offlineReady(page);
});

test('у файлов каждой версии свой адрес, прежние адреса тоже работают', async (t) => {
  const { page, net } = await installed(t);
  const from = () => page.evaluate(() => [...new Set(performance.getEntriesByType('resource').map((r) => /r\/([^/]+)\/(js|css)\//.exec(r.name)?.[1]).filter(Boolean))]);
  await timedReload(page);
  const [first, ...rest] = await from();
  assert.ok(first.startsWith(`${VERSION}-`) && !rest.length, first);
  await checked(net);
  net.next = true;
  await timedReload(page);
  assert.deepEqual(await from(), [`${NEXT}-test`]);
  assert.equal(await page.evaluate(async () => (await fetch('js/version.js')).ok), true);
});

test('приложение не запустилось: одна попытка сама, потом кнопка вместо вечного «Открываем»', async (t) => {
  let broken = true;
  const { page, url } = await setup(t, { intercept: async (path) => (broken && path === 'js/app.js' ? "import { nothing } from './stats.js'; nothing();" : undefined) });
  await page.goto(url);
  await page.getByText('Приложение не открылось. Записи на месте.').waitFor({ timeout: 20000 });
  broken = false;
  await page.getByRole('button', { name: 'Открыть заново' }).click();
  await page.locator('h1').first().waitFor();
});
