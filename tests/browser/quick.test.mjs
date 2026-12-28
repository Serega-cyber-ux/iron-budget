import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab, openGroups } from './helpers.mjs';
import { sample } from '../sample.mjs';

const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const type = async (page, line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };
const checked = (page, name) => page.locator(`input[name="${name}"]:checked`).getAttribute('value');

test('с главного экрана: строка → форма → правка → запись', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  await tab(page, 'overview');
  await type(page, 'обед 120 вчера');
  await page.locator('#quick-hint', { hasText: 'Еда' }).waitFor();
  assert.deepEqual([await page.locator('#amount').inputValue(), await checked(page, 'categoryId'), await page.locator('#date').inputValue(), await page.locator('#note').inputValue()], ['120', 'food', '2026-12-20', 'обед']);
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'amount', 'клавиатура не закрывает форму');
  await tab(page, 'operations');
  assert.ok(!(await page.locator('#content').textContent()).includes('120,00'), 'без «Сохранить» ничего не записано');
  await tab(page, 'add');
  await page.locator('#amount').fill('125');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await message(page, 'Добавлено: Еда, 125');
  await tab(page, 'overview');
  assert.equal(await page.locator('#quick').inputValue(), '');
  assert.deepEqual(errors, []);
});

test('в «Добавить»: строку можно поправить, пустая — подсказка, без суммы — курсор в сумме', async (t) => {
  const { page } = await open(t);
  await tab(page, 'add');
  await page.getByText('Записать одной строкой').click();
  await type(page, '  ');
  await page.getByRole('alert').getByText('кофе 85').waitFor();
  await type(page, 'ерунда');
  await page.getByText('Не понял сумму и категорию').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'amount');
  await page.getByText('Записать одной строкой').click();
  await type(page, 'перевод 1000 на наличные');
  await page.locator('#toAccountId').waitFor();
  assert.deepEqual([await checked(page, 'type'), await page.locator('#toAccountId').inputValue(), await page.locator('#quick').inputValue()], ['transfer', 'a1', 'перевод 1000 на наличные']);
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await message(page, 'Добавлено: перевод');
});

test('валюта пересчитывается по курсу; на узком экране строка помещается; функция выключается', async (t) => {
  const { page } = await open(t, { viewport: { width: 320, height: 568 } });
  const data = sample();
  data.settings.push({ id: 'rates', value: { USD: 400000, EUR: null, at: '2026-12-01' } });
  await load(page, data);
  await tab(page, 'overview');
  await settle(page);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth && document.querySelector('.quick .button').getBoundingClientRect().height >= 44; }));
  await type(page, 'обед $20');
  await page.locator('#base').waitFor();
  assert.equal(await page.locator('#base').inputValue(), '800');
  await page.evaluate(() => { location.hash = 'features'; });
  await openGroups(page);
  await page.getByRole('checkbox', { name: 'Быстрый ввод' }).uncheck();
  await message(page, 'Быстрый ввод: выключено');
  for (const id of ['overview', 'add']) { await tab(page, id); assert.equal(await page.locator('#quick').count(), 0, id); }
});
