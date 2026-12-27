import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { balance, file, load, open, settle } from './helpers.mjs';
import { fromBackup } from '../../js/data.js';
import { sample } from '../sample.mjs';

const smaller = () => { const d = sample(); d.operations = d.operations.slice(0, 1); return d; };
test('файл загружается, данные остаются после перезапуска и очистки localStorage', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  assert.equal(await balance(page), '4 126,55 ₴');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  assert.equal(await balance(page), '4 126,55 ₴');
  assert.deepEqual(errors, []);
});

test('до подтверждения и после отмены данные не меняются', async (t) => {
  const { page } = await open(t);
  await page.locator('#file').setInputFiles(file(sample()));
  await page.getByRole('button', { name: 'Отмена' }).click();
  await page.locator('#nav a[href="#overview"]').click();
  await page.getByRole('heading', { name: 'Запишите первую трату' }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.length), 0);
});

test('неподходящий файл: понятная ошибка, данные целы', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await page.locator('#file').setInputFiles(file('{"app":"winter-arc"}'));
  await page.locator('#message', { hasText: 'это не копия Iron Budget' }).waitFor();
  assert.equal(await balance(page), '4 126,55 ₴');
});

test('загрузку другого файла можно отменить', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await load(page, smaller());
  assert.equal(await balance(page), '5 000 ₴');
  await page.locator('#nav a[href="#more"]').click();
  await page.getByRole('button', { name: 'Вернуть прежние данные' }).click();
  await page.locator('#message', { hasText: 'возвращены' }).waitFor();
  assert.equal(await balance(page), '4 126,55 ₴');
});

test('сохранённый файл открывается без потерь', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Сохранить в файл' }).click(),
  ]);
  assert.equal(download.suggestedFilename(), 'iron-budget-2026-12-21.json');
  assert.deepEqual(fromBackup(await readFile(await download.path(), 'utf8')), sample());
});

test('месяцы переключаются', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await balance(page);
  assert.equal(await page.locator('#month').textContent(), 'Декабрь 2026');
  await page.getByRole('button', { name: 'Предыдущий месяц' }).click();
  assert.equal(await page.locator('#month').textContent(), 'Ноябрь 2026');
  assert.ok(await page.getByRole('button', { name: 'Предыдущий месяц' }).isDisabled());
});

test('с данными ничего не вылезает вбок', async (t) => {
  for (const [width, height] of [[320, 568], [430, 932], [932, 430], [1440, 900]]) {
    const { page } = await open(t, { viewport: { width, height } });
    const data = sample();
    Object.assign(data.operations[1], { note: 'о'.repeat(200), amount: 999999999999, base: 999999999999 });
    data.settings.push({ id: 'look', value: { size: '1.3' } });
    data.goals.push({ id: 'g', name: 'Ц'.repeat(60), target: 999999999999, saved: 1, accountId: null, date: '2027-05-01' });
    data.payments.push({ id: 'p', type: 'expense', name: 'П'.repeat(60), amount: 999999999999, accountId: 'a1', categoryId: 'food', every: 'month', next: '2026-12-01', day: 1, archived: false });
    data.debts.push({ id: 'd', direction: 'owe', name: 'Д'.repeat(60), amount: 999999999999, date: '2026-12-01', note: '', repaid: [{ id: 'r', date: '2026-12-02', amount: 5 }] });
    await load(page, data);
    for (const id of ['overview', 'operations', 'budget', 'more', 'add', 'accounts', 'categories', 'limits', 'goals', 'goal/new', 'saving', 'put', 'invest', 'account/new-invest', 'cushion', 'wish/new', 'order-plans', 'payment/p', 'debt/d', 'account/new', 'rates', 'look', 'order-overview', 'order-nav', 'order-expense', 'lock', 'sync', 'push', 'features', 'ahead', 'payment/new-once', 'table', 'bank', 'year', 'templates', 'template/new']) {
      await page.evaluate((x) => { location.hash = x; }, id);
      await page.waitForTimeout(50);
      await settle(page);
      const wide = await page.evaluate(() => [...document.querySelectorAll('.content, .card')].filter((n) => n.scrollWidth > n.clientWidth).length);
      assert.equal(wide, 0, `${id} ${width}x${height}`);
    }
  }
});
