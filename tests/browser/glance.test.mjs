// «Обзор» и «Операции»: как это видит человек
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);
const titles = (page) => page.locator('#content h2').allTextContents();
const PHONE = { viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true };
const op = (id, date, amount, rest = {}) => ({ id, type: 'expense', date, amount, base: amount, currency: 'UAH', accountId: 'a1', toAccountId: null, categoryId: 'food', note: '', ...rest });
const fits = (page) => page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; });

test('«Обзор»: сегодня — первым и крупнее, последние записи, подробности в «Отчётах»', async (t) => {
  const { page, errors } = await open(t, PHONE);
  const data = sample();
  data.operations.push(op('k', '2026-12-21', 8550, { note: 'кофе' }), op('f', '2026-12-20', 1000, { categoryId: 'fun' }));
  await load(page, data);
  await tab(page, 'overview');
  const list = await titles(page);
  assert.ok(list.indexOf('Остаток') > 0 && /Сегодня/.test(list[0]), list.join());
  for (const name of ['Расходы по дням', 'Крупные траты', 'Итоги месяца']) assert.ok(!list.includes(name), name);
  const size = (id) => page.locator(id).evaluate((n) => parseFloat(getComputedStyle(n).fontSize));
  assert.ok(await size('#allowance') > await size('#balance'));
  assert.ok(await page.locator('#balance .cents').evaluate((n) => parseFloat(getComputedStyle(n).fontSize) < parseFloat(getComputedStyle(n.parentElement).fontSize) * 0.6));
  assert.equal(await page.locator('#last .op').count(), 3);
  assert.match(await plain(page.locator('#last .op').first()), /^КофеСегодня · Еда−85,50 ₴/);
  await page.getByRole('link', { name: 'Отчёты за месяц и год' }).click();
  await page.getByRole('heading', { level: 1, name: 'Отчёты' }).waitFor();
  for (const name of ['Расходы по дням', 'Крупные траты', 'Итоги месяца', 'Расходы по категориям']) assert.ok((await titles(page)).includes(name), name);
  await page.setViewportSize({ width: 320, height: 568 });
  await settle(page);
  assert.ok(await fits(page));
  assert.deepEqual(errors, []);
});

test('ноль объяснён, лимит ведёт к операциям', async (t) => {
  const { page } = await open(t, PHONE);
  const data = sample();
  data.operations.push(op('p', '2026-12-01', 1000000, { type: 'income', categoryId: 'pay' }), op('x', '2026-12-05', 200000));
  await load(page, data);
  await tab(page, 'overview');
  assert.match(await plain(page.locator('#zero')), /Лимиты на месяц израсходованы: 2 373,45 ₴ из 1 100 ₴\. Больше всего сверх лимита «Еда» — на 1 123,45 ₴/);
  await page.getByRole('link', { name: 'Изменить лимиты' }).click();
  await page.getByRole('heading', { level: 1, name: 'Лимиты на месяц' }).waitFor();
  await tab(page, 'overview');
  await page.locator('#warnings a.row').first().click();
  await page.locator('#found', { hasText: 'Найдено' }).waitFor();
});

test('1-го числа: итог месяца вместо пустых сравнений', async (t) => {
  const { page } = await open(t, PHONE);
  await page.clock.setFixedTime(new Date(2027, 0, 1, 10));
  await load(page, sample());
  await tab(page, 'overview');
  const card = page.locator('#month-end');
  assert.match(await plain(card), /Итог месяца: декабрь 2026Потрачено 873,45 ₴/);
  assert.equal(await page.locator('#versus').count(), 0);
  await page.locator('#early', { hasText: '4-го числа' }).waitFor();
  await click(page, 'Подробнее');
  await page.locator('#month', { hasText: 'Декабрь 2026' }).waitFor(); // страница сменяется не сразу
  await tab(page, 'overview');
  await click(page, 'Закрыть итог');
  await message(page, 'Итог месяца закрыт');
  assert.equal(await card.count(), 0);
});

