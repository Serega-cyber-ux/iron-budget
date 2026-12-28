import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const read = async (locator) => (await locator.textContent()).replaceAll('\u00a0', ' ');

test('новый человек задаёт лимиты, тратит и видит предупреждение', async (t) => {
  const { page, errors } = await open(t);
  await tab(page, 'budget');
  await page.getByRole('link', { name: 'Задать лимиты' }).click();
  await page.getByLabel('Еда').fill('x');
  await click(page, 'Сохранить');
  await page.getByRole('alert').getByText('«Еда»: лимит').waitFor();
  await page.getByLabel('Еда').fill('310');
  await click(page, 'Сохранить');
  await page.locator('#message', { hasText: 'Лимиты сохранены' }).waitFor();
  await page.getByText('На счетах не осталось денег').waitFor();

  for (const [type, category, amount] of [['Доход', 'Зарплата', '5000'], ['Расход', 'Еда', '100']]) {
    await tab(page, 'add');
    await page.getByRole('radio', { name: type }).check();
    await page.getByRole('radio', { name: category }).check();
    await page.locator('#amount').fill(amount);
    await click(page, 'Сохранить');
    await page.locator('#message', { hasText: `Добавлено: ${category}` }).waitFor();
  }
  assert.match(await read(page.locator('#message')), /⚠ До лимита 10 ₴/);
  await tab(page, 'overview');
  // 310 ₴ на месяц, начали 21-го: за 11 дней — 110 ₴, норма 10, потрачено 100
  await page.getByRole('heading', { name: 'Сегодня сверх нормы' }).waitFor();
  assert.equal(await read(page.locator('#allowance')), '90 ₴');
  assert.match(await read(page.locator('#warnings')), /Еда.*Почти исчерпан, осталось 10 ₴/);
  assert.deepEqual(errors, []);
});

test('средний расход подставляется, но до сохранения ничего не меняет; отмена возвращает все лимиты', async (t) => {
  const { page } = await open(t);
  const data = sample();
  data.operations.push({ ...data.operations[1], id: 'nov', date: '2026-11-10', amount: 51000, base: 51000 });
  await load(page, data);
  await tab(page, 'budget');
  const before = await read(page.locator('.list'));
  await page.getByRole('link', { name: 'Изменить лимиты' }).click();
  await click(page, 'Подставить средний расход');
  assert.equal(await page.locator('#food').inputValue(), '550');
  await page.getByRole('link', { name: 'Отмена' }).click();
  assert.equal(await read(page.locator('.list')), before);
  await page.getByRole('link', { name: 'Изменить лимиты' }).click();
  assert.equal(await page.locator('#food').inputValue(), '1000');
  await page.locator('#food').fill('700');
  await page.locator('#fun').fill('');
  await click(page, 'Сохранить');
  await page.getByText('123,45 ₴ из 700 ₴').first().waitFor();
  await click(page, 'Отменить');
  await page.locator('#message', { hasText: 'Отменено' }).waitFor();
  assert.equal(await read(page.locator('.list')), before);
});

test('в прошлом месяце нормы на день нет', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await tab(page, 'budget');
  assert.equal(await page.locator('#allowance').count(), 1);
  await page.getByRole('button', { name: 'Предыдущий месяц' }).click();
  assert.equal(await page.locator('#allowance').count(), 0);
});
