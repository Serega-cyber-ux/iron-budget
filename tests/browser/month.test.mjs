// «Бюджет» и «Планы»: общий лимит, месяц от зарплаты, перенос, подсказка, «Копилка», закрытые долги.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const plain = async (locator) => (await locator.innerText()).replace(/\s+/g, ' ');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const op = (id, date, amount, categoryId = 'food', rest = {}) => ({ ...sample().operations[1], id, note: '', date, amount, base: amount, categoryId, ...rest });
const phone = { viewport: { width: 430, height: 932 } };

test('один общий лимит: сумма на день сразу есть, траты без своего лимита считаются', async (t) => {
  const { page, errors } = await open(t, phone);
  const data = sample();
  data.categories.forEach((c) => { c.limit = null; });
  data.operations = [op('in', '2026-12-01', 5000000, 'pay', { type: 'income' })];
  await load(page, data);
  await tab(page, 'budget');
  await page.getByRole('link', { name: 'Задать лимиты' }).click();
  await page.locator('#total').fill('сто');
  await click(page, 'Сохранить');
  await page.getByRole('alert').getByText('Всего на месяц').waitFor();
  await page.locator('#total').fill('11000');
  await click(page, 'Сохранить');
  await message(page, 'Лимиты сохранены');
  assert.match(await plain(page.locator('#limits-list')), /Всего 0 ₴ из 11 000 ₴/);
  await tab(page, 'add');
  await page.getByRole('radio', { name: 'Другое' }).check();
  await page.locator('#amount').fill('9000');
  await click(page, 'Сохранить');
  await page.locator('#message', { hasText: 'До лимита 2 000' }).waitFor();
  await tab(page, 'overview');
  assert.match(await plain(page.locator('#warnings')), /Всего.*Почти исчерпан, осталось 2 000 ₴/);
  await tab(page, 'more');
  await page.locator('#content').getByRole('button', { name: 'Отменить' }).click();
  await message(page, 'Отменено');
  assert.deepEqual(errors, []);
});

