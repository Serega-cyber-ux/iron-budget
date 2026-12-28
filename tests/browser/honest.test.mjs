// Семь ошибок, из-за которых учёт путался: как это видит человек
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);
const type = async (page, line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };
const PHONE = { viewport: { width: 430, height: 932 } };
// Счета «Общий» (4 126,55 ₴) и «Наличные» (800 ₴)
const data = () => {
  const d = sample();
  d.accounts.push({ id: 'cash', name: 'Наличные', currency: 'UAH', start: 80000, archived: false });
  return d;
};
const at = (date) => new Date(`${date}T10:00:00Z`);

test('брошенная запись: видно, что это черновик, и можно начать заново', async (t) => {
  const { page, errors } = await open(t, PHONE);
  await load(page, data());
  await tab(page, 'overview');
  await type(page, 'шаурма много');
  await page.locator('#note').waitFor();
  assert.equal(await page.locator('#resumed').count(), 0, 'только что начатую черновиком не зовём');
  await tab(page, 'operations');
  await tab(page, 'add');
  await page.locator('#resumed').waitFor();
  assert.equal(await page.locator('#note').inputValue(), 'шаурма много', 'введённое не потерялось');
  await click(page, 'Начать заново');
  await page.locator('#resumed').waitFor({ state: 'detached' });
  assert.deepEqual([await page.locator('#note').inputValue(), await page.locator('#amount').inputValue(), await page.locator('#quick').inputValue()], ['', '', '']);
  await tab(page, 'operations');
  await tab(page, 'add');
  await page.locator('#amount').waitFor();
  assert.equal(await page.locator('#resumed').count(), 0, 'пустая форма — не черновик');
  assert.deepEqual(errors, []);
});

test('странные сумма и дата: переспрашивает, после правки — заново', async (t) => {
  const { page, errors } = await open(t, PHONE);
  await load(page, data());
  await tab(page, 'add');
  await page.locator('#amount').fill('100000');
  await page.getByRole('radio', { name: 'Еда', exact: true }).check();
  await page.locator('#accountId').selectOption('cash');
  await click(page, 'Сохранить');
  const doubt = page.locator('#doubt');
  await doubt.waitFor();
  assert.match(await plain(doubt), /«Наличные» 800 ₴.*−99 200 ₴/);
  await click(page, 'Сохранить');
  await doubt.waitFor();
  assert.equal((await saved(page)).operations.length, 5, 'повторное «Сохранить» не подтверждает');
  // Исправил сумму, но ошибся годом
  await page.locator('#amount').fill('100');
  await page.locator('#date').fill('2030-03-02');
  await click(page, 'Всё верно, сохранить');
  await page.locator('#doubt', { hasText: 'в будущем' }).waitFor();
  assert.equal((await saved(page)).operations.length, 5);
  await click(page, 'Всё верно, сохранить');
  await message(page, 'Добавлено');
  assert.equal((await saved(page)).operations.at(-1).date, '2030-03-02');
  assert.deepEqual(errors, []);
});

test('быстрый ввод не записывает странную сумму сразу', async (t) => {
  const { page } = await open(t, PHONE);
  await load(page, data());
  await tab(page, 'overview');
  await type(page, 'еда 90000 наличными');
  await page.locator('#amount').waitFor();
  assert.equal((await saved(page)).operations.length, 5);
  await click(page, 'Сохранить');
  await page.locator('#doubt').waitFor();
});

test('запись за прошлый месяц не уводит «Обзор» с текущего', async (t) => {
  const { page } = await open(t, PHONE);
  await page.clock.setFixedTime(at('2027-01-02'));
  await page.reload(); // приложение открыли уже в январе
  await load(page, data());
  await tab(page, 'add');
  await page.locator('#amount').fill('90');
  await page.getByRole('radio', { name: 'Еда', exact: true }).check();
  await page.locator('#date').fill('2026-12-31');
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  assert.equal(await page.locator('#month').textContent(), 'Декабрь 2026', 'в «Операциях» запись видна');
  await tab(page, 'overview');
  await page.locator('#allowance').waitFor();
  assert.equal(await page.locator('#month').textContent(), 'Январь 2027');
  // Месяц, который человек открыл сам, остаётся
  await page.getByRole('button', { name: /Предыдущий месяц|Прошлый месяц|Назад/ }).first().click();
  await tab(page, 'operations');
  await tab(page, 'overview');
  await page.locator('#balance').waitFor();
  assert.equal(await page.locator('#month').textContent(), 'Декабрь 2026');
});

