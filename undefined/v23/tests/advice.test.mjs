// Прогноз месяца, поиск регулярных трат, сверка остатка и график с крупной тратой.
import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast, usualPerDay } from '../js/forecast.js';
import { findRegular, perMonth } from '../js/regular.js';
import { buildCheck, checkDraft, leftNow } from '../js/check.js';
import { dayChart, dayScale, monthChart } from '../js/chart.js';
import { putSetting } from '../js/settings.js';
import { validateData } from '../js/data.js';
import { balance } from '../js/stats.js';
import { sample } from './sample.mjs';
import { doc } from './dom.mjs';

const TODAY = '2026-12-21';
let n = 0;
const op = (type, date, amount, categoryId, note = '', rest = {}) => ({ id: `n${++n}`, type, date, amount, currency: 'UAH', base: amount, accountId: 'a1', categoryId, toAccountId: null, note, ...rest });
const make = (operations, rest = {}) => validateData({ ...sample(), operations, ...rest });
const pay = (rest) => ({ id: `p${++n}`, type: 'expense', name: 'Аренда', amount: 900000, accountId: 'a1', categoryId: 'other', every: 'month', next: '2026-12-28', day: 28, archived: false, ...rest });
const daily = Array.from({ length: 30 }, (_, i) => op('expense', new Date(Date.UTC(2026, 10, 22 + i)).toISOString().slice(0, 10), 10000, 'food'));

test('прогноз: остаток минус платежи до конца месяца и обычные траты; крупная покупка привычкой не считается', () => {
  const start = op('income', '2026-11-01', 5000000, 'pay');
  const data = make([start, ...daily, op('expense', '2026-12-10', 1500000, 'fun', 'телевизор'), op('expense', '2026-11-28', 900000, 'other', 'Аренда'), op('income', '2026-12-25', 20000, 'pay')], {
    payments: [pay(), pay({ name: 'Кружок', amount: 5000, every: 'week', next: '2026-12-20', day: 20 }), pay({ name: 'Пауза', archived: true }), pay({ type: 'income', name: 'Аванс', amount: 100000, categoryId: 'pay', next: '2026-12-30', day: 30 })],
  });
  assert.equal(usualPerDay(data, TODAY), 10000);
  const f = forecast(data, TODAY);
  assert.equal(f.now, 5000000 - 300000 - 1500000 - 900000);
  assert.deepEqual([f.end, f.days, f.usual, f.expense, f.income, f.future], ['2026-12-31', 10, 100000, 910000, 100000, 20000]);
  assert.equal(f.left, f.now + 20000 + 100000 - 910000 - 100000);
  assert.equal(forecast(putSetting('features', { off: ['payments'] })(data), TODAY).expense, 0);
  assert.equal(forecast(data, '2026-12-31').usual, 0);
});

test('прогноза нет, пока записей меньше недели; платёж в валюте без курса не ломает его', () => {
  assert.equal(forecast(make([op('expense', '2026-12-18', 100, 'food')]), TODAY).left, undefined);
  assert.equal(forecast(make([]), TODAY).left, undefined);
  const data = make(daily, { payments: [pay({ currency: 'USD', amount: 1000 })] });
  assert.deepEqual([forecast(data, TODAY).skipped, forecast(data, TODAY).expense], [true, 0]);
  assert.equal(forecast(putSetting('rates', { USD: 400000, EUR: null, at: null })(data), TODAY).expense, 40000);
});

const months = (day, amount, note, categoryId = 'fun') => ['2026-10', '2026-11', '2026-12'].map((m, i) => op('expense', `${m}-${day}`, Array.isArray(amount) ? amount[i] : amount, categoryId, note));
test('подписка находится по трём месяцам подряд, даже если подорожала; случайное и уже занесённое — нет', () => {
  const data = make([...months('10', [9900, 9900, 11900], 'Spotify'), ...months('02', 300000, '', 'other'), ...daily,
    ...months('15', [5000, 20000, 9000], 'кино'), op('expense', '2026-11-05', 100, 'food', 'раз'), op('expense', '2026-12-05', 100, 'food', 'раз')]);
  const found = findRegular(data, TODAY);
  assert.deepEqual(found.map((x) => [x.payment.name, x.payment.amount, x.payment.next, x.payment.day]), [['Другое', 300000, '2027-01-02', 2], ['Spotify', 11900, '2027-01-10', 10]]);
  validateData({ ...data, payments: found.map((x, i) => ({ id: String(i), ...x.payment })) });
  assert.equal(findRegular({ ...data, payments: found.map((x, i) => ({ id: String(i), ...x.payment })) }, TODAY).length, 0);
  assert.deepEqual(findRegular(validateData(putSetting('regular', { no: [found[0].key] })(data)), TODAY).map((x) => x.payment.name), ['Spotify']);
  assert.equal(findRegular(data, '2027-02-10').length, 0, 'перестали платить');
});

