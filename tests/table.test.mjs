// Выгрузка операций в таблицу для Excel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTable, tableDraft } from '../js/table.js';
import { parseCsv } from '../js/bank.js';
import { FormError } from '../js/edit.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-21';
const base = sample();
const op = (id, rest) => ({ ...base.operations[1], id, note: '', ...rest });
const data = (...operations) => ({ ...sample(), accounts: [...base.accounts, { id: 'usd', name: 'Доллары; наличные', currency: 'USD', start: 0, archived: false }], operations });
const build = (d, draft = {}) => buildTable(d, { ...tableDraft('2026-12', TODAY), ...draft }, TODAY);
const lines = (d, draft) => build(d, draft).text.split('\r\n');

test('таблица: столбцы, кириллица для Excel, копейки, перевод и валюта', () => {
  const list = lines(data(
    op('b', { date: '2026-12-05', amount: 124050, base: 124050, note: 'продукты' }),
    op('a', { date: '2026-12-01', type: 'income', categoryId: 'pay', amount: 5000000, base: 5000000 }),
    op('c', { date: '2026-12-06', type: 'transfer', categoryId: null, toAccountId: 'usd', toAmount: 2500, amount: 100005, base: 100005 }),
    op('d', { date: '2026-12-07', accountId: 'usd', currency: 'USD', amount: 1207, base: 48280 }),
  ));
  assert.deepEqual(list, [
    '\uFEFFДата;Вид;Сумма;Валюта;Счёт;Категория;Комментарий',
    '2026-12-01;Доход;50000,00;UAH;Общий;Зарплата;',
    '2026-12-05;Расход;1240,50;UAH;Общий;Еда;продукты',
    '2026-12-06;Перевод;1000,05;UAH;"Общий → Доллары; наличные";;',
    '2026-12-07;Расход;12,07;USD;"Доллары; наличные";Еда;',
    '',
  ]);
});

test('таблица для английского Excel: запятая между столбцами, точка в копейках', () => {
  const list = lines(data(op('b', { date: '2026-12-05', amount: 124050, base: 124050, note: 'хлеб, молоко' })), { decimal: 'dot' });
  assert.equal(list[1], '2026-12-05,Расход,1240.50,UAH,Общий,Еда,"хлеб, молоко"');
});

test('текст с =, +, - и @ в начале не станет формулой, а суммы остаются числами', () => {
  const bad = ['=1+1', '+380', '-5', '@SUM(A1)', '\t=1+1', ' =1', '=HYPERLINK("x";"y")'];
  const d = data(...bad.map((note, i) => op(String(i), { note, date: '2026-12-05' })));
  d.categories[0].name = '=еда';
  d.accounts[0].name = '-счёт';
  const rows = parseCsv(build(d).text).slice(1);
  assert.equal(rows.length, bad.length);
  rows.forEach((r, i) => {
    assert.equal(r[6], `'${bad[i]}`.trim());
    assert.deepEqual([r[2], r[4], r[5]], ['123,45', "'-счёт", "'=еда"]);
    assert.ok(!/["']/.test(build(d).text.split('\r\n')[i + 1].split(';')[2]), 'сумма без кавычек');
  });
  assert.equal(parseCsv(build(data(op('q', { note: 'он сказал "да"\nи ушёл' }))).text)[1][6], 'он сказал "да"\nи ушёл');
});

test('период: месяц, год, всё время и свой; ошибки понятны', () => {
  const d = data(op('1', { date: '2025-12-31' }), op('2', { date: '2026-01-01' }), op('3', { date: '2026-11-30' }), op('4', { date: '2026-12-01' }), op('5', { date: '2026-12-31' }), op('6', { date: '2027-01-01' }));
  const dates = (draft) => lines(d, draft).slice(1, -1).map((x) => x.slice(0, 10));
  assert.deepEqual(dates({}), ['2026-12-01', '2026-12-31']);
  assert.deepEqual(dates({ month: '2026-11' }), ['2026-11-30']);
  assert.equal(dates({ period: 'year' }).length, 4);
  assert.equal(dates({ period: 'all' }).length, 6);
  assert.deepEqual(dates({ period: 'own', from: '2026-11-30', to: '2026-12-01' }), ['2026-11-30', '2026-12-01']);
  assert.equal(build(d).name, 'iron-budget-2026-12-01_2026-12-31.csv');
  assert.equal(build(d, { period: 'all' }).name, 'iron-budget-2025-12-31_2027-01-01.csv');
  for (const [draft, text] of [[{ period: 'own', from: '', to: TODAY }, /обе даты/], [{ period: 'own', from: '2026-12-02', to: '2026-12-01' }, /раньше/], [{ month: '2020-01' }, /операций нет/]]) {
    assert.throws(() => build(d, draft), (e) => e instanceof FormError && text.test(e.message));
  }
});
