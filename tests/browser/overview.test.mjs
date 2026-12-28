import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const read = async (page, id) => (await page.locator(`#${id}`).textContent()).replaceAll('\u00a0', ' ');

test('обзор: сравнение, график, переход к операциям категории', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 375, height: 812 }, hasTouch: true });
  const data = sample();
  data.operations.push({ ...data.operations[1], id: 'nov', date: '2026-11-10', amount: 50000, base: 50000 });
  data.operations.push({ ...data.operations[1], id: 'oct', date: '2026-10-10' }); // ноябрь записан целиком: сравнивать честно
  await load(page, data);
  await tab(page, 'overview');
  // 1–21 декабря: 373,45; 1–21 ноября: 500
  assert.equal(await read(page, 'expense-change'), '↓ 25% · было 500 ₴');
  assert.equal(await read(page, 'versus'), '«Было» — это 1–21 ноября.');

  await page.getByRole('link', { name: 'Отчёты за месяц и год' }).click();
  await page.locator('#days').scrollIntoViewIfNeeded();
  assert.equal(await read(page, 'day'), '21 декабря: 0 ₴');
  const box = await page.locator('#days').boundingBox();
  await page.touchscreen.tap(box.x + 2, box.y + 60);
  assert.equal(await read(page, 'day'), '1 декабря: 373,45 ₴');
  await page.locator('#days').focus();
  await page.keyboard.press('End');
  assert.equal(await read(page, 'day'), '31 декабря: 500 ₴');

  await page.getByRole('link', { name: /^Еда/ }).first().click();
  await page.getByRole('heading', { level: 1, name: 'Операции' }).waitFor();
  assert.equal(await read(page, 'found'), 'Найдено: 2 · расход 123,45 ₴');
  assert.deepEqual(errors, []);
});

test('поиск: ввод не сбивается, поиск за всё время, сброс', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await tab(page, 'operations');
  await page.locator('#search').pressSequentially('зарпл');
  assert.equal(await page.locator('#search').inputValue(), 'зарпл');
  assert.ok(await page.locator('#search').evaluate((n) => n === document.activeElement));
  assert.equal(await read(page, 'found'), 'Найдено: 1 · доход 5 000 ₴');
  assert.ok(await page.locator('.month').isHidden());

  // После правки найденной записи поиск остаётся
  await page.locator('#results .op').click();
  await page.locator('#note').fill('аванс');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  assert.equal(await page.locator('#search').inputValue(), 'зарпл');
  await page.getByText('аванс').waitFor();

  await page.getByRole('button', { name: 'Сбросить поиск и фильтры' }).click();
  assert.equal(await page.locator('#search').inputValue(), '');
  assert.ok(await page.locator('.month').isVisible());
});

test('новая запись видна, даже если был включён фильтр', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await tab(page, 'operations');
  await page.getByText('Фильтры', { exact: true }).click();
  await page.locator('#type').selectOption('income');
  await page.getByText('ничего не найдено').waitFor();
  await tab(page, 'add');
  await page.locator('#amount').fill('5');
  await page.locator('#note').fill('жвачка');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.getByText('жвачка').waitFor();
});

test('много операций: список открывается частями', async (t) => {
  const { page } = await open(t);
  const data = sample();
  for (let i = 0; i < 450; i += 1) data.operations.push({ ...data.operations[1], id: `x${i}` });
  await load(page, data);
  await tab(page, 'operations');
  assert.equal(await page.locator('#results .op').count(), 200);
  await page.getByRole('button', { name: 'Показать ещё' }).click();
  await page.getByRole('button', { name: 'Показать ещё' }).click();
  assert.equal(await page.locator('#results .op').count(), 454);
});
