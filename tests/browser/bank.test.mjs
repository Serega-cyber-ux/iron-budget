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
  await page.getByText('Пока пусто').waitFor();
  assert.deepEqual(errors, []);
});
