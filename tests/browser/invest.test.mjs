import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const sum = async (page, id) => (await page.locator(id).textContent()).replace(/\s/g, ' ');
const op = (id, type, date, amount, categoryId, note = '') => ({ id, type, date, amount, currency: 'UAH', base: amount, accountId: 'a1', categoryId, toAccountId: null, note });
function data() {
  const d = sample();
  d.categories.push({ id: 'inv', type: 'expense', name: 'Инвестиции', limit: null, archived: false });
  d.operations = [op('i', 'income', '2026-11-02', 5000000, 'pay'), op('f', 'expense', '2026-11-03', 1000000, 'food'),
    op('x', 'expense', '2026-11-10', 3000000, 'inv', 'купил доллары'), op('y', 'expense', '2026-11-20', 6000000, 'inv')];
  return d;
}

test('прошлые траты переносятся во вложения, новые пишутся сами, стоимость обновляется; отмена', async (t) => {
  const { page, errors } = await open(t);
  await load(page, data());
  await tab(page, 'goals');
  await page.locator('#rest-card', { hasText: 'потрачено больше, чем пришло' }).waitFor();
  await page.locator('#rest-card').getByRole('link', { name: 'Деньги ушли во вложения?' }).click();
  await page.locator('#invest-chosen', { hasText: 'Отмечено: 2, на 90 000 ₴' }).waitFor();
  await click(page, 'Перенести во вложения');
  await page.getByText('Укажите курс $ в гривне').waitFor();
  await page.locator('#rate').fill('43');
  await page.locator('#units').fill('2100');
  await click(page, 'Перенести во вложения');
  await message(page, 'Перенесено во вложения');
  await page.locator('#rest-card', { hasText: '80% дохода · вложено 90 000 ₴' }).waitFor();
  assert.equal(await sum(page, '#invest-total'), '90 300 ₴');

  await page.locator('#invest-card').getByRole('link', { name: 'Обновить стоимость' }).click();
  await page.locator('input[id^="worth-"]').fill('2310');
  await click(page, 'Обновить стоимость');
  await message(page, 'стоимость обновлена');
  await page.locator('#invest-card', { hasText: '+210 $, +10%' }).waitFor();

  await tab(page, 'overview');
  assert.equal(await balance(page), '−50 000 ₴');
  assert.equal(await sum(page, '#invested'), '99 330 ₴');
  assert.equal(await sum(page, '#wealth'), '49 330 ₴');

  await tab(page, 'add');
  await page.locator('#amount').fill('4300');
  await page.getByRole('radio', { name: 'Инвестиции' }).check();
  await page.getByText('запишется переводом на «Инвестиции»').waitFor();
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  await tab(page, 'goals');
  await page.locator('#invest-card', { hasText: '2 410 $' }).waitFor();
  await tab(page, 'more');
  await page.locator('#content').getByRole('button', { name: 'Отменить' }).click();
  await message(page, 'Отменено');
  await tab(page, 'goals');
  await page.locator('#invest-card', { hasText: '2 310 $' }).waitFor();
  assert.deepEqual(errors, []);
});
