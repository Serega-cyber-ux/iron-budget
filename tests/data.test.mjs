import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DataError, SCHEMA, emptyData, fromBackup, toBackup, upgrade, validateData } from '../js/data.js';
import { formatMoney } from '../js/money.js';
import { dayLabel, daysIn, isDate, monthLabel, previousMonth, toDate } from '../js/dates.js';
import { accountBalances, balance, byCategory, byDay, comparison, daily, inMonth, limits, monthFacts, months, noFilter, search, totals } from '../js/stats.js';
import { renderSection } from '../js/views.js';
import { SECTIONS } from '../js/sections.js';
import { doc, node } from './dom.mjs';
import { sample } from './sample.mjs';

const NOW = new Date('2026-12-21T10:00:00Z');
const plain = (s) => s.replaceAll('\u00a0', ' ');

test('деньги показываются из целых копеек', () => {
  assert.equal(plain(formatMoney(336500)), '3 365 ₴');
  assert.equal(plain(formatMoney(123456789)), '1 234 567,89 ₴');
  assert.equal(plain(formatMoney(-5, 'EUR')), '−0,05 €');
  assert.equal(plain(formatMoney(100, 'USD', { plus: true })), '+1 $');
  assert.equal(plain(formatMoney(0, 'UAH', { plus: true })), '0 ₴');
});

