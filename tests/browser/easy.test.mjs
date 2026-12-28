// Первый запуск и быстрая запись: как это видит человек
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, load, open, settle, setup, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);
const PHONE = { viewport: { width: 430, height: 932 }, hasTouch: true };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const fits = (page) => page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; });

async function first(t, options = PHONE) {
  const env = await setup(t, options);
  await env.page.clock.setFixedTime(NOW);
  await env.page.goto(env.url);
  await env.page.getByRole('button', { name: 'Настроить', exact: true }).waitFor();
  return env;
}

test('новичок: польза, зарплата, первая трата одной строкой без формы', async (t) => {
  const { page, errors } = await first(t);
  await page.getByRole('heading', { name: 'Узнайте, сколько можно потратить сегодня' }).waitFor();
  assert.equal(await page.locator('#home-hint').count(), 0, 'не телефон — без подсказки');
  await click(page, 'Настроить');
  await page.locator('#start-a2').fill('12000');
  for (let i = 0; i < 3; i += 1) await click(page, 'Дальше');
  await page.locator('#salary').fill('30000');
  await click(page, 'Дальше');
  await page.getByRole('alert').getByText(/какого числа/).waitFor();
  await page.locator('#payday').fill('5');
  await click(page, 'Дальше');
  await page.locator('#start-total').fill('6200');
  await click(page, 'Готово');
  await message(page, 'Готово');
  await page.getByRole('heading', { name: 'Запишите первую трату' }).waitFor();
  assert.match(await plain(page.locator('#content')), /Остаток12 000 ₴.*Сегодня ещё можно/);
  await click(page, 'кофе 85');
  assert.equal(await page.locator('#quick').inputValue(), 'кофе 85');
  assert.equal(await page.evaluate(() => document.getSelection().toString() || document.activeElement.value.slice(document.activeElement.selectionStart)), '85');
  await page.locator('#quick').press('Enter');
  await message(page, 'Записано: 85');
  assert.match(await plain(page.locator('#message')), /Еда, Карта monobank.*Сегодня ещё можно \d/);
  const data = await saved(page);
  assert.deepEqual([data.operations.length, data.payments[0].next], [1, '2027-01-05']);
  await page.locator('#top-expenses').waitFor();
  assert.deepEqual(errors, []);
});

test('ничего не указал: счета видны, понятно, что делать', async (t) => {
  const { page } = await first(t);
  await click(page, 'Пропустить');
  await page.getByRole('link', { name: 'Указать, сколько денег сейчас' }).waitFor();
  assert.match(await plain(page.locator('.accounts')), /Наличные.*Карта/);
  await page.getByRole('heading', { name: 'Запишите первую трату' }).waitFor();
});

test('iPhone в Safari: подсказка про экран «Домой», закрывается насовсем', async (t) => {
  const { page } = await first(t, { ...PHONE, viewport: { width: 320, height: 568 }, userAgent: IPHONE });
  await click(page, 'Настроить');
  await page.locator('#home-hint', { hasText: 'Поделиться' }).waitFor();
  await settle(page);
  assert.ok(await fits(page));
  await click(page, 'Продолжить здесь');
  assert.equal(await page.locator('#home-hint').count(), 0);
  await page.reload();
  await click(page, 'Настроить');
  await page.getByText('Шаг 1 из 5').waitFor();
  assert.equal(await page.locator('#home-hint').count(), 0);
});

