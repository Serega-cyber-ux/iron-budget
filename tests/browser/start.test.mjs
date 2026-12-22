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
  await page.locator('#start-a1').fill('много');
  await click(page, 'Дальше');
  await page.getByRole('alert').getByText('это число').waitFor();
  await page.locator('#start-a1').fill('1500');
  await settle(page);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; }));
  await click(page, 'Дальше');
  await page.getByText('Шаг 2 из 3').waitFor();
  await page.getByRole('checkbox', { name: 'Долги' }).uncheck();
  await click(page, 'Дальше');
  await click(page, 'Назад');
  assert.ok(!(await page.getByRole('checkbox', { name: 'Долги' }).isChecked()), 'выбор помнится');
  await click(page, 'Дальше');
  await page.locator('#limit-e1').fill('6000');
  await click(page, 'Готово');
  await page.locator('#message', { hasText: 'Начальная настройка' }).waitFor();
  assert.match(await page.locator('#balance').textContent(), /1\s500/);
  await page.reload();
  await title(page, 'Обзор');
  await tab(page, 'budget');
  await page.getByText('Лимиты на месяц').waitFor();
  assert.deepEqual(errors, []);
});

test('пропустить: сразу главный экран, при следующем запуске не спрашивает', async (t) => {
  const { page, url } = await first(t);
  await click(page, 'Пропустить');
  await title(page, 'Обзор');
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