test('месяц от зарплаты: период в заголовке, переключатель листает периоды, перенос виден', async (t) => {
  const { page, errors } = await open(t, phone);
  const data = sample();
  data.operations = [op('in', '2026-11-01', 5000000, 'pay', { type: 'income' }), op('a', '2026-12-04', 30000), op('b', '2026-12-06', 10000)];
  await load(page, data);
  await tab(page, 'budget');
  await page.getByRole('link', { name: 'Изменить лимиты' }).click();
  await page.locator('#day').selectOption('5');
  await page.getByRole('radio', { name: 'Да' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Лимиты сохранены');
  assert.equal(await plain(page.locator('#month')), '5 декабря – 4 января');
  assert.match(await plain(page.locator('#limits-list')), /Еда 100 ₴ из 1 000 ₴/);
  await page.getByRole('button', { name: 'Предыдущий месяц' }).click();
  assert.equal(await plain(page.locator('#month')), '5 ноября – 4 декабря');
  assert.match(await plain(page.locator('#limits-list')), /Еда 300 ₴ из 1 000 ₴/);
  // 3 января период ещё декабрьский, 5-го — новый, с остатком прошлого
  await page.clock.setFixedTime(new Date('2027-01-03T10:00:00Z'));
  await page.reload();
  await page.locator('#month', { hasText: '5 декабря' }).waitFor();
  await page.locator('#allowance').waitFor();
  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00Z'));
  await page.reload();
  await page.locator('#month', { hasText: '5 января' }).waitFor();
  assert.match(await plain(page.locator('#limits-list')), /Еда 0 ₴ из 1 900 ₴ .*перенесено 900 ₴/);
  assert.deepEqual(errors, []);
});

test('нет записей много дней: сумма на день помечена, «трат не было» снимает пометку', async (t) => {
  const { page } = await open(t, phone);
  const data = sample();
  data.operations = [op('in', '2026-12-01', 5000000, 'pay', { type: 'income' }), op('a', '2026-12-09', 100)];
  await load(page, data);
  await tab(page, 'budget');
  assert.equal(await plain(page.locator('#inexact')), '⚠ Неточно: нет записей за 19 дней. Последний перерыв — 10–21 декабря.');
  await tab(page, 'overview');
  await page.locator('#pause').waitFor();
  assert.equal(await page.getByRole('button', { name: /Трат не было/ }).count(), 1, 'кнопки не повторяются');
  assert.equal(await plain(page.locator('#inexact')), '⚠ Неточно: нет записей за 19 дней');
  await tab(page, 'budget');
  await page.getByRole('button', { name: 'Трат не было' }).click();
  await message(page, 'трат не было');
  assert.equal(await plain(page.locator('#inexact')), '⚠ Неточно: нет записей за 7 дней. Последний перерыв — 2–8 декабря.');
  await page.getByRole('button', { name: 'Трат не было' }).click();
  await page.locator('#inexact').waitFor({ state: 'detached' });
});

test('лимиты от дохода: считаются, объясняются и до сохранения ничего не меняют', async (t) => {
  const { page } = await open(t, phone);
  await load(page, sample());
  await page.evaluate(() => { location.hash = 'limits'; });
  await page.locator('#income').fill('');
  await click(page, 'Посчитать от дохода');
  await page.getByRole('alert').getByText('Укажите доход').waitFor();
  await page.locator('#income').fill('30000');
  await click(page, 'Посчитать от дохода');
  assert.match(await plain(page.locator('#hint')), /27 000 ₴: из дохода вычли 3 000 ₴, десятую часть/);
  assert.equal((await page.locator('#total').inputValue()).replace(/\s/g, ''), '27000');
  await page.getByRole('link', { name: 'Отмена' }).click();
  assert.match(await plain(page.locator('#limits-list')), /из 1 100 ₴/);
});

test('пустые платежи — пример и одна кнопка; один платёж не повторяется несколько раз', async (t) => {
  const { page } = await open(t, phone);
  const data = sample();
  data.operations = data.operations.filter((o) => o.date < '2026-12-21');
  await load(page, data);
  await page.evaluate(() => { location.hash = 'ahead'; });
  await page.getByText('Пока ничего не запланировано').waitFor();
  assert.equal(await page.locator('.page .card').count(), 1);
  assert.equal(await page.locator('.page .button').count(), 1);
  data.payments = [{ id: 'p', type: 'expense', name: 'Аренда', amount: 930000, currency: 'UAH', accountId: 'a1', categoryId: 'other', every: 'month', next: '2026-12-28', day: 28, archived: false }];
  await tab(page, 'more');
  await load(page, data);
  await tab(page, 'goals');
  const card = page.locator('.card', { has: page.getByRole('heading', { name: 'Будущие платежи' }) });
  assert.equal((await plain(card)).match(/9 300/g).length, 1);
  await page.getByRole('link', { name: 'Сколько останется' }).click();
  await page.getByRole('heading', { name: 'Декабрь 2026' }).waitFor();
  assert.equal(await page.getByText(/^Столько останется к|не хватит/).count(), 3, 'три месяца и подробности — на своей странице');
});

test('«Планы»: одна «Копилка», свой порядок карточек цел, закрытые долги спрятаны, но не потеряны', async (t) => {
  const { page, errors } = await open(t, phone);
  const data = sample();
  data.goals = [{ id: 'g', name: 'Отпуск', target: 100000, currency: 'UAH', saved: 5000, accountId: null, date: null }];
  const debt = (id, name, repaid) => ({ id, direction: 'owe', name, amount: 10000, date: null, note: '', repaid });
  data.debts = [debt('d', 'Друг', []), debt('e', 'Сосед', [{ id: 'r', date: '2026-12-01', amount: 10000 }])];
  await load(page, data);
  await tab(page, 'goals');
  await page.getByRole('heading', { level: 1, name: 'Планы' }).waitFor();
  assert.equal(await page.locator('#nav a[href="#goals"]').innerText(), 'Планы');
  const pot = page.locator('#piggy');
  assert.match(await plain(pot), /Копилка.*Отпуск.*Откладывать каждый месяц.*Подушка безопасности/);
  assert.ok(await page.getByRole('link', { name: /Друг/ }).isVisible());
  assert.ok(!(await page.getByRole('link', { name: /Сосед/ }).isVisible()));
  await page.locator('#closed-debts summary', { hasText: 'Закрытые: 1' }).click();
  await page.getByRole('link', { name: /Сосед/ }).click();
  await page.getByRole('heading', { level: 1, name: 'Долг' }).waitFor();
  // Сам расставил: копилка не собирает карточки, которые стоят врозь
  data.settings = [{ id: 'order', value: { plans: ['goals', 'debts', 'save', 'payments', 'cushion', 'invest', 'wishes', 'quiet', 'rest'] } }];
  await tab(page, 'more');
  await load(page, data);
  await tab(page, 'goals');
  assert.equal(await page.locator('#piggy').count(), 0);
  assert.deepEqual((await page.locator('#content h2').allTextContents()).slice(0, 5), ['Накопления', 'Долги', 'Откладывать каждый месяц', 'Будущие платежи', 'Подушка безопасности']);
  assert.deepEqual(errors, []);
});
