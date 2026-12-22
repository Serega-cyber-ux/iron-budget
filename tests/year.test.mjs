import test from 'node:test';
import assert from 'node:assert/strict';
import { monthly, yearFacts, years } from '../js/stats.js';
import { sample } from './sample.mjs';

const op = (date, amount, categoryId = 'food', type = 'expense') => ({ id: date + amount, type, date, amount, currency: 'UAH', base: amount, accountId: 'a1', toAccountId: null, categoryId, note: '' });
const data = { ...sample(), operations: [
  op('2025-03-05', 1000), op('2025-12-21', 500, 'fun'), op('2025-12-22', 9999), op('2025-01-01', 7000, 'pay', 'income'),
  op('2026-02-01', 3000), op('2026-03-31', 5000), op('2026-12-21', 100, 'fun'), op('2026-12-25', 50, 'fun'), op('2026-01-01', 8000, 'pay', 'income'),
  { ...op('2026-04-01', 777, null, 'transfer'), toAccountId: 'a2' },
] };

test('год по месяцам: расход, доход, категория; переводы не считаются', () => {
  assert.deepEqual(monthly(data, '2026', 'expense'), [0, 3000, 5000, 0, 0, 0, 0, 0, 0, 0, 0, 150]);
  assert.equal(monthly(data, '2026', 'income')[0], 8000);
  assert.deepEqual(monthly(data, '2025', 'fun').at(-1), 500);
  assert.deepEqual(years(data, '2027-01-01'), ['2025', '2026', '2027']);
});

test('идущий год сравнивается с теми же днями прошлого, закончившийся — целиком', () => {
  const f = yearFacts(data, '2026', '2026-12-21');
  assert.deepEqual([f.whole.expense, f.now.expense, f.before.expense], [8150, 8100, 1500]);
  assert.deepEqual(f.more.map((x) => [x.category.id, x.by]), [['food', 7000]]);
  assert.deepEqual(f.less.map((x) => [x.category.id, x.by]), [['fun', -400]]);
  assert.equal(f.average, Math.round(8000 / 11), 'январь — первый месяц с записями, декабрь ещё идёт');
  assert.equal(f.costly, 2);
  assert.equal(yearFacts(data, '2026', '2027-01-01').before.expense, 11499);
  const old = yearFacts(data, '2025', '2026-12-21');
  assert.deepEqual([old.hasPast, old.partial], [false, false]);
});

test('29 февраля и первый день года', () => {
  const f = yearFacts({ ...data, operations: [op('2027-02-28', 10), op('2028-02-29', 20)] }, '2028', '2028-02-29');
  assert.deepEqual([f.now.expense, f.before.expense], [20, 10]);
  assert.equal(yearFacts({ ...data, operations: [op('2026-01-01', 5)] }, '2026', '2026-01-01').average, null);
});