test('форма: знаки калькулятора, день одним касанием, «записать ещё»', async (t) => {
  const { page, errors } = await open(t, { ...PHONE, viewport: { width: 320, height: 568 } });
  await load(page, sample());
  await tab(page, 'add');
  assert.ok(!(await page.locator('#quick').isVisible()), 'быстрый ввод свёрнут');
  await page.locator('#amount').fill('120');
  await click(page, 'Плюс');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'amount', 'клавиатура на месте');
  await page.keyboard.type('45,50');
  assert.equal(await plain(page.locator('#sum-result')), '= 165,50 ₴');
  await click(page, 'Посчитать');
  assert.equal(await page.locator('#amount').inputValue(), '165,50');
  await click(page, 'Вчера');
  assert.equal(await page.locator('#date').inputValue(), '2026-12-20');
  assert.equal(await page.getByRole('button', { name: 'Вчера', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.locator('#date').fill('2026-12-19');
  assert.equal(await page.getByRole('button', { name: 'Позавчера' }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('radio', { name: 'Еда', exact: true }).check();
  await settle(page);
  assert.ok(await fits(page));
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.keys button, .day-chips button')].every((b) => b.getBoundingClientRect().height >= 44 && b.scrollWidth <= b.clientWidth + 1)));
  await click(page, 'Сохранить и записать ещё');
  await message(page, 'Добавлено');
  await page.getByRole('heading', { level: 1, name: 'Новая операция' }).waitFor();
  assert.deepEqual([await page.locator('#amount').inputValue(), await page.locator('#date').inputValue()], ['', '2026-12-19']);
  await page.waitForFunction(() => document.activeElement.id === 'amount');
  await page.locator('#amount').fill('10');
  await page.getByRole('radio', { name: 'Еда', exact: true }).check();
  await click(page, 'Сохранить');
  await page.getByRole('heading', { level: 1, name: 'Операции' }).waitFor();
  assert.deepEqual((await saved(page)).operations.slice(-2).map((o) => [o.amount, o.date]), [[16550, '2026-12-19'], [1000, '2026-12-19']]);
  assert.deepEqual(errors, []);
});

test('чек на две категории: одна отмена убирает всё', async (t) => {
  const { page, errors } = await open(t, { ...PHONE, viewport: { width: 320, height: 568 } });
  await load(page, sample());
  await tab(page, 'add');
  await page.locator('#amount').fill('500');
  await page.getByRole('radio', { name: 'Еда', exact: true }).check();
  await click(page, 'Разделить чек по категориям');
  await page.locator('#part-0').fill('600');
  assert.match(await plain(page.locator('#split-rest')), /больше чека на 100/);
  await page.locator('#part-0').fill('120');
  await page.locator('#part-category-0').selectOption({ label: 'Кино' });
  assert.match(await plain(page.locator('#split-rest')), /«Еда»: 380 ₴/);
  await settle(page);
  assert.ok(await fits(page));
  await click(page, 'Сохранить');
  await message(page, 'чек на части (2)');
  assert.deepEqual((await saved(page)).operations.slice(-2).map((o) => [o.categoryId, o.amount]), [['food', 38000], ['fun', 12000]]);
  await page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
  await message(page, 'Отменено');
  assert.equal((await saved(page)).operations.length, 5);
  assert.deepEqual(errors, []);
});

test('основной счёт выбирают в «Счетах»; шаблон дважды — предупреждение', async (t) => {
  const { page } = await open(t, PHONE);
  const data = sample();
  data.accounts.push({ id: 'cash', name: 'Наличные', currency: 'UAH', start: 80000, archived: false });
  data.settings.push({ id: 'tpl:a', value: { name: 'Кофе', type: 'expense', amount: 8500, currency: 'UAH', accountId: 'a1', toAccountId: null, categoryId: 'food', note: 'кофе', at: 1 } });
  await load(page, data);
  await page.evaluate(() => { location.hash = 'accounts'; });
  await page.locator('#main').selectOption({ label: 'Наличные' });
  await message(page, 'Основной счёт: «Наличные»');
  await tab(page, 'overview');
  await page.locator('[data-template]').click();
  await message(page, 'Добавлено: Кофе');
  assert.doesNotMatch(await plain(page.locator('#message')), /раз за сегодня/);
  await page.locator('[data-template]').click();
  await message(page, '2-й раз за сегодня');
  await page.locator('#quick').fill('хлеб 30');
  await page.locator('#quick').press('Enter');
  await message(page, 'Записано: 30');
  assert.equal((await saved(page)).operations.at(-1).accountId, 'cash');
});
