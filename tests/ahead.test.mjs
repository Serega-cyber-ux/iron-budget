// Будущие платежи: разовые траты, сумма на день и расчёт на три месяца.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sample } from './sample.mjs';
import { allowance } from '../js/budget.js';
import { ahead } from '../js/ahead.js';
import { forecast, usualPerDay } from '../js/forecast.js';
import { buildPayment, paymentDraft, recordPayment, skipPayment, duePayments, soonPayments } from '../js/plans.js';
import { perMonth } from '../js/regular.js';
import { REMIND, reminders } from '../js/remind.js';
import { fromBackup, toBackup, validateData } from '../js/data.js';
import { fromRecords, toRecords } from '../js/cloud.js';
import { addDays } from '../js/dates.js';

const TODAY = '2026-12-21';
const pay = (id, next, amount, rest = {}) => ({ id, type: 'expense', name: id, amount, accountId: 'a1', categoryId: 'other', every: 'once', next, day: Number(next.slice(8)), archived: false, ...rest });
const op = (id, date, amount, rest = {}) => ({ id, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a1', categoryId: 'food', toAccountId: null, note: '', ...rest });
const make = (payments = [], operations = []) => ({ ...sample(), payments, operations: [op('in', '2026-11-01', 10000000, { type: 'income', categoryId: 'pay' }), ...operations] });
const daily = (n, amount) => Array.from({ length: n }, (_, i) => op(`d${i}`, addDays(TODAY, -i), amount));

test('форма: разовая трата сохраняется, без даты просит дату', () => {
  const data = make();
  const draft = { ...paymentDraft(data, undefined, TODAY, 'once'), name: 'Страховка', amount: '4000', categoryId: 'other' };
  assert.equal(draft.every, 'once');
  assert.throws(() => buildPayment(data, draft, undefined, 'x'), /дату/);
  const p = buildPayment(data, { ...draft, next: '2027-01-04' }, undefined, 'x');
  assert.deepEqual([p.every, p.next, p.amount], ['once', '2027-01-04', 400000]);
  validateData({ ...data, payments: [p] });
  assert.equal(paymentDraft(data, undefined, TODAY).every, 'month');
});

test('записать или пропустить разовую трату — она уходит из планов, регулярная остаётся', () => {
  const data = make([pay('one', TODAY, 400000), pay('net', TODAY, 30000, { every: 'month' })]);
  assert.equal(duePayments(data, TODAY).length, 2);
  const { operation, edit } = recordPayment(data.payments[0], TODAY, 'o', data);
  const after = validateData(edit(data));
  assert.deepEqual(after.payments.map((p) => p.id), ['net']);
  assert.deepEqual([operation.amount, operation.note, operation.plan], [400000, 'one', true]);
  assert.deepEqual(skipPayment(data.payments[0])(data).payments.map((p) => p.id), ['net']);
  assert.equal(skipPayment(data.payments[1])(data).payments.find((p) => p.id === 'net').next, '2027-01-21');
  assert.equal(soonPayments(make([pay('s', '2026-12-25', 1)]), TODAY).length, 1);
});

test('сумма на день: платежи до конца месяца заняты, следующий месяц — нет', () => {
  // Лимиты 1 100 ₴ на 11 дней
  const free = allowance(make(), TODAY);
  assert.deepEqual([free.norm, free.planned], [10000, undefined]);
  const held = allowance(make([pay('p', '2026-12-28', 55000, { categoryId: 'food' })]), TODAY);
  assert.deepEqual([held.norm, held.planned], [5000, 55000]);
  assert.equal(allowance(make([pay('p', '2027-01-02', 55000, { categoryId: 'food' })]), TODAY).norm, 10000);
  const poor = make([pay('p', '2026-12-28', 55000)]);
  poor.operations[0] = { ...poor.operations[0], amount: 110000, base: 110000 };
  assert.equal(allowance(poor, TODAY).norm, 5000, 'без лимита у категории платёж уменьшает деньги');
  assert.equal(allowance(make([pay('p', '2026-12-28', 55000, { categoryId: 'food', archived: true })]), TODAY).norm, 10000);
  const off = { ...make([pay('p', '2026-12-28', 55000, { categoryId: 'food' })]), settings: [{ id: 'features', value: { off: ['payments'] } }] };
  assert.equal(allowance(off, TODAY).norm, 10000);
});

test('запись платежа в срок не меняет сумму на сегодня', () => {
  const data = make([pay('p', TODAY, 55000, { categoryId: 'food' })], [op('c', TODAY, 1000)]);
  const before = allowance(data, TODAY);
  const after = allowance(recordPayment(data.payments[0], TODAY, 'o', data).edit(data), TODAY);
  assert.deepEqual([after.norm, after.today, after.next], [before.norm, before.today, before.next]);
});

test('три месяца: первый совпадает с прогнозом, остаток переходит дальше', () => {
  const data = make([
    pay('net', '2026-12-22', 30000, { every: 'month' }), pay('trip', '2027-01-15', 2000000), pay('far', '2027-08-01', 700000),
    pay('salary', '2027-01-05', 3000000, { every: 'month', type: 'income', categoryId: 'pay' }),
  ], daily(10, 10000));
  const a = ahead(data, TODAY);
  assert.equal(a.perDay, usualPerDay(data, TODAY));
  assert.deepEqual(a.months.map((m) => m.month), ['2026-12', '2027-01', '2027-02']);
  assert.equal(a.months[0].left, forecast(data, TODAY).left);
  const [dec, jan, feb] = a.months;
  assert.deepEqual([jan.expense, jan.income, jan.usual], [2030000, 3000000, 31 * a.perDay]);
  assert.equal(jan.left, dec.left + 3000000 - 2030000 - 31 * a.perDay);
  assert.equal(feb.left, jan.left + 3000000 - 30000 - 28 * a.perDay);
  assert.deepEqual(jan.items.map((x) => x.payment.id), ['salary', 'trip', 'net']);
  assert.deepEqual(a.later.map((x) => x.id), ['far']);
});

test('мало записей: платежи всё равно видны, обычные траты не выдуманы', () => {
  const a = ahead(make([pay('p', '2027-01-15', 2000000)]), TODAY);
  assert.equal(a.perDay, null);
  assert.equal(a.months[1].left, 10000000 - 2000000);
});

test('валюта: по курсу, без курса честно не учтена', () => {
  const data = make([pay('usd', '2026-12-25', 10000, { currency: 'USD' })]);
  assert.ok(ahead(data, TODAY).skipped);
  data.settings = [{ id: 'rates', value: { USD: 400000, EUR: null, at: null } }];
  assert.deepEqual([ahead(data, TODAY).skipped, ahead(data, TODAY).months[0].expense], [false, 400000]);
});

test('напоминание о разовой трате не повторяется каждый месяц; в сумму «в месяц» она не входит', () => {
  const data = make([pay('Страховка', '2026-12-28', 400000)]);
  assert.equal(reminders(data, { ...REMIND, monthly: 'off', limits: 'off' }, new Date(2026, 11, 21, 10)).filter((x) => /Страховка/.test(JSON.stringify(x))).length, 2, 'накануне и в сам день, без повторов через месяц');
  assert.equal(perMonth(data), 0);
});

test('копия и сервер: новый номер формата только там, где есть разовая трата', () => {
  const now = new Date('2026-12-21T10:00:00Z');
  const plain = make([pay('net', TODAY, 30000, { every: 'month' })]);
  const once = make([pay('one', TODAY, 30000)]);
  assert.equal(JSON.parse(toBackup(plain, now)).schema, 4);
  assert.equal(JSON.parse(toBackup(once, now)).schema, 5);
  assert.deepEqual(fromBackup(toBackup(once, now)), once);
  const records = [...toRecords({ data: once, changes: {} }).values()];
  assert.deepEqual(records.filter((r) => JSON.parse(r).schema !== 4).map((r) => JSON.parse(r).key), ['payments/one']);
  assert.deepEqual(fromRecords(records).data.payments, once.payments);
});