test('подписка на 31-е число в коротком месяце помнит своё число', () => {
  const data = make([op('expense', '2026-08-31', 9900, 'fun', 'Диск'), op('expense', '2026-09-30', 9900, 'fun', 'Диск'), op('expense', '2026-10-31', 9900, 'fun', 'Диск'), op('expense', '2026-11-30', 9900, 'fun', 'Диск')]);
  const [{ payment }] = findRegular(data, TODAY);
  assert.deepEqual([payment.next, payment.day], ['2026-12-31', 31]);
});

test('сумма платежей в месяц: недельные и годовые в пересчёте, пауза и доход не входят', () => {
  const data = make([], { payments: [pay(), pay({ amount: 12000, every: 'year' }), pay({ amount: 12000, every: 'week' }), pay({ archived: true }), pay({ type: 'income', categoryId: 'pay' }), pay({ currency: 'EUR' })] });
  assert.equal(perMonth(data), 900000 + 1000 + 52000);
});

test('сверка: разница становится тратой, доходом или поправкой; будущие записи не мешают', () => {
  const data = make([op('income', '2026-12-01', 100000, 'pay'), op('expense', '2026-12-30', 40000, 'food')]);
  const account = data.accounts[0];
  assert.equal(leftNow(data, 'a1', TODAY), 100000);
  const run = (draft) => buildCheck(data, { ...checkDraft(data), ...draft }, account, 'x', TODAY);
  assert.equal(checkDraft(data).less, 'other');
  const less = run({ have: '900' });
  const after = validateData(less.edit(data));
  assert.deepEqual([less.by, leftNow(after, 'a1', TODAY), after.operations.at(-1).categoryId, after.operations.at(-1).type], [-10000, 90000, 'other', 'expense']);
  const more = validateData(run({ have: '1200' }).edit(data));
  assert.deepEqual([leftNow(more, 'a1', TODAY), more.operations.length, more.accounts[0].start], [120000, 2, 20000], 'без категории меняется только начальный остаток');
  assert.equal(validateData(run({ have: '1200', more: 'pay' }).edit(data)).operations.at(-1).type, 'income');
  assert.equal(run({ have: '1000' }).edit, null);
  assert.equal(balance(run({ have: '0' }).edit(data)), -40000);
  assert.throws(() => run({ have: '' }), /Укажите/);
  assert.throws(() => run({ have: 'много' }), /Укажите/);
  assert.throws(() => buildCheck(data, { have: '1' }, undefined, 'x', TODAY), /нет/);
});

test('одна крупная трата не сплющивает остальные столбики графика', () => {
  const days = [900000, 30000, 0, 20000, 40000, 25000, 35000];
  assert.equal(dayScale(days), 52000);
  assert.equal(dayScale([40000, 30000, 20000, 25000, 35000]), 40000, 'обычный месяц не меняется');
  assert.equal(dayScale([900000, 1000]), 900000, 'для двух столбиков судить рано');
  const chart = dayChart(doc, days, '2026-12', 1);
  assert.equal(chart[1].children[0].children[0].getAttribute('class'), 'cut');
  assert.match(chart.at(-1).textContent.replace(/\s/g, ' '), /1 декабря — 9 000/);
  assert.ok(parseFloat(chart[1].children[1].children[0].style.height) > 50);
});

test('график года считает высоту сам, с прошлым годом и без него', () => {
  const values = [100, 50, ...Array(10).fill(0)];
  const height = (chart) => chart[1].children[0].children[0].style.height;
  assert.equal(height(monthChart(doc, { values, before: null, year: '2026', chosen: 0 })), '100%');
  assert.equal(height(monthChart(doc, { values, before: [200, ...Array(11).fill(0)], year: '2026', chosen: 0 })), '50%');
});
