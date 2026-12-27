// Приложение долго открыто: сменился день, запись удалили в другой вкладке, записи на будущее.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const wake = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();

test('наступил новый день: дата и месяц обновляются, начатая запись остаётся', async (t) => {
  const { page } = await open(t);
  await page.clock.setFixedTime(new Date('2026-12-31T21:50:00Z')); // 23:50 в Киеве
  await wake(page);
  await load(page, sample());
  await tab(page, 'overview');
  await page.locator('#month', { hasText: 'Декабрь 2026' }).waitFor();
  await tab(page, 'add');
  assert.equal(await page.locator('#date').inputValue(), '2026-12-31');
  await page.clock.setFixedTime(new Date('2027-01-01T07:00:00Z'));
  await wake(page);
  assert.equal(await page.locator('#date').inputValue(), '2027-01-01');
  await page.locator('#amount').fill('50');
  await page.clock.setFixedTime(new Date('2027-01-02T07:00:00Z'));
  await wake(page);
  assert.equal(await page.locator('#date').inputValue(), '2027-01-01', 'начатую запись не трогаем');
  await page.getByText('вчера').first().waitFor();
  await tab(page, 'overview');
  await page.locator('#month', { hasText: 'Январь 2027' }).waitFor();
});

test('запись удалили в другой вкладке — правка её не возвращает', async (t) => {
  const { ctx, page, url } = await open(t);
  await load(page, sample());
  await page.evaluate(() => { location.hash = 'edit/2'; });
  await page.locator('#amount').fill('1');
  const other = await ctx.newPage();
  await other.goto(`${url}#edit/2`);
  await other.getByRole('button', { name: 'Удалить' }).click();
  await message(other, 'Удалено');
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.getByText('Запись не найдена').waitFor();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.operations.length), sample().operations.length - 1);
});

test('записи на будущее: видно, сколько сейчас; на узком экране суммы не рвутся', async (t) => {
  const { page } = await open(t, { viewport: { width: 320, height: 568 } });
  const data = sample();
  data.operations = [data.operations[0], { ...data.operations[1], id: 'f', date: '2026-12-30', amount: 70000, base: 70000 }, { ...data.operations[1], id: 'big', amount: 123456789, base: 123456789 }];
  data.accounts[0].start = 123456789;
  await load(page, data);
  await tab(page, 'overview');
  await settle(page);
  assert.match(await page.locator('#balance').textContent(), /^4\s300/);
  assert.match(await page.locator('#balance-now').textContent(), /5\s000/);
  const lines = await page.locator('.tiles .sum').evaluateAll((list) => list.map((p) => { const r = document.createRange(); r.selectNodeContents(p); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; }));
  assert.deepEqual(lines, [1, 1]);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth && [...document.querySelectorAll('.tiles .sum')].every((x) => x.scrollWidth <= x.clientWidth); }));
  await page.evaluate(() => { location.hash = 'year'; });
  await page.locator('#year-versus', { hasText: 'будущ' }).waitFor();
});
