import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, load, open, settle, setup, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const title = (page, text) => page.locator('h1', { hasText: text }).waitFor();

async function first(t, options) {
  const env = await setup(t, options);
  await env.page.clock.setFixedTime(NOW);
  await env.page.goto(env.url);
  await title(env.page, 'Добро пожаловать');
  return env;
}

test('первый запуск: пройти до конца, всё записано, больше не появляется', async (t) => {
  const { page, errors } = await first(t, { viewport: { width: 320, height: 568 } });
  await click(page, 'Настроить');
  await page.locator('#start-a1').fill('много');
  await click(page, 'Дальше');
  await page.getByRole('alert').getByText('это число').waitFor();
  await page.locator('#start-a1').fill('1500');
  await settle(page);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; }));
  await click(page, 'Дальше');
  await click(page, 'Дальше');
  await page.getByText('Шаг 3 из 5').waitFor();
  // Сразу видны только три выбора
  assert.deepEqual(await page.locator('.features .body:visible').evaluateAll((list) => list.map((x) => x.firstChild.textContent)), ['Лимиты', 'Будущие платежи', 'Накопления']);
  await page.getByText('Показать все функции').click();
  for (const name of ['Инвестиции', 'Подушка безопасности', 'Хочу купить', 'Дни без трат']) assert.ok(!(await page.getByRole('checkbox', { name }).isChecked()), name);
  await page.getByRole('checkbox', { name: 'Накопления' }).uncheck();
  await page.getByRole('checkbox', { name: 'Долги' }).uncheck();
  await click(page, 'Дальше');
  await click(page, 'Назад');
  assert.ok(!(await page.getByRole('checkbox', { name: 'Долги' }).isChecked()), 'выбор помнится');
  await click(page, 'Дальше');
  const fields = () => page.locator('form .field:visible').evaluateAll((list) => list.map((x) => x.textContent));
  assert.deepEqual(await fields(), ['Зарплата, ₴', 'Какого числа']);
  await click(page, 'Дальше');
  assert.deepEqual(await fields(), ['Всего на месяц, ₴']);
  await page.getByText('Лимиты по категориям').click();
  await page.locator('#limit-e3').fill('много');
  await click(page, 'Готово');
  await page.getByRole('alert').getByText('Дом').waitFor();
  assert.ok(await page.locator('#limit-e3').isVisible(), 'ошибка не прячется вместе с полем');
  await page.locator('#limit-e3').fill('');
  await page.locator('#limit-e1').fill('6000');
  await click(page, 'Готово');
  await page.locator('#message', { hasText: 'Начальная настройка' }).waitFor();
  assert.match(await page.locator('#balance').textContent(), /1\s500/);
  await page.reload();
  await title(page, 'Обзор');
  const off = await page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.settings.find((s) => s.id === 'features').value.off);
  assert.deepEqual(off.sort(), ['cushion', 'debts', 'goals', 'invest', 'quiet', 'save', 'steel', 'wishes', 'work']);
  await tab(page, 'budget');
  await page.getByText('Лимиты на месяц').waitFor();
  assert.deepEqual(errors, []);
});

test('пропустить: сразу главный экран, при следующем запуске не спрашивает', async (t) => {
  const { page, url } = await first(t);
  await click(page, 'Пропустить');
  await title(page, 'Обзор');
  await tab(page, 'goals');
  await page.getByRole('heading', { name: 'Будущие платежи' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Хочу купить' }).count(), 0);
  await page.goto('about:blank');
  await page.goto(url);
  await title(page, 'Обзор');
});

test('у кого есть данные, знакомства не видит, и по ссылке оно ничего не меняет', async (t) => {
  const { page, url } = await open(t);
  await load(page, sample());
  await page.goto('about:blank');
  await page.goto(url);
  await title(page, 'Обзор');
  await page.evaluate(() => { location.hash = 'start'; });
  await page.getByText('Приложение уже настроено').waitFor();
});

test('без прошлого периода нет «было 0» и сравнения; «Итоги месяца» сворачиваются и помнят это', async (t) => {
  const { page, errors } = await open(t);
  const data = sample();
  data.operations = data.operations.filter((o) => o.date > '2026-12');
  await load(page, data);
  await tab(page, 'overview');
  const text = () => page.locator('#content').textContent();
  await page.locator('#top-expenses').waitFor();
  assert.doesNotMatch(await text(), /было\s\d|«Было»/);
  await page.getByRole('link', { name: 'Отчёты за месяц и год' }).click();
  await page.getByRole('link', { name: 'Статистика за год' }).click();
  await page.locator('#year-expense').waitFor();
  assert.doesNotMatch(await text(), /было\s\d/);

  await tab(page, 'overview');
  await page.getByRole('link', { name: 'Отчёты за месяц и год' }).click();
  await page.locator('#average').waitFor();
  await page.locator('summary', { hasText: 'Итоги месяца' }).click();
  await page.locator('#average').waitFor({ state: 'hidden' });
  // Браузер сообщает о сворачивании чуть позже, чем прячет
  await page.waitForFunction(() => localStorage.getItem('iron-budget:folded') === '1');
  await page.reload();
  await page.locator('summary', { hasText: 'Итоги месяца' }).waitFor();
  assert.ok(!(await page.locator('#average').isVisible()), 'после перезапуска свёрнуто');
  await page.locator('summary', { hasText: 'Итоги месяца' }).click();
  await page.locator('#average').waitFor();

  // Прошлый месяц есть, но этой категории в нём не было
  data.operations.push({ ...data.operations[0], id: 'nov', categoryId: 'fun', date: '2026-11-10' });
  data.operations.push({ ...data.operations[0], id: 'oct', categoryId: 'fun', date: '2026-10-10' }); // ноябрь записан целиком
  await tab(page, 'more');
  await load(page, data);
  await tab(page, 'overview');
  await page.locator('#versus').waitFor();
  assert.match(await text(), /было\s123,45/);
  assert.doesNotMatch(await text(), /было\s0/);
  assert.deepEqual(errors, []);
});
