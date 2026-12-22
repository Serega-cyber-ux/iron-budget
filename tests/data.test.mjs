import test from 'node:test';
import assert from 'node:assert/strict';
import { DataError, SCHEMA, emptyData, fromBackup, toBackup, upgrade, validateData } from '../js/data.js';
import { formatMoney } from '../js/money.js';
import { dayLabel, isDate, monthLabel, toDate } from '../js/dates.js';
import { byCategory, byDay, inMonth, limits, months, totals } from '../js/stats.js';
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
  assert.deepEqual(totals(data.operations), { income: 500000, expense: 87345, balance: 412655 });
  const ops = inMonth(data, '2026-12');
  assert.deepEqual(byCategory(data, ops, 'expense').map((x) => [x.category.id, x.total]), [['other', 50000], ['fun', 25000], ['food', 12345]]);
  assert.deepEqual(limits(data, ops).map((x) => [x.category.id, x.left]), [['food', 87655], ['fun', -15000]]);
  assert.deepEqual(byDay(ops).map(([d, l]) => [d, l.map((o) => o.id)]), [['2026-12-31', ['5', '4']], ['2026-12-01', ['3', '2']]]);
  assert.deepEqual(months(data, '2027-01-05'), ['2026-11', '2026-12', '2027-01']);
});

test('разделы показывают данные, комментарий остаётся текстом', () => {
  const state = { offline: { supported: true, version: null }, data: sample(), previous: null, pending: null, message: '', month: '2026-12', today: '2026-12-21' };
  const show = (id) => {
    const content = node();
    renderSection(doc, content, SECTIONS.find((s) => s.id === id), state, {});
    return plain(content.textContent);
  };
  assert.match(show('overview'), /4 126,55 ₴/);
  const list = show('operations');
  assert.match(list, /обед <b>дома<\/b>/);
  assert.match(list, /−10 €в отчётах 500 ₴/);
  assert.match(list, /без суммы/);
  assert.match(show('budget'), /Превышен на 150 ₴/);
});
