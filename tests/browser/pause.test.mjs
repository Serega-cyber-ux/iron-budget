// Возвращение после перерыва и итог недели
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab, openGroups } from './helpers.mjs';
import { sample } from '../sample.mjs';

const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const undo = (page) => page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
const day = (d) => `2026-12-${String(d).padStart(2, '0')}`;
let n = 0;
const op = (date, amount = 10000, categoryId = 'food', accountId = 'a1') => ({ id: `n${++n}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId, categoryId, toAccountId: null, note: '' });
const data = (operations) => {
  const d = sample();
  d.accounts.push({ id: 'cash', name: 'Наличные', currency: 'UAH', start: 100000, archived: false });
  return { ...d, operations };
};
const away = () => data(Array.from({ length: 10 }, (_, i) => op(day(4 + i))));

test('карточка перерыва: каждое действие, отмена, перезагрузка', async (t) => {
  const { page, errors } = await open(t);
  await load(page, away());
  await tab(page, 'overview');
  const card = page.locator('#pause');
  await card.getByRole('heading', { name: 'Не было записей 8 дней' }).waitFor();
  assert.match(await plain(page.locator('#forecast')), /Обычно уходит 100 ₴ в день/);
  assert.match(await plain(page.locator('#forecast')), /без записей: 8/);

  await click(page, 'Трат не было');
  await message(page, 'трат не было');
  assert.equal(await card.count(), 0);
  assert.match(await plain(page.locator('#forecast')), /Обычно уходит 56 ₴ в день/);
  await undo(page);
  await message(page, 'Отменено');
  await card.waitFor();

  await click(page, 'Сверить остаток');
  await page.getByRole('heading', { level: 1, name: 'Сверить остаток' }).waitFor();
  await page.getByText('«Общий» по записям').waitFor();
  await page.getByRole('link', { name: 'Наличные', exact: true }).click();
  await page.getByText('«Наличные» по записям').waitFor();
  await tab(page, 'overview');
  await page.locator('#balance').waitFor();
  await card.waitFor(); // только посмотрел — вопрос ещё не решён

  await tab(page, 'more');
  await load(page, away());
  await tab(page, 'overview');
  await click(page, 'Скрыть');
  await message(page, 'скрыт');
  assert.equal(await card.count(), 0);
  await page.reload();
  await page.locator('#balance').waitFor();
  assert.equal(await card.count(), 0, 'и после перезапуска');

  await tab(page, 'more');
  await load(page, away());
  await tab(page, 'overview');
  await click(page, 'Дописать траты');
  await page.getByRole('heading', { level: 1, name: 'Новая операция' }).waitFor();
  assert.equal(await page.locator('#date').inputValue(), day(14));
  await page.getByText('14–21 декабря').waitFor();
  await page.locator('#amount').fill('50');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  await tab(page, 'overview');
  await page.locator('#balance').waitFor();
  assert.equal(await card.count(), 0);
  assert.deepEqual(errors, []);
});

test('мало данных: вместо прогноза — чего не хватает; «Дни без трат» перерыв не считают', async (t) => {
  const { page } = await open(t);
  await load(page, data([op(day(11)), op(day(13))]));
  await tab(page, 'overview');
  assert.match(await plain(page.locator('#forecast')), /хотя бы 7 дней.*Сейчас таких дней: 3/);
  await tab(page, 'goals');
  assert.equal(await page.locator('#quiet-count').textContent(), '1');
  assert.equal(await page.locator('#quiet-streak').textContent(), '0');
  assert.match(await plain(page.locator('#quiet-card')), /без записей: 7/);
});

test('итог недели: закрывается, отмена возвращает, в «Функциях» выключается', async (t) => {
  const { page, errors } = await open(t);
  await load(page, data([op(day(1)), ...Array.from({ length: 14 }, (_, i) => op(day(7 + i), i < 7 ? 20000 : 10000)), op(day(15), 5000, 'fun')]));
  await tab(page, 'overview');
  const card = page.locator('#week');
  const text = await plain(card);
  assert.match(text, /Итог недели.*750 ₴.*На 650 ₴ меньше.*Еда.*700 ₴.*Кино.*50 ₴.*Можно в день/);
  await click(page, 'Закрыть итог');
  await message(page, 'Итог недели закрыт');
  assert.equal(await card.count(), 0);
  await undo(page);
  await card.waitFor();
  await tab(page, 'more');
  await page.locator('a[href="#features"]').click();
  await openGroups(page);
  await page.locator('#feature-week').uncheck();
  await tab(page, 'overview');
  await page.locator('#balance').waitFor();
  assert.equal(await card.count(), 0);
  assert.deepEqual(errors, []);
});

test('путь нового пользователя: старт, 5 трат, правка, отмена, перезагрузка, +8 дней, новый месяц', async (t) => {
  const { page, url, errors } = await open(t);
  await page.goto(`${url}#start`);
  await page.getByRole('heading', { level: 1, name: 'Добро пожаловать' }).waitFor();
  await click(page, 'Настроить');
  for (let step = 1; step < 5; step += 1) {
    await page.getByText(`Шаг ${step} из 5`).waitFor();
    await click(page, 'Дальше');
  }
  await click(page, 'Готово');
  await message(page, 'Начальная настройка');
  const operations = () => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.operations);
  const type = async (line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };
  for (const [i, line] of ['еда 100 картой', 'транспорт 40 картой', 'еда 60 картой вчера', 'развлечения 200 картой', 'еда 1 240,50 картой'].entries()) {
    await tab(page, 'overview');
    await type(line);
    await page.waitForFunction((n) => document.querySelector('#amount') || JSON.parse(localStorage.getItem('iron-budget:data')).data.operations.length > n, i);
    if ((await operations()).length === i) await click(page, 'Сохранить');
    await page.waitForFunction((n) => JSON.parse(localStorage.getItem('iron-budget:data')).data.operations.length > n, i);
  }
  await page.locator('#message', { hasText: /1\s240,50/ }).waitFor();
  assert.deepEqual((await operations()).map((o) => o.amount), [10000, 4000, 6000, 20000, 124050]);
  await page.evaluate((id) => { location.hash = `edit/${id}`; }, (await operations())[1].id);
  await page.locator('#amount').fill('45');
  await click(page, 'Сохранить');
  await message(page, 'Изменено');
  await undo(page);
  await message(page, 'Отменено');
  await page.goto(`${url}#overview`);
  await page.reload();
  await page.locator('#balance').waitFor();
  assert.deepEqual((await operations()).map((o) => o.amount).sort((a, b) => a - b), [4000, 6000, 10000, 20000, 124050]);
  assert.equal(await page.locator('#pause').count(), 0);

  await page.clock.setFixedTime(new Date('2026-12-29T10:00:00Z'));
  await page.reload();
  await page.locator('#pause', { hasText: 'Не было записей 8 дней' }).waitFor();
  assert.match(await plain(page.locator('#forecast')), /Сейчас таких дней: 2/);

  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00Z'));
  await page.reload();
  await page.locator('#pause', { hasText: 'Не было записей 15 дней' }).waitFor();
  assert.equal(await page.locator('#month').textContent(), 'Январь 2027');
  assert.equal(await page.locator('#week').count(), 0);
  await click(page, 'Трат не было');
  await message(page, 'трат не было');
  assert.match(await plain(page.locator('#forecast')), /Прогноз на 31 января/);
  assert.equal((await operations()).length, 5);
  assert.deepEqual(errors, []);
});