test('последний день месяца: обычная норма и запас', async (t) => {
  const { page } = await open(t, PHONE);
  await page.clock.setFixedTime(at('2026-12-31'));
  const d = data();
  d.operations = d.operations.slice(0, 1);
  await load(page, d);
  await tab(page, 'overview');
  assert.equal(await plain(page.locator('#allowance')), '35 ₴');
  await page.getByText(/До конца месяца в запасе ещё 1\s100/).waitFor();
});

test('долг: деньги уходят и возвращаются, отмена и удаление возвращают остаток', async (t) => {
  const { page, url, errors } = await open(t, PHONE);
  await load(page, data());
  await tab(page, 'overview');
  const left = async () => { await tab(page, 'overview'); await page.locator('#balance').waitFor(); return plain(page.locator('#balance')); };
  const was = await left();
  await page.goto(`${url}#debt/new`);
  await page.getByRole('radio', { name: 'Мне должны' }).check();
  await page.getByLabel('С какого счёта дали').waitFor();
  await page.locator('#name').fill('Вася');
  await page.locator('#amount').fill('500');
  await click(page, 'Сохранить');
  await page.getByText(/Выберите, с какого счёта дали/).waitFor();
  await page.getByLabel('С какого счёта дали').selectOption({ label: 'Наличные' });
  await click(page, 'Сохранить');
  await message(page, 'сохранён');
  assert.equal(await left(), '4 426,55 ₴');
  const loan = (await saved(page)).operations.at(-1);
  await tab(page, 'operations');
  await page.locator(`[data-op="${loan.id}"]`, { hasText: 'В долг: Вася' }).click();
  await page.getByText('Это деньги по долгу').waitFor();
  assert.equal(await page.getByRole('radio', { name: 'Еда', exact: true }).count(), 0);

  await tab(page, 'goals');
  await page.getByRole('link', { name: /Вася/ }).click();
  await page.getByLabel('На какой счёт вернули').waitFor();
  await page.locator('#repay-amount').fill('200');
  await click(page, 'Записать возврат');
  await message(page, 'Возврат: Вася');
  assert.equal(await left(), '4 626,55 ₴');

  await tab(page, 'goals');
  await page.getByRole('link', { name: /Вася/ }).click();
  await click(page, 'Удалить вместе с операциями');
  await message(page, 'Удалено');
  assert.equal(await left(), was);
  await page.reload();
  await page.locator('#balance').waitFor();
  assert.equal((await saved(page)).operations.length, 5);
  assert.deepEqual(errors, []);
});

test('карточка перерыва остаётся, пока вопрос не решён', async (t) => {
  const { page } = await open(t, PHONE);
  const d = data();
  d.operations = d.operations.filter((o) => o.date < '2026-12-02');
  await load(page, d);
  await tab(page, 'overview');
  const card = page.locator('#pause');
  await click(page, 'Дописать траты');
  await page.locator('#amount').waitFor();
  await tab(page, 'overview');
  await card.waitFor();
  await tab(page, 'add');
  assert.equal(await page.locator('#date').inputValue(), '2026-12-21', 'дата перерыва к новой записи не прилипла');
  await tab(page, 'overview');
  await click(page, 'Сверить остаток');
  await page.locator('#have').waitFor();
  await tab(page, 'overview');
  await card.waitFor();
  await page.reload();
  await card.waitFor();
  await click(page, 'Сверить остаток');
  await page.locator('#have').fill('4000');
  await click(page, 'Сохранить');
  await message(page, 'сверен');
  await tab(page, 'overview');
  await page.locator('#balance').waitFor();
  assert.equal(await card.count(), 0);
});
