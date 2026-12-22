import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fromBase, parseRate, rateInput, scaled, toBase } from '../js/money.js';
import { DataError, fromBackup, validateData } from '../js/data.js';
import { accountBalances, balance, missingRates, monthFacts } from '../js/stats.js';
import {
  FormError, autofill, buildAccount, buildAccountRate, buildOperation, buildRates, operationDraft, put, accountDraft, ratesDraft,
} from '../js/edit.js';
import { putSetting } from '../js/settings.js';
import { buildPayment, buildRepay, debtDraft, debtTotals, goalState, paymentDraft, recordPayment } from '../js/plans.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-21';
const fails = (fn, message) => assert.throws(fn, (e) => e instanceof FormError && message.test(e.message));
// 1 $ = 43,25 ₴, 1 € = 50 ₴; на долларовом счёте 100 $
const foreign = () => {
  const data = putSetting('rates', { USD: 432500, EUR: 500000, at: TODAY })(sample());
  data.accounts.push({ id: 'usd', name: 'Доллары', currency: 'USD', start: 10000, archived: false },
    { id: 'eur', name: 'Евро', currency: 'EUR', start: 0, archived: false });
  return validateData(data);
};
const operation = (data, rest, original = null) => {
  const draft = { ...operationDraft(data, original, TODAY), ...rest };
  autofill(data, draft, original);
  return buildOperation(data, { ...draft, ...rest }, original, 'n');
};

test('копия формата 3 открывается без потерь', async () => {
  const old = JSON.parse(await readFile(new URL('fixtures/backup-v3.json', import.meta.url), 'utf8'));
  assert.equal(old.schema, 3);
  assert.deepEqual(fromBackup(JSON.stringify(old)), { ...old.data, settings: [] });
});

test('курс: точный ввод и пересчёт без потери копеек', () => {
  assert.deepEqual(['43,25', '43.2512', '1', '0', '-1', '43,25123', 'x', ''].map(parseRate), [432500, 432512, 10000, null, null, null, null, undefined]);
  assert.deepEqual([432500, 432512, 10000].map(rateInput), ['43,25', '43,2512', '1']);
  assert.equal(toBase(1001, 432500), 43293); // 10,01 × 43,25 = 432,9325
  assert.equal(toBase(-1001, 432500), -43293);
  assert.equal(fromBase(43250, 432500), 1000);
  assert.equal(scaled(999999999999, 999999999999, 999999999999), 999999999999);
});

test('счёт в валюте: остаток в валюте, общий — в гривне по курсу', () => {
  const data = foreign();
  assert.equal(balance(data), balance(sample()) + 432500);
  assert.deepEqual(missingRates(data), []);
  const none = { ...data, settings: [] };
  assert.equal(balance(none), balance(sample()));
  assert.deepEqual(missingRates(none), ['USD', 'EUR']);
});

test('трата в валюте: со счёта — доллары, в отчётах — гривна', () => {
  const data = foreign();
  const o = operation(data, { amount: '10', currency: 'USD', accountId: 'usd', categoryId: 'food' });
  assert.deepEqual([o.amount, o.currency, o.base], [1000, 'USD', 43250]);
  const next = validateData(put('operations', o)(data));
  assert.equal(accountBalances(next).get('usd'), 9000);
  const facts = monthFacts(next, '2026-12', TODAY);
  assert.equal(facts.end, balance(next));
  fails(() => operation(data, { amount: '10', currency: 'EUR', accountId: 'usd', categoryId: 'food' }), /валютой счёта/);
  // Евро с гривневой карты: списывается гривна
  const card = operation(data, { amount: '10', currency: 'EUR', accountId: 'a1', categoryId: 'food' });
  assert.equal(accountBalances(put('operations', card)(data)).get('a1'), accountBalances(data).get('a1') - 50000);
});

