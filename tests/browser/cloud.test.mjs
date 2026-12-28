import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, file, load, open, tab } from './helpers.mjs';
import { syncServer } from '../cloud-server.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);

async function connect(ctx, server) {
  await ctx.route('https://sync.example.workers.dev/**', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    const [status, json] = await server.request(new URL(route.request().url()).pathname, route.request().postDataJSON());
    return route.fulfill({ status, json, headers });
  });
}

test('два телефона через сервер: включить, код, правка доходит, копия ставит на паузу, удалить', async (t) => {
  const server = await syncServer();
  const one = await open(t);
  await connect(one.ctx, server);
  const { page } = one;
  await load(page, sample());
  await go(page, 'sync');
  await click(page, 'Настроить');
  await page.locator('#cloud-url').fill('https://evil.com');
  await click(page, 'Включить');
  await page.getByRole('alert').getByText('workers.dev').waitFor();
  assert.equal(server.calls.length, 0);
  await page.locator('#cloud-url').fill('sync.example.workers.dev');
  await click(page, 'Включить');
  await message(page, 'Синхронизация включена');
  const code = await page.locator('#cloud-code').textContent();

  const ctx = await page.context().browser().newContext({ timezoneId: 'America/New_York', viewport: { width: 320, height: 568 } });
  await connect(ctx, server);
  const second = await ctx.newPage();
  second.setDefaultTimeout(10000);
  await second.clock.setFixedTime(NOW);
  await second.goto(`${one.url}#sync`);
  await click(second, 'Настроить');
  await second.locator('#cloud-url').fill('sync.example.workers.dev');
  await second.locator('label', { hasText: 'Есть код' }).click();
  await second.locator('#cloud-join').fill(code);
  await click(second, 'Включить');
  await message(second, 'Данные объединены');
  assert.ok(await second.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; }));
  await tab(second, 'overview');
  await tab(page, 'overview');
  assert.equal(await second.locator('#balance').textContent(), await page.locator('#balance').textContent());

  await tab(page, 'add');
  await page.locator('#amount').fill('77');
  await page.locator('#note').fill('с первого');
  await page.locator('.choice input, input[type=radio][name=categoryId]').first().check();
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  const { length } = server.calls;
  for (let i = 0; i < 100 && !server.calls.slice(length).some(([p]) => p === '/s/push'); i++) await page.waitForTimeout(100);
  await go(second, 'sync');
  await click(second, 'Сверить сейчас');
  await second.waitForTimeout(500);
  await tab(second, 'operations');
  await second.getByText('с первого').first().waitFor();

  await tab(page, 'more');
  await page.locator('#file').setInputFiles(file(sample()));
  await click(page, 'Загрузить');
  await message(page, 'Автоматическая синхронизация выключена');
  await go(second, 'sync');
  await click(second, 'Удалить данные с сервера');
  await click(second, 'Да, удалить с сервера');
  await message(second, 'Данные с сервера удалены');
  assert.deepEqual(one.errors, []);
});

test('новое устройство: настройка с нулями, потом подключение — видно, что изменится, остатки целы', async (t) => {
  const server = await syncServer();
  const one = await open(t);
  await connect(one.ctx, server);
  await load(one.page, sample());
  await go(one.page, 'sync');
  await click(one.page, 'Настроить');
  await one.page.locator('#cloud-url').fill('sync.example.workers.dev');
  await click(one.page, 'Включить');
  const code = await one.page.locator('#cloud-code').textContent();
  await tab(one.page, 'overview');
  const total = await one.page.locator('#balance').textContent();

  for (const skip of [false, true]) {
    const ctx = await one.page.context().browser().newContext({ viewport: { width: 320, height: 568 } });
    await connect(ctx, server);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(NOW);
    await page.goto(one.url);
    if (skip) for (const name of ['Перенести данные', 'Есть на другом устройстве']) await click(page, name);
    else {
      for (const name of ['Настроить', 'Дальше', 'Дальше', 'Дальше', 'Дальше', 'Готово']) await click(page, name);
      await message(page, 'Начальная настройка');
      await go(page, 'sync');
      await click(page, 'Настроить');
      await page.locator('label', { hasText: 'Есть код' }).click();
    }
    await page.locator('#cloud-url').fill('sync.example.workers.dev');
    await page.locator('#cloud-join').fill(code);
    await click(page, 'Включить');
    if (!skip) {
      await page.locator('#cloud-after', { hasText: total }).waitFor();
      await click(page, 'Подключить');
    }
    await message(page, 'Данные объединены');
    await tab(page, 'more');
    await page.locator('a[href="#sync"]', { hasText: /\d\d:\d\d/ }).waitFor();
    await tab(page, 'overview');
    assert.equal(await page.locator('#balance').textContent(), total);
    await ctx.close();
  }
  await tab(one.page, 'overview');
  assert.equal(await one.page.locator('#balance').textContent(), total);
});
