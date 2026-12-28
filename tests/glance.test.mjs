// «Обзор» и «Операции»: расчёты
import test from 'node:test';
import assert from 'node:assert/strict';
import { allowance } from '../js/budget.js';
import { validateData } from '../js/data.js';
import { dayHead } from '../js/dates.js';
import { blocksOf } from '../js/features.js';
import { closeMonth, monthReport } from '../js/month-end.js';
import { DEFAULTS, putSetting, setting, visible } from '../js/settings.js';
import { comparison, noFilter, search, yearFacts } from '../js/stats.js';
import { sample } from './sample.mjs';

const op = (id, date, amount, rest = {}) => ({ id, type: 'expense', date, amount, base: amount, currency: 'UAH', accountId: 'a1', toAccountId: null, categoryId: 'food', note: '', ...rest });

test('ноль на сегодня: причина названа', () => {
  const base = { ...sample(), operations: [op('p', '2026-12-01', 1000000, { type: 'income', categoryId: 'pay' })] };
  const why = (data) => allowance(data, '2026-12-21').why;
  const add = (...ops) => ({ ...base, operations: [...base.operations, ...ops] });
  assert.equal(why(base), undefined, 'норма есть — объяснять нечего');
  const over = why(add(op('1', '2026-12-05', 130000)));
  assert.deepEqual([over.id, over.spent, over.limit, over.worst.category.id, -over.worst.left], ['limits', 130000, 110000, 'food', 30000]);
  const pay = { id: 'r', type: 'expense', name: 'Аренда', amount: 110000, categoryId: 'food', accountId: 'a1', every: 'month', next: '2026-12-28', day: 28, archived: false };
  assert.deepEqual(why({ ...base, payments: [pay] }), { id: 'payments', planned: 110000 });
  assert.equal(why({ ...base, operations: [op('1', '2026-12-05', 100)] }).id, 'money');
  assert.equal(why({ ...base, operations: [op('1', '2026-12-01', 50000, { type: 'income', categoryId: 'pay' })], payments: [{ ...pay, amount: 50000 }] }).id, 'payments');
  assert.equal(why(add(op('1', '2026-12-05', 109500))).id, 'little', 'меньше гривны в день');
});

test('в начале месяца и года не сравниваем', () => {
  const early = (d) => comparison(sample(), '2026-12', d).early;
  assert.deepEqual(['2026-12-01', '2026-12-03', '2026-12-04'].map(early), [true, true, false]);
  assert.equal(comparison(sample(), '2026-11', '2026-12-01').early, false, 'законченный месяц сравниваем');
  assert.deepEqual(['2027-01-03', '2027-01-04'].map((d) => yearFacts(sample(), '2027', d).early), [true, false]);
});

test('поиск — по всем месяцам, фильтры без слов — по выбранному', () => {
  const find = (f, month = '2026-12') => search(sample(), month, { ...noFilter(), ...f }).map((o) => o.id);
  assert.deepEqual(find({ text: 'зарпл' }), ['1']);
  assert.deepEqual(find({ text: 'зарпл', period: 'month' }), []);
  assert.deepEqual(find({ type: 'income' }), []);
  assert.deepEqual(find({}).length, 4);
});

test('дни словами', () => {
  const head = (d) => dayHead(d, '2027-01-01');
  assert.deepEqual(['2027-01-01', '2026-12-31', '2027-01-02', '2027-01-05', '2026-12-30'].map(head), ['Сегодня', 'Вчера', 'Завтра', '5 января, вторник', '30 декабря 2026, среда']);
});

test('итог месяца: первые пять дней, пока не закрыли', () => {
  const data = { ...sample(), operations: [op('0', '2026-10-01', 90000), op('1', '2026-11-05', 500000, { type: 'income', categoryId: 'pay' }), op('2', '2026-11-06', 70000), op('3', '2026-11-07', 5000, { categoryId: 'fun' }), op('4', '2026-11-08', 1000, { debt: 'd' })] };
  const r = monthReport(data, '2026-12-01');
  assert.deepEqual([r.month, r.income, r.spent, r.top.map((x) => x.category.id)], ['2026-11', 500000, 75000, ['food', 'fun']]);
  assert.ok(r.unknown > 0 && r.before === null, 'есть дни без записей — не сравниваем');
  assert.ok(monthReport(data, '2026-12-05'));
  assert.equal(monthReport(data, '2026-12-06'), null);
  const closed = validateData(closeMonth('2026-12-01')(data));
  assert.equal(monthReport(closed, '2026-12-02'), null);
  assert.equal(monthReport({ ...data, operations: [] }, '2026-12-01'), null);
  const full = (m, n, sum) => Array.from({ length: n }, (_, i) => op(`${m}-${i}`, `${m}-${String(i + 1).padStart(2, '0')}`, sum));
  assert.equal(monthReport({ ...data, operations: [...full('2026-10', 31, 100), ...full('2026-11', 30, 200)] }, '2026-12-01').before, 3100);
});

test('«Обзор» короче только у того, кто его не настраивал', () => {
  const ids = (d) => visible(blocksOf(d), setting(d, 'overview')).map((b) => b.id);
  const data = sample();
  assert.deepEqual(ids(data), ['daily', 'balance', 'quick', 'last', 'month', 'expenses', 'templates', 'due', 'forecast', 'warnings', 'save']);
  const own = { order: ['month', 'balance', 'daily', 'quick', 'chart', 'top', 'facts'], hidden: ['goals'] };
  const mine = ids(putSetting('overview', own)(data));
  assert.deepEqual(mine.filter((id) => own.order.includes(id)), own.order);
  assert.ok(!mine.includes('last'), 'новая карточка сама не появляется');
  assert.ok(ids(putSetting('overview', { order: [...own.order, 'last'], hidden: [] })(data)).includes('last'));
  assert.ok(DEFAULTS.overview.hidden.includes('chart'));
});
