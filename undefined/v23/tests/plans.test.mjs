import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { addDays, nextDate } from '../js/dates.js';
import { FormError, plansWith, put } from '../js/edit.js';
import { DataError, fromBackup, validateData } from '../js/data.js';
import { balance } from '../js/stats.js';
import { repayOperation } from '../js/plans.js';
import {
  addToGoal, buildDebt, buildGoal, buildPayment, buildRepay, debtDraft, debtLeft, debtTotals, duePayments,
  goalDraft, goalState, paymentDraft, recordPayment, skipPayment, soonPayments,
} from '../js/plans.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-21';
const fails = (fn, message) => assert.throws(fn, (e) => e instanceof FormError && message.test(e.message));

test('копия формата 2 открывается без потерь', async () => {
  const old = JSON.parse(await readFile(new URL('fixtures/backup-v2.json', import.meta.url), 'utf8'));
  assert.equal(old.schema, 2);
  assert.deepEqual(fromBackup(JSON.stringify(old)), { ...old.data, goals: [], payments: [], debts: [], settings: [] });
});

test('следующий срок: 31-е число, високосный год, неделя через Новый год', () => {
  const walk = (date, every, day, n) => { const out = []; let d = date; for (let i = 0; i < n; i += 1) out.push(d = nextDate(d, every, day)); return out; };
  assert.deepEqual(walk('2027-12-31', 'month', 31, 3), ['2028-01-31', '2028-02-29', '2028-03-31']);
  assert.deepEqual(walk('2028-02-29', 'year', 29, 4), ['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  assert.deepEqual(walk('2026-12-28', 'week', 28, 1), ['2027-01-04']);
  assert.equal(addDays('2026-03-28', 2), '2026-03-30'); // перевод часов не сдвигает дату
});

test('цель: вручную, по счёту, сколько откладывать в месяц', () => {
  const data = sample();
  const goal = buildGoal(data, { ...goalDraft(), name: ' Мак ', target: '1000', saved: '400', date: '2027-02-10' }, null, 'g');
  validateData(put('goals', goal)(data));
  assert.deepEqual(goalState(data, goal, TODAY), { saved: 40000, left: 60000, currency: 'UAH', late: false, perMonth: 30000 });
  assert.deepEqual(goalState(data, { ...goal, date: '2026-12-01' }, TODAY), { saved: 40000, left: 60000, currency: 'UAH', late: true, perMonth: null });
  assert.equal(goalState(data, { ...goal, accountId: 'a1' }, TODAY).saved, balance(data));
  assert.equal(addToGoal(goal, -40000).saved, 0);
  fails(() => addToGoal(goal, -40001), /больше, чем отложено/);
  fails(() => buildGoal(data, { ...goalDraft(), name: 'x' }, null, 'g'), /сколько нужно/);
  assert.deepEqual(buildGoal(data, goalDraft(goal), goal), goal);
});

const payment = (rest = {}) => buildPayment(sample(), { ...paymentDraft(sample(), null, TODAY), name: 'Связь', amount: '150', categoryId: 'other', ...rest }, null, 'p');

test('платёж: срок, запись операции и пропуск', () => {
  const p = payment({ next: '2026-10-31' });
  const data = put('payments', p)(sample());
  validateData(data);
  assert.deepEqual(duePayments(data, TODAY).map((x) => x.id), ['p']);
  assert.deepEqual(duePayments(data, '2026-10-30'), []);
  assert.equal(soonPayments(data, '2026-10-24').length, 1);
  assert.equal(soonPayments(data, '2026-10-23').length, 0);

  const { operation, edit } = recordPayment(p, TODAY, 'op');
  assert.deepEqual([operation.date, operation.base, operation.note], ['2026-10-31', 15000, 'Связь']);
  const next = validateData(edit(data));
  assert.equal(next.payments[0].next, '2026-11-30');
  assert.equal(skipPayment(next.payments[0])(next).payments[0].next, '2026-12-31', 'снова 31-е');
  assert.equal(next.operations.at(-1), operation);
  assert.equal(recordPayment({ ...p, next: '2026-12-25' }, TODAY, 'x').operation.date, TODAY, 'заранее — сегодняшним днём');
  assert.equal(duePayments(put('payments', { ...p, archived: true })(data), TODAY).length, 0);
});

test('правка платежа не забывает 31-е число', () => {
  const p = { ...payment({ next: '2026-10-31' }), next: '2026-11-30' };
  const edit = (rest) => buildPayment(sample(), { ...paymentDraft(sample(), p, TODAY), ...rest }, p);
  assert.equal(edit({ amount: '200' }).day, 31);
  assert.equal(edit({ next: '2026-12-05' }).day, 5);
});

test('долг: частичный возврат, операция по желанию', () => {
  const debt = buildDebt({ ...debtDraft(null, TODAY), name: 'Гриша', amount: '500', direction: 'owed' }, null, 'd');
  const data = validateData(put('debts', debt)(sample()));
  const repay = (rest, from = debt) => buildRepay(data, { ...debtDraft(from, TODAY).repay, ...rest }, from, 'r1', 'op');
  const part = repay({ amount: '200' }).edit(data);
  validateData(part);
  assert.equal(debtLeft(part.debts[0]), 30000);
  assert.deepEqual(debtTotals(part), { owe: 0, owed: 30000 });
  assert.equal(balance(part), balance(data));

  fails(() => repay({ accountId: 'a1' }), /категорию/);
  const full = validateData(repay({ accountId: 'a1', categoryId: 'pay' }).edit(data));
  assert.equal(balance(full), balance(data) + 50000);
  assert.equal(debtLeft(full.debts[0]), 0);
  fails(() => repay({ amount: '500,01' }), /больше, чем осталось/);
  fails(() => buildDebt({ ...debtDraft(part.debts[0], TODAY), amount: '100' }, part.debts[0]), /уже возвращено/);
});

test('испорченные планы не принимаются, счёт с планами занят', () => {
  const data = put('payments', payment())(sample());
  assert.equal(plansWith(data, 'a1'), 1);
  assert.equal(plansWith(data, 'other'), 1);
  for (const rest of [{ every: 'day' }, { day: 32 }, { amount: 0 }, { categoryId: 'pay' }, { accountId: 'x' }, { next: '2026-02-30' }]) {
    assert.throws(() => validateData(put('payments', { ...data.payments[0], ...rest })(data)), DataError, JSON.stringify(rest));
  }
});

test('возврат помнит свою операцию; у старых возвратов она находится по описанию', () => {
  const debt = { id: 'd', direction: 'owe', name: 'Оля', amount: 1000, date: null, note: '', repaid: [] };
  const data = { ...sample(), debts: [debt] };
  const { edit } = buildRepay(data, { amount: '4', date: '2026-12-20', accountId: 'a1', categoryId: 'other' }, debt, 'r', 'op');
  const next = validateData(edit(data));
  const [part] = next.debts[0].repaid;
  assert.equal(repayOperation(next, next.debts[0], part).id, 'op');
  const old = { id: 'r', date: part.date, amount: part.amount };
  assert.equal(repayOperation(next, next.debts[0], old).id, 'op');
  assert.equal(repayOperation(next, next.debts[0], { ...old, amount: 5 }), null);
  const twice = { ...next, operations: [...next.operations, { ...next.operations.at(-1), id: 'op2' }] };
  assert.equal(repayOperation(twice, next.debts[0], old), null, 'две похожие — не угадываем');
});
