import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInvest, intoInvest, investDraft, investPreview, investState, investedIn, pickCategory, putWorth } from '../js/invest.js';
import { FormError, accountDraft, buildAccount, buildCategory, buildOperation, categoryDraft, operationDraft, put } from '../js/edit.js';
import { DataError, readBackup, toBackup, validateData } from '../js/data.js';
import { applyReview, review } from '../js/bank.js';
import { recordPayment } from '../js/plans.js';
import { accountBalances, balance } from '../js/stats.js';
import { restState } from '../js/saving.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-23';
const op = (id, type, date, amount, categoryId, rest = {}) => ({ id, type, date, amount, currency: 'UAH', base: amount, accountId: 'a1', categoryId, toAccountId: null, note: '', ...rest });

// В ноябре пришло 50 000 ₴, прожито 10 000 ₴ и куплено долларов на 90 000 ₴ — записано расходом
function make() {
  const data = sample();
  data.categories.push({ id: 'inv', type: 'expense', name: 'Инвестиции', limit: null, archived: false });
  data.operations = [
    op('i', 'income', '2026-11-02', 5000000, 'pay'), op('f', 'expense', '2026-11-03', 1000000, 'food'),
    op('x', 'expense', '2026-11-10', 3000000, 'inv', { note: 'доллары' }), op('y', 'expense', '2026-11-20', 6000001, 'inv'),
  ];
  return validateData(data);
}
const move = (data, patch = {}) => {
  const built = buildInvest(data, { ...investDraft(data), rate: '43', ...patch }, 'usd', TODAY);
  return { ...built, data: validateData(built.edit(data)) };
};

test('вложения, записанные расходом, перестают быть тратой: месяц больше не в минусе', () => {
  const before = make();
  assert.equal(restState(before, TODAY).list[0].rest, -5000001);
  const { data, count, account } = move(before, { units: '2100' });
  assert.deepEqual([count, account.name, account.kind, account.currency], [2, 'Инвестиции', 'invest', 'USD']);
  const [month] = restState(data, TODAY).list;
  assert.deepEqual([month.rest, month.share, month.invested], [4000000, 80, 9000001]);
  assert.equal(accountBalances(data).get('a1'), accountBalances(before).get('a1'), 'на карте столько же');
  assert.equal(balance(data), balance(before), 'вложенное не попало в остаток');
  assert.equal(accountBalances(data).get('usd'), 210000, 'сумма покупок сошлась до цента');
  assert.deepEqual(data.operations.map((o) => [o.id, o.date, o.amount]).sort(), before.operations.map((o) => [o.id, o.date, o.amount]).sort());
  assert.deepEqual(data.operations.filter((o) => o.type === 'transfer').map((o) => o.note).sort(), ['Инвестиции', 'доллары']);
  assert.deepEqual(readBackup(toBackup(data, new Date())).data, data);
});

test('сколько куплено не указали — считаем по курсу; гривневый счёт курса не требует', () => {
  const { data } = move(make());
  assert.equal(accountBalances(data).get('usd'), 209302);
  const uah = move(make(), { currency: 'UAH', rate: '' }).data;
  assert.equal(accountBalances(uah).get('usd'), 9000001);
  assert.ok(uah.operations.every((o) => o.toAmount === undefined));
});

test('можно перенести часть; чужую категорию сами не отмечаем', () => {
  const data = make();
  const draft = investDraft(data);
  assert.deepEqual([draft.categoryId, draft.take, draft.keep], ['inv', ['y', 'x'], true]);
  draft.categoryId = 'food';
  pickCategory(data, draft);
  assert.deepEqual([draft.take, draft.keep], [[], false]);
  assert.throws(() => move(data, { categoryId: 'food', take: [] }), FormError);
  assert.throws(() => move(data, { rate: '' }), FormError);
  const part = move(data, { take: ['x'], keep: false }).data;
  assert.equal(part.operations.find((o) => o.id === 'y').type, 'expense');
  assert.equal(part.categories.find((c) => c.id === 'inv').intoId, undefined);
  assert.equal(investPreview(part, investDraft(part)).ops.length, 1);
});

test('дальше эта категория сама пишется переводом: руками, платежом и из банка', () => {
  const { data } = move(make(), { units: '2100' });
  const draft = { ...operationDraft(data, null, TODAY), amount: '4300', categoryId: 'inv' };
  const made = buildOperation(data, draft, null, 'n');
  assert.deepEqual([made.type, made.toAccountId, made.categoryId, made.toAmount, made.note], ['transfer', 'usd', null, 10000, 'Инвестиции']);
  validateData(put('operations', made)(data));
  const paid = recordPayment({ id: 'p', name: 'Каждый месяц', type: 'expense', amount: 4300, categoryId: 'inv', accountId: 'a1', every: 'month', next: TODAY, day: 23, archived: false }, TODAY, 'p1', data);
  assert.equal(paid.operation.type, 'transfer');
  const plan = review(data, {}, [{ minute: '2026-12-22T10:00', amount: -430000, note: 'доллары', mcc: 0, balance: null }], 'a1');
  assert.equal(plan.rows[0].operation.categoryId, 'inv', 'узнали по прошлой записи');
  const loaded = validateData(applyReview(data, plan));
  assert.equal(accountBalances(loaded).get('usd'), 220000);
  assert.equal(intoInvest(data, op('z', 'expense', TODAY, 100, 'food')).type, 'expense');
  // Категорию снова сделали обычной
  const usual = buildCategory(data, { ...categoryDraft(data.categories.find((c) => c.id === 'inv')), intoId: '' }, data.categories.find((c) => c.id === 'inv'));
  assert.equal(buildOperation(put('categories', usual)(data), draft, null, 'n').type, 'expense');
});

test('стоимость можно обновить: операции те же, новые покупки прибавляются', () => {
  let { data } = move(make(), { units: '2100' });
  data = validateData(putWorth(data.accounts.at(-1), '2310')(data));
  const [x] = investState(data).list;
  assert.deepEqual([x.paid, x.gain, x.worth, x.base], [210000, 21000, 231000, 9933000]);
  const more = put('operations', op('m', 'transfer', TODAY, 430000, null, { toAccountId: 'usd', toAmount: 10000 }))(data);
  assert.equal(investState(more).list[0].worth, 241000);
  assert.throws(() => putWorth(x.account, 'много'), FormError);
  assert.equal(investState(putWorth(x.account, '0')(data)).list[0].worth, 0);
  // Правка счёта стоимость не сбрасывает, а обычный счёт снова входит в остаток
  const renamed = buildAccount(data, { ...accountDraft(x.account), name: 'Доллары' }, x.account);
  assert.deepEqual([renamed.gain, renamed.kind], [21000, 'invest']);
  const usual = buildAccount(data, { ...accountDraft(x.account), kind: '' }, x.account);
  assert.deepEqual([usual.gain, usual.kind], [undefined, undefined]);
  assert.equal(balance(put('accounts', usual)(data)), balance(data) + 9030000);
});

test('вывод денег обратно уменьшает вложенное; испорченные пометки не принимаем', () => {
  const { data } = move(make(), { units: '2100' });
  const back = op('b', 'transfer', TODAY, 10000, null, { currency: 'USD', base: 430000, accountId: 'usd', toAccountId: 'a1' });
  assert.equal(investedIn(data, [back]), -430000);
  const bad = (patch) => ({ ...data, accounts: data.accounts.map((a) => ({ ...a, ...patch })) });
  assert.throws(() => validateData(bad({ kind: 'другое' })), DataError);
  assert.throws(() => validateData(bad({ gain: 1.5 })), DataError);
});
