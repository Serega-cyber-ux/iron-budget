import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab, openGroups } from './helpers.mjs';
import { sample } from '../sample.mjs';

const go = async (page, id) => { await page.evaluate((x) => { location.hash = x; }, id); await page.locator('.back').waitFor(); };
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const flip = async (page, name, on) => { await page.getByRole('checkbox', { name, exact: true }).setChecked(on); await message(page, `${name}: ${on ? 'включено' : 'выключено'}`); };
// После сохранения приложение само возвращается в «Ещё»
const saveOrder = async (page) => { await page.getByRole('button', { name: 'Сохранить', exact: true }).click(); await page.locator('h1', { hasText: 'Ещё' }).waitFor(); };
const panel = (page) => page.locator('#nav a').allTextContents();

const EXTRA = ['Откладывать каждый месяц', 'Инвестиции', 'Подушка безопасности', 'Хочу купить', 'Дни без трат', 'Сколько остаётся', 'Закалка'];

function full() {
  const data = sample();
  data.goals = [{ id: 'g', name: 'Отпуск', target: 100000, currency: 'UAH', saved: 5000, accountId: null, date: null }];
  data.payments = [{ id: 'p', type: 'expense', name: 'Интернет', amount: 32000, currency: 'UAH', accountId: 'a1', categoryId: 'other', every: 'month', next: '2026-12-22', day: 22, archived: false }];
  data.debts = [{ id: 'd', direction: 'owe', name: 'Друг', amount: 10000, date: null, note: '', repaid: [] }];
  data.settings.push({ id: 'rates', value: { USD: 400000, EUR: null, at: '2026-12-01' } });
  return data;
}

test('выключил — пропало отовсюду, включил — всё на месте', async (t) => {
  const { page, errors } = await open(t);
  await load(page, full());
  await go(page, 'features');
  await openGroups(page);
  await flip(page, 'Бюджет', false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'feature-budget');
  await page.getByText('Сохранено записей: 2').waitFor();
  assert.ok(!(await panel(page)).includes('Бюджет'));
  await flip(page, 'Цели', false);
  assert.ok((await panel(page)).includes('Планы'));
  await flip(page, 'Будущие платежи', false);
  for (const name of EXTRA) await flip(page, name, false);
  await flip(page, 'Валюты', false);
  await flip(page, 'Синхронизация', false);
  await flip(page, 'Уведомления', false);
  await flip(page, 'Код на экран', false);
  await page.reload();
  await page.locator('.back').waitFor();
  assert.deepEqual(await panel(page), ['Обзор', 'Операции', 'Добавить', 'Долги', 'Ещё']);

  await tab(page, 'overview');
  const words = await page.locator('#content').textContent();
  for (const x of ['Интернет', 'Сегодня ещё можно', 'Следите за лимитами']) assert.ok(!words.includes(x), x);
  await tab(page, 'goals');
  assert.deepEqual(await page.locator('h1, h2').allTextContents(), ['Долги', 'Долги']);
  await tab(page, 'add');
  assert.equal(await page.getByRole('radio', { name: '$' }).count(), 0);
  await page.locator('#amount').fill('5000');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.getByRole('button', { name: 'Всё верно, сохранить', exact: true }).click(); // больше, чем на счёте
  await message(page, 'Добавлено');
  assert.ok(!(await page.locator('#message').textContent()).includes('имит'));
  await tab(page, 'more');
  const menu = await page.locator('.menu').allTextContents();
  assert.ok(!/Курсы|Синхр|Уведомл|Код на экран/.test(menu.join()));
  assert.match(menu.join(), /выключено: 14/);

  // Лимит не теряется, даже если править категорию при выключенном бюджете
  await go(page, 'category/food');
  assert.equal(await page.locator('#limit').count(), 0);
  await page.locator('#name').fill('Продукты');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await message(page, 'Продукты');

  // По прямой ссылке — предложение включить
  await page.evaluate(() => { location.hash = 'budget'; });
  await page.getByRole('heading', { name: 'Функция выключена' }).waitFor();
  await page.getByRole('button', { name: 'Включить', exact: true }).click();
  await message(page, 'Бюджет: включено');
  await page.getByText('Лимиты на месяц').waitFor();
  assert.match(await page.locator('#content').textContent(), /Продукты.*из 1\s000/);

  await go(page, 'features');
  await openGroups(page);
  for (const name of ['Цели', 'Будущие платежи', 'Валюты', 'Синхронизация', 'Уведомления', 'Код на экран']) await flip(page, name, true);
  await tab(page, 'goals');
  for (const x of ['Отпуск', 'Интернет', 'Друг']) await page.getByText(x, { exact: true }).first().waitFor();
  assert.deepEqual(errors, []);
});

test('выключение можно отменить; порядок разделов не сбивается', async (t) => {
  const { page } = await open(t);
  await go(page, 'order-nav');
  await page.getByRole('button', { name: 'Выше: Бюджет' }).click();
  await saveOrder(page);
  const before = await panel(page);
  await go(page, 'features');
  await openGroups(page);
  await flip(page, 'Бюджет', false);
  await go(page, 'order-nav');
  await page.getByText('Функция выключена').waitFor();
  await saveOrder(page);
  await go(page, 'features');
  await openGroups(page);
  await flip(page, 'Бюджет', true);
  assert.deepEqual(await panel(page), before);
  await flip(page, 'Долги', false);
  await page.locator('#message button').click();
  await message(page, 'Отменено');
  assert.ok(await page.getByRole('checkbox', { name: 'Долги' }).isChecked());
});

test('код на экран нельзя обойти, выключив функцию', async (t) => {
  const { page } = await open(t);
  await go(page, 'lock');
  await page.locator('#code').fill('1379');
  await page.locator('#again').fill('1379');
  await page.locator('#answer').fill('кот');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await message(page, 'Код включён');
  await go(page, 'features');
  await openGroups(page);
  assert.ok(await page.getByRole('checkbox', { name: 'Код на экран' }).isDisabled());
  await page.getByRole('link', { name: 'Открыть «Код на экран»' }).click();
  await page.locator('#current').waitFor();
});