test('даты: проверка, подписи, «сегодня» по часам устройства', () => {
  assert.ok(isDate('2028-02-29'));
  for (const bad of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-1-1', '2026-12-21T00:00', '']) assert.ok(!isDate(bad), bad);
  assert.equal(monthLabel('2026-12'), 'Декабрь 2026');
  assert.equal(dayLabel('2026-03-05'), '5 марта 2026');
  assert.equal(toDate(new Date(2026, 0, 1, 0, 5)), '2026-01-01');
  assert.equal(toDate(new Date(2026, 11, 31, 23, 55)), '2026-12-31');
});

test('копия сохраняется и открывается без потерь', () => {
  assert.deepEqual(fromBackup(toBackup(sample(), NOW)), sample());
  assert.deepEqual(fromBackup(`\uFEFF${toBackup(sample(), NOW)}`), sample());
  validateData(emptyData());
});

test('незнакомые поля из файла не теряются', () => {
  const data = sample();
  data.operations[0].extra = 'x';
  assert.equal(fromBackup(toBackup(data, NOW)).operations[0].extra, 'x');
});

test('чужой, новый и испорченный файл не принимаются', () => {
  const file = JSON.parse(toBackup(sample(), NOW));
  assert.throws(() => fromBackup('привет'), DataError);
  assert.throws(() => fromBackup('null'), DataError);
  assert.throws(() => fromBackup(JSON.stringify({ ...file, app: 'winter-arc' })), /не копия Iron Budget/);
  assert.throws(() => fromBackup(JSON.stringify({ ...file, schema: SCHEMA + 1 })), /обновите приложение/);
  const breaks = {
    'дробная сумма': (d) => { d.operations[0].amount = 1.5; },
    'сумма строкой': (d) => { d.operations[0].amount = '100'; },
    'отрицательная сумма': (d) => { d.operations[0].amount = -1; },
    'гривна с другой суммой в отчётах': (d) => { d.operations[0].base = 1; },
    'несуществующая дата': (d) => { d.operations[0].date = '2026-02-30'; },
    'повтор номера': (d) => { d.operations[1].id = '1'; },
    'нет категории': (d) => { d.operations[0].categoryId = 'x'; },
    'доход в категории расхода': (d) => { d.operations[0].categoryId = 'food'; },
    'нет счёта': (d) => { d.operations[0].accountId = 'x'; },
    'неизвестная валюта': (d) => { d.operations[0].currency = 'toString'; },
    'перевод на тот же счёт': (d) => { Object.assign(d.operations[0], { type: 'transfer', categoryId: null, toAccountId: 'a1' }); },
    'дробный начальный остаток': (d) => { d.accounts[0].start = 0.5; },
    'пустая запись': (d) => { d.operations[0] = null; },
    'нет списка': (d) => { delete d.categories; },
  };
  for (const [name, spoil] of Object.entries(breaks)) {
    const data = sample();
    spoil(data);
    assert.throws(() => upgrade(SCHEMA, data), DataError, name);
  }
});

test('отчёты считаются по сумме в гривне', () => {
  const data = sample();
  assert.deepEqual(totals(data.operations), { income: 500000, expense: 87345 });
  const ops = inMonth(data, '2026-12');
  assert.deepEqual(byCategory(data, ops, 'expense').map((x) => [x.category.id, x.total]), [['other', 50000], ['fun', 25000], ['food', 12345]]);
  assert.deepEqual(limits(data, ops).map((x) => [x.category.id, x.left]), [['food', 87655], ['fun', -15000]]);
  assert.deepEqual(byDay(ops).map(([d, l]) => [d, l.map((o) => o.id)]), [['2026-12-31', ['5', '4']], ['2026-12-01', ['3', '2']]]);
  assert.deepEqual(months(data, '2027-01-05'), ['2026-11', '2026-12', '2027-01']);
});

test('разделы показывают данные, комментарий остаётся текстом', () => {
  const state = { offline: { supported: true, version: null }, data: sample(), previous: null, pending: null, month: '2026-12', today: '2026-12-21', filter: noFilter() };
  const show = (id) => {
    const content = node();
    renderSection(doc, content, SECTIONS.find((s) => s.id === id), state, {});
    return plain(content.textContent);
  };
  assert.match(show('overview'), /4 126,55 ₴/);
  const list = show('operations');
  assert.match(list, /Обед <b>дома<\/b>/);
  assert.match(list, /−10 €в отчётах 500 ₴/);
  assert.match(list, /без суммы/);
  assert.match(show('budget'), /⚠ Превышен на 150 ₴/);
});

test('копия первой версии приложения открывается без потерь', async () => {
  const old = await readFile(new URL('fixtures/backup-v1.json', import.meta.url), 'utf8');
  assert.equal(JSON.parse(old).schema, 1);
  assert.deepEqual(fromBackup(old), sample());
});

test('перевод меняет остатки счетов, но не доход и расход', () => {
  const data = sample();
  data.accounts.push({ id: 'a2', name: 'Накопления', currency: 'UAH', start: 1000, archived: false });
  const before = totals(data.operations);
  const all = balance(data);
  data.operations.push({ id: 't', type: 'transfer', date: '2026-12-05', amount: 20000, currency: 'UAH', base: 20000, accountId: 'a1', toAccountId: 'a2', categoryId: null, note: '' });
  validateData(data);
  assert.deepEqual(totals(data.operations), before);
  assert.equal(balance(data), all);
  assert.deepEqual([...accountBalances(data)], [['a1', 392655], ['a2', 21000]]);
});

test('идущий месяц сравнивается с теми же днями прошлого, закончившийся — целиком', () => {
  const data = sample();
  const add = (id, date, base) => data.operations.push({ ...data.operations[1], id, date, amount: base, base });
  add('n1', '2026-11-05', 100);
  add('n2', '2026-11-25', 1000);
  const spent = (ops) => totals(ops).expense;
  const now = comparison(data, '2026-12', '2026-12-21');
  assert.deepEqual([now.previous, now.last, now.full, spent(now.before), spent(now.now)], ['2026-11', 21, false, 100, 37345]);
  const past = comparison(data, '2026-12', '2027-01-03');
  assert.deepEqual([past.full, spent(past.before), spent(past.now)], [true, 1100, 87345]);
  assert.deepEqual([comparison(data, '2027-03', '2027-03-31').last, comparison(data, '2027-03', '2027-03-31').full], [28, true]);
});

test('месяцы: длина и предыдущий', () => {
  assert.deepEqual(['2028-02', '2026-02', '2026-12'].map(daysIn), [29, 28, 31]);
  assert.deepEqual(['2027-01', '2026-10'].map(previousMonth), ['2026-12', '2026-09']);
});

test('итоги месяца и расход по дням', () => {
  const data = sample();
  data.accounts[0].start = 1000;
  const facts = monthFacts(data, '2026-12', '2026-12-05');
  assert.deepEqual([facts.start, facts.end], [501000, 413655]);
  assert.equal(facts.end, balance(data));
  assert.equal(facts.average, 7469); // 373,45 за 5 дней; запись будущим числом не считается
  assert.equal(monthFacts(data, '2026-12', '2027-01-01').average, Math.round(87345 / 31));
  assert.equal(monthFacts(data, '2026-12', '2026-11-01').average, null);
  assert.deepEqual(facts.top.map((o) => o.id), ['4', '3', '2']);
  const days = daily(data, '2026-12');
  assert.deepEqual([days.length, days[0], days[1], days[30]], [31, 37345, 0, 50000]);
});

test('поиск и фильтры', () => {
  const data = sample();
  data.accounts.push({ id: 'a2', name: 'Счёт', currency: 'UAH', start: 0, archived: false });
  data.operations.push({ ...data.operations[1], id: 't', type: 'transfer', categoryId: null, toAccountId: 'a2', note: '' });
  const find = (f) => search(data, '2026-12', { ...noFilter(), ...f }).map((o) => o.id);
  assert.deepEqual(find({}), ['2', '3', '4', '5', 't']);
  assert.deepEqual(find({ text: ' ОБЕД  еда ' }), ['2']);
  assert.deepEqual(find({ text: '123,45' }), ['2', 't']);
  assert.deepEqual(find({ text: '123.45' }), ['2', 't']);
  assert.deepEqual(find({ text: 'счет' }), ['t']);
  assert.deepEqual(find({ text: 'зарплата', period: 'month' }), []);
  assert.deepEqual(find({ text: 'зарплата' }), ['1']);
  assert.deepEqual(find({ categoryId: 'food' }), ['2', '5']);
  assert.deepEqual(find({ type: 'transfer' }), ['t']);
  assert.deepEqual(find({ accountId: 'a2' }), ['t']);
});