test('поиск за всё время; после удаления записи 2030 года — текущий месяц', async (t) => {
  const { page, errors } = await open(t, PHONE);
  const data = sample();
  data.operations.push(op('far', '2030-05-05', 100, { note: 'ошибка' }), op('old', '2025-02-02', 100, { note: 'обед' }), op('t', '2026-12-21', 100), op('y', '2026-12-20', 100));
  await load(page, data);
  await tab(page, 'operations');
  assert.deepEqual((await titles(page)).filter((x) => /Сегодня|Вчера/.test(x)), ['Сегодня', 'Вчера']);
  await page.locator('#search').fill('обед');
  await page.locator('#found', { hasText: 'Найдено: 2' }).waitFor();
  assert.ok((await titles(page)).includes('2 февраля 2025, воскресенье'));
  await click(page, 'Только декабрь 2026: 1');
  await page.locator('#found', { hasText: 'Найдено: 1' }).waitFor();
  await click(page, 'Сбросить поиск и фильтры');
  await page.locator('[aria-label="Следующий месяц"]').click();
  await page.locator('#month', { hasText: 'Май 2030' }).waitFor();
  await page.locator('[data-op="far"]').click();
  await click(page, 'Удалить операцию');
  await message(page, 'Удалено');
  assert.equal(await page.locator('#month').textContent(), 'Декабрь 2026');
  assert.deepEqual(errors, []);
});

test('смахивание: влево удаляет, вправо повторяет, прокрутка и короткий жест ничего не делают', async (t) => {
  const { page, errors } = await open(t, PHONE);
  const data = sample();
  data.operations.push(op('k', '2026-12-20', 8500, { note: 'кофе' }));
  await load(page, data);
  await tab(page, 'operations');
  await page.locator('#swipe-hint').waitFor();
  await settle(page);
  const touch = await page.context().newCDPSession(page);
  const swipe = async (dx, dy = 0) => {
    const b = await page.locator('[data-swipe="k"]').boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i += 1) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const has = async () => (await saved(page)).operations.some((o) => o.id === 'k');
  await swipe(-60);
  await swipe(-40, 150);
  assert.ok(await has());
  assert.equal(await page.locator('h1').textContent(), 'Операции');
  await page.locator('#content').evaluate((c) => { c.scrollTop = 0; });
  await settle(page);
  await swipe(-170);
  await message(page, 'Удалено: Еда, 85');
  assert.ok(!await has());
  assert.equal(await page.locator('#swipe-hint').count(), 0, 'научился — подсказка ушла');
  await page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
  await message(page, 'Отменено');
  await settle(page);
  await swipe(170);
  await page.getByRole('heading', { level: 1, name: 'Новая операция' }).waitFor();
  assert.deepEqual([await page.locator('#amount').inputValue(), await page.locator('#date').inputValue()], ['85', '2026-12-21']);
  assert.deepEqual(errors, []);
});

test('несколько записей: сменить категорию, удалить, отменить одним нажатием', async (t) => {
  const { page, errors } = await open(t, { ...PHONE, viewport: { width: 320, height: 568 } });
  const data = sample();
  data.operations.push(op('a', '2026-12-20', 100), op('b', '2026-12-20', 200), op('c', '2026-12-20', 300, { categoryId: 'other' }));
  await load(page, data);
  await tab(page, 'operations');
  await click(page, 'Выбрать');
  for (const id of ['a', 'b']) await page.locator(`[data-pick="${id}"]`).check();
  assert.match(await plain(page.locator('#picked')), /Выбрано: 2 · расход 3 ₴/);
  await settle(page);
  assert.ok(await fits(page));
  await page.locator('.picked select').selectOption({ label: 'Кино' });
  await message(page, 'Категория «Кино», записей: 2');
  assert.deepEqual((await saved(page)).operations.slice(-3).map((o) => o.categoryId), ['fun', 'fun', 'other']);
  await click(page, 'Выбрать');
  await click(page, 'Отметить все');
  await page.locator('#search').fill('кино');
  assert.match(await plain(page.locator('#picked')), /Выбрано: 3/, 'невидимое не выбрано');
  await click(page, 'Удалить');
  await message(page, 'Удалено записей: 3');
  assert.equal((await saved(page)).operations.length, 5);
  await page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
  await message(page, 'Отменено');
  assert.equal((await saved(page)).operations.length, 8);
  assert.deepEqual(errors, []);
});
