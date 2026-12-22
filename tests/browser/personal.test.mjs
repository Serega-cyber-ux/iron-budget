import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const go = async (page, id) => { await page.evaluate((x) => { location.hash = x; }, id); await page.locator('.back').waitFor(); };
const color = (page, selector, name = 'backgroundColor') => page.locator(selector).first().evaluate((n, x) => getComputedStyle(n)[x], name);
const plain = async (locator) => (await locator.textContent()).replaceAll('\u00a0', ' ');

test('валюта: счёт с курсом, обмен, трата, смена курса', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  await tab(page, 'add');
  assert.equal(await page.getByRole('radio', { name: '$' }).count(), 0, 'без курса выбор валюты не мешает');
  await go(page, 'account/new');
  await page.getByLabel('Название').fill('Доллары');
  await page.getByRole('radio', { name: '$' }).check();
  await page.locator('#rate').fill('40');
  await click(page, 'Сохранить');
  await message(page, 'Доллары');

  // Обмен: 1000 ₴ → 25 $ по курсу, но в обменнике дали 24
  await tab(page, 'add');
  await page.getByRole('radio', { name: 'Перевод' }).check();
  await page.locator('#toAccountId').selectOption({ label: 'Доллары' });
  await page.locator('#amount').fill('1000');
  assert.equal(await page.locator('#toAmount').inputValue(), '25');
  await page.locator('#toAmount').fill('24');
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  assert.match(await plain(page.locator('#results')), /пришло 24 \$/);
  assert.equal(await balance(page), '4 086,55 ₴');

  await tab(page, 'add');
  await page.locator('#accountId').selectOption({ label: 'Доллары' });
  await page.locator('#amount').fill('1,50');
  assert.equal(await page.locator('#base').inputValue(), '60');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  assert.equal(await balance(page), '4 026,55 ₴');
  assert.match(await plain(page.locator('.card', { has: page.locator('#balance') })), /Доллары22,50 \$.*1 \$ = 40 ₴/);

  await go(page, 'rates');
  await page.locator('#USD').fill('50');
  await click(page, 'Сохранить');
  await message(page, 'Курсы сохранены');
  assert.equal(await balance(page), '4 251,55 ₴');
  assert.deepEqual(errors, []);
});

test('оформление: видно сразу, без «Сохранить» не остаётся, переживает перезапуск', async (t) => {
  const { page, errors } = await open(t);
  await go(page, 'look');
  const before = await color(page, 'body');
  await page.getByRole('radio', { name: 'Светлая' }).check();
  assert.equal(await color(page, 'body'), 'rgb(242, 242, 244)');
  await page.getByRole('link', { name: 'Отмена' }).click();
  await page.locator('#version').waitFor();
  assert.equal(await color(page, 'body'), before);

  await go(page, 'look');
  await page.getByRole('radio', { name: 'Свой фон' }).check();
  await page.locator('#background').fill('#ffeedd');
  await page.getByRole('radio', { name: 'Синий' }).check();
  await page.getByRole('radio', { name: 'Очень крупный' }).check();
  await page.getByRole('radio', { name: 'Прямые' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Оформление сохранено');
  await page.reload();
  await page.locator('#version').waitFor();
  assert.equal(await color(page, 'body'), 'rgb(255, 238, 221)');
  assert.equal(await color(page, 'body', 'color'), 'rgb(0, 0, 0)');
  assert.equal(await color(page, '.button:not(.plain)'), 'rgb(28, 109, 208)');
  assert.equal(await color(page, '.card', 'borderRadius'), '0px');
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), '#ffeedd');
  assert.deepEqual(errors, []);
});

test('главный экран и панель: переставить, скрыть, вернуть', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await go(page, 'order-overview');
  await click(page, 'Ниже: Остаток и счета');
  await click(page, 'Ниже: Остаток и счета');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'down-balance');
  await page.getByRole('checkbox', { name: 'Крупные траты' }).uncheck();
  await click(page, 'Сохранить');
  await message(page, 'главный экран');
  await tab(page, 'overview');
  const titles = await page.locator('.page h2').allTextContents();
  assert.ok(titles.indexOf('Остаток') > titles.indexOf('Расход'));
  assert.ok(!titles.includes('Крупные траты'));

  await go(page, 'order-nav');
  await page.getByRole('checkbox', { name: 'Цели' }).uncheck();
  assert.equal(await page.getByRole('checkbox', { name: 'Ещё' }).count(), 0);
  await click(page, 'Выше: Ещё');
  await click(page, 'Сохранить');
  await message(page, 'панель');
  const links = () => page.locator('#nav a').allTextContents();
  assert.deepEqual(await links(), ['Обзор', 'Операции', 'Добавить', 'Бюджет', 'Ещё']);
  await page.locator('.menu').getByRole('link', { name: 'Цели' }).click();
  await page.getByRole('heading', { name: 'Накопления' }).waitFor();
  assert.equal(await page.locator('#nav a[aria-current]').textContent(), 'Ещё');
  await tab(page, 'more');
  await click(page, 'Отменить');
  await message(page, 'Отменено');
  assert.equal((await links()).length, 6);
});

test('порядок категорий действует в выборе', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await go(page, 'order-expense');
  await click(page, 'Выше: Другое');
  await click(page, 'Выше: Другое');
  await click(page, 'Сохранить');
  await message(page, 'порядок расходов');
  await tab(page, 'add');
  assert.deepEqual(await page.locator('input[name="categoryId"] + span').allTextContents(), ['Другое', 'Еда', 'Кино']);
});
