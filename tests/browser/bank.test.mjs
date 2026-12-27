import test from 'node:test';
import assert from 'node:assert/strict';
import { open, settle, tab } from './helpers.mjs';

const HEAD = '"Дата i час операції","Деталі операції",MCC,"Сума в валюті картки (UAH)","Залишок після операції"';
const CSV = [HEAD, '"21.12.2026 11:05:33","Дуже довга назва магазину без пробілівввввввввввввввввввввв",1234,-85.00,915.00', '"20.12.2026 09:00:01",Uklon,4121,-240.00,1000.00'].join('\n');
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const pick = (page, text) => page.locator('#bank-file').setInputFiles({ name: 'report.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });

test('выписка: просмотр, категория, остаток, запись, повтор, отмена', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 320, height: 568 } });
  await page.evaluate(() => { location.hash = 'bank'; });
  await pick(page, 'это не выписка');
  await message(page, 'не похоже на выписку');
  await pick(page, CSV);
  await page.locator('#bank-new', { hasText: '2' }).waitFor();
  await settle(page);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; }));
  await page.locator('#bank-list select').first().selectOption({ label: 'Подарки' });
  await page.locator('#bank-gap').check();
  await click(page, 'Добавить операций: 2');
  await message(page, 'Из monobank добавлено операций: 2');
  await page.getByText('Uklon').waitFor();
  await tab(page, 'overview');
  assert.match(await page.locator('#balance').textContent(), /915/);

  await page.evaluate(() => { location.hash = 'bank'; });
  await pick(page, CSV);
  await page.locator('#bank-same', { hasText: '2' }).waitFor();
  assert.equal(await page.locator('#bank-new').textContent(), '0');
  await click(page, 'Отмена');
  await page.locator('#bank-file').waitFor({ state: 'attached' });
  await tab(page, 'more');
  await page.locator('#content').getByRole('button', { name: 'Отменить' }).click();
  await message(page, 'Отменено');
  await tab(page, 'overview');
  await page.getByText('Запишите первую трату').waitFor();
  assert.deepEqual(errors, []);
});

const TOKEN = 'u0000_test_token_not_real_000';
const at = (h, m) => Date.UTC(2026, 11, 21, h, m) / 1000;

test('токен: подключить, загрузить, спросить о похожей, не выдать токен в копию, отключить', async (t) => {
  const { ctx, page, errors } = await open(t);
  const asked = [];
  await ctx.route('https://api.monobank.ua/**', (route) => {
    const request = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'x-token' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    asked.push([new URL(request.url()).pathname, request.headers()['x-token']]);
    const json = request.url().endsWith('client-info')
      ? { accounts: [{ id: 'acc1', currencyCode: 980, creditLimit: 0, maskedPan: ['444433******1111'], type: 'black' }] }
      : [{ id: '1', time: at(8, 0), description: 'Uklon', mcc: 4121, amount: -24000, balance: 91500 }, { id: '2', time: at(7, 0), description: 'Coffee', mcc: 5814, amount: -8500, balance: 115500 }];
    return route.fulfill({ json, headers });
  });
  // Кофе уже записан руками с того же счёта
  await tab(page, 'add');
  await page.locator('#amount').fill('85');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await page.locator('#accountId').selectOption({ label: 'Карта' });
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');

  await page.evaluate(() => { location.hash = 'bank'; });
  await page.locator('#mono-token').fill('не токен');
  await click(page, 'Подключить');
  await page.getByRole('alert').getByText('не похоже на токен').waitFor();
  assert.equal(asked.length, 0);
  await page.locator('#mono-token').fill(TOKEN);
  await click(page, 'Подключить');
  await click(page, 'Начать загрузку');
  await message(page, 'Из monobank добавлено операций: 1');
  await click(page, 'Проверить');
  await page.locator('#bank-twins', { hasText: '1' }).waitFor();
  await click(page, 'Готово');
  await page.getByText('Загрузка включена').waitFor();
  assert.equal(await page.getByText('Нужен ваш ответ').count(), 0);
  await click(page, 'Подогнать под банк');
  await message(page, 'Остаток подогнан');
  await tab(page, 'overview');
  assert.match(await page.locator('#balance').textContent(), /915/);
  assert.ok(asked.every(([, token]) => token === TOKEN));

  await tab(page, 'more');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#content').getByRole('button', { name: 'Сохранить в файл' }).click()]);
  const { readFile } = await import('node:fs/promises');
  assert.ok(!(await readFile(await download.path(), 'utf8')).includes(TOKEN), 'в копии нет токена');
  await page.evaluate(() => { location.hash = 'bank'; });
  await click(page, 'Отключить');
  await message(page, 'токен удалён');
  assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(TOKEN));
  assert.deepEqual(errors, []);
});
