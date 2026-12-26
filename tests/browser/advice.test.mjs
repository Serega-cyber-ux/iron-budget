import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const undo = (page) => page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
let n = 0;
const op = (type, date, amount, categoryId, note = '', accountId = 'a1') => ({ id: `n${++n}`, type, date, amount, currency: 'UAH', base: amount, accountId, categoryId, toAccountId: null, note });
function data() {
  const d = sample();
  d.accounts.push({ id: 'cash', name: 'Наличные', currency: 'UAH', start: 0, archived: false });
  d.operations = [op('income', '2026-10-01', 5000000, 'pay'), ...['2026-10', '2026-11', '2026-12'].map((m) => op('expense', `${m}-10`, 19900, 'fun', 'Netflix')),
    ...Array.from({ length: 12 }, (_, i) => op('expense', `2026-12-${String(i + 1).padStart(2, '0')}`, 10000, 'food')),
    op('expense', '2026-12-02', 900000, 'other', 'аренда'), op('expense', '2026-12-20', 30000, 'food', 'рынок', 'cash')];
  return d;
}

test('подписка предлагается, добавляется одним нажатием и попадает в прогноз; отмена возвращает', async (t) => {
  const { page, errors } = await open(t);
  await load(page, data());
  await tab(page, 'goals');
  await page.locator('#offers', { hasText: 'Netflix' }).waitFor();
  await page.locator('#offers').getByRole('button', { name: 'Добавить' }).click();
  await message(page, 'Платёж «Netflix» добавлен');
  assert.equal(await page.locator('#offers').count(), 0);
  assert.equal(await plain(page.locator('#per-month')), '199 ₴');
  await undo(page);
  await message(page, 'Отменено');
  await page.locator('#offers').getByRole('button', { name: 'Не предлагать' }).click();
  await message(page, 'больше не предлагаем');
  assert.equal(await page.locator('#offers').count(), 0);
  assert.deepEqual(errors, []);
});

test('наличные в минусе: сверка из «Обзора» поправляет остаток, прогноз на месте, график не сплющен', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 430, height: 932 } });
  await load(page, data());
  await tab(page, 'overview');
  const year = await page.getByRole('link', { name: 'Статистика за год' }).boundingBox();
  const next = await page.locator('a:has-text("Статистика за год") + .card').boundingBox();
  assert.ok(next.y - year.y - year.height >= 8, 'кнопка не касается карточки');
  await page.locator('#forecast', { hasText: 'Прогноз на 31 декабря' }).waitFor();
  await page.getByText('Не поместилось целиком').waitFor();
  assert.ok(await page.locator('#days span:first-child i').evaluate((x) => x.offsetHeight) > 20);
  await page.getByText('«Наличные» меньше нуля').waitFor();
  await page.getByRole('link', { name: 'Сверить остаток' }).click();
  assert.equal(await plain(page.locator('#check-left')), '−300 ₴');
  await click(page, 'Сохранить');
  await page.getByText('Укажите, сколько сейчас на счёте').waitFor();
  await page.locator('#have').fill('200');
  await click(page, 'Сохранить');
  await message(page, 'сверен');
  await tab(page, 'overview');
  assert.equal(await page.getByText('меньше нуля').count(), 0);
  await page.evaluate(() => { location.hash = 'check/cash'; });
  await page.locator('#have').fill('150');
  await click(page, 'Сохранить');
  await message(page, 'сверен');
  await tab(page, 'operations');
  await page.getByText('сверка остатка').waitFor();
  assert.deepEqual(errors, []);
});