test('переводы между валютами', () => {
  const data = foreign();
  const move = (from, to, currency, amount, rest = {}) => {
    const o = operation(data, { type: 'transfer', accountId: from, toAccountId: to, currency, amount, ...rest });
    const next = accountBalances(validateData(put('operations', o)(data)));
    const was = accountBalances(data);
    return [next.get(from) - was.get(from), next.get(to) - was.get(to), Object.hasOwn(o, 'toAmount')];
  };
  assert.deepEqual(move('a1', 'usd', 'UAH', '432,50'), [-43250, 1000, true]);
  assert.deepEqual(move('usd', 'a1', 'USD', '10'), [-1000, 43250, false]);
  assert.deepEqual(move('usd', 'a1', 'USD', '10', { base: '420', baseAuto: false }), [-1000, 42000, false]);
  assert.deepEqual(move('usd', 'eur', 'USD', '100'), [-10000, 8650, true]);
  fails(() => operation({ ...data, settings: [] }, { type: 'transfer', accountId: 'a1', toAccountId: 'usd', amount: '5' }), /сколько пришло/);
});

test('старая запись при правке остаётся по своему курсу', () => {
  const data = foreign();
  const original = data.operations[3]; // 10 € за 500 ₴
  const changed = { ...putSetting('rates', { USD: null, EUR: 900000, at: TODAY })(data) };
  assert.deepEqual(operation(changed, {}, original), original);
  assert.equal(operation(changed, { amount: '20' }, original).base, 100000);
});

test('форма счёта и курсов', () => {
  const data = sample();
  const draft = { ...accountDraft(), name: 'Заначка', currency: 'USD', start: '5' };
  const account = buildAccount(data, draft, null, 'x');
  assert.equal(account.currency, 'USD');
  fails(() => buildAccountRate(data, account, draft, TODAY), /курс/);
  const next = validateData(buildAccountRate(data, account, { ...draft, rate: '43' }, TODAY)(put('accounts', account)(data)));
  assert.equal(balance(next), balance(data) + 21500);
  // Валюту счёта с операциями сменить нельзя
  assert.equal(buildAccount(data, { ...accountDraft(data.accounts[0]), currency: 'USD' }, data.accounts[0]).currency, 'UAH');
  fails(() => buildRates(next, { ...ratesDraft(next), USD: '' }, TODAY), /курс \$/);
  assert.deepEqual(buildRates(next, { USD: '44', EUR: '' }, TODAY), { USD: 440000, EUR: null, at: TODAY });
});

test('цели, платежи и долги в валюте', () => {
  const data = foreign();
  const goal = { id: 'g', name: 'x', target: 50000, saved: 0, accountId: 'usd', date: null };
  assert.deepEqual([goalState(data, goal, TODAY).saved, goalState(data, goal, TODAY).currency], [10000, 'USD']);
  const p = buildPayment(data, { ...paymentDraft(data, null, TODAY), name: 'VPN', amount: '5', currency: 'USD', categoryId: 'other' }, null, 'p');
  const { operation: paid, edit } = recordPayment(p, TODAY, 'op', data);
  assert.deepEqual([paid.amount, paid.currency, paid.base], [500, 'USD', 21625]);
  validateData(edit(put('payments', p)(data)));
  assert.throws(() => recordPayment(p, TODAY, 'op', sample()), (e) => e instanceof DataError && /задайте курс \$/.test(e.message));

  const debt = { id: 'd', direction: 'owed', name: 'y', amount: 2000, date: null, note: '', currency: 'USD', repaid: [] };
  const lent = validateData(put('debts', debt)(data));
  assert.deepEqual([debtTotals(lent).owed, debtTotals(lent, 'USD').owed], [0, 2000]);
  const back = buildRepay(lent, { ...debtDraft(debt, TODAY).repay, accountId: 'usd', categoryId: 'pay' }, debt, 'r', 'op');
  assert.equal(accountBalances(validateData(back.edit(lent))).get('usd'), 12000);
});

test('несогласованная валюта не принимается', () => {
  const data = foreign();
  const bad = (o) => assert.throws(() => validateData(put('operations', { ...data.operations[1], id: 'z', ...o })(data)), DataError);
  bad({ accountId: 'usd' });
  bad({ type: 'transfer', categoryId: null, toAccountId: 'usd' });
});
