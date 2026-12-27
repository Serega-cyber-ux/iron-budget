import test from 'node:test';
import assert from 'node:assert/strict';
import { FormError, accountChoices, accountDraft, buildAccount, buildCategory, buildOperation, categoryChoices, categoryDraft, operationDraft, put, usedBy } from '../js/edit.js';
import { moneyInput, parseMoney } from '../js/money.js';
import { validateData } from '../js/data.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-21';

test('ввод суммы: только точные копейки', () => {
  const cases = { 125: 12500, '125,5': 12550, '125.05': 12505, '1 234,50': 123450, '1\u00a0000': 100000, '0,1': 10, '-20': -2000, '−20': -2000, 0: 0, '-0': 0 };
  for (const [text, minor] of Object.entries(cases)) assert.equal(parseMoney(text), minor, text);
  for (const bad of ['1,234', '1.2.3', 'abc', '1e5', ',5', '5,', '--5', '99999999999999']) assert.equal(parseMoney(bad), null, bad);
  assert.equal(parseMoney('  '), undefined);
  for (const minor of [0, 5, 50, 12345, 100, -7]) assert.equal(parseMoney(moneyInput(minor)), minor);
});

const draft = (rest) => ({ ...operationDraft(sample(), null, TODAY), amount: '50', categoryId: 'food', ...rest });

test('новая операция: сегодня, счёт последней записи', () => {
  const o = buildOperation(sample(), draft({ note: ' чай ' }), null, 'new');
  assert.deepEqual(o, { id: 'new', type: 'expense', date: TODAY, amount: 5000, currency: 'UAH', base: 5000, accountId: 'a1', toAccountId: null, categoryId: 'food', note: 'чай' });
  validateData(put('operations', o)(sample()));
});

test('незаполненная операция не сохраняется', () => {
  for (const [rest, message] of [
    [{ amount: '' }, /Укажите сумму/],
    [{ amount: '0' }, /больше нуля/],
    [{ amount: '-5' }, /больше нуля/],
    [{ amount: 'сто' }, /больше нуля/],
    [{ date: '' }, /дату/],
    [{ categoryId: '' }, /категорию/],
    [{ type: 'income' }, /категорию/],
    [{ type: 'transfer' }, /на какой счёт/],
    [{ type: 'transfer', toAccountId: 'a1' }, /разных/],
  ]) {
    assert.throws(() => buildOperation(sample(), draft(rest), null, 'x'), (e) => e instanceof FormError && message.test(e.message), JSON.stringify(rest));
  }
});

test('открыть и сохранить без правок — запись не меняется', () => {
  const data = sample();
  for (const o of data.operations) assert.deepEqual(buildOperation(data, operationDraft(data, o), o), o);
});

test('у записи в евро правится сумма в гривне', () => {
  const data = sample();
  const o = data.operations[3];
  const next = buildOperation(data, { ...operationDraft(data, o), base: '486' }, o);
  assert.deepEqual([next.amount, next.currency, next.base], [1000, 'EUR', 48600]);
});

test('скрытое не предлагается, но остаётся в старой записи', () => {
  const data = sample();
  data.accounts.push({ ...data.accounts[0], id: 'a2', name: 'Старый', archived: true });
  data.categories[0].archived = true;
  assert.deepEqual(accountChoices(data).map((a) => a.id), ['a1']);
  assert.equal(accountChoices(data, 'a2').length, 2);
  assert.ok(!categoryChoices(data, 'expense').some((c) => c.id === 'food'));
  assert.ok(categoryChoices(data, 'expense', 'food').some((c) => c.id === 'food'));
});

test('счета и категории: проверка названия, остатка и лимита', () => {
  const data = sample();
  assert.equal(buildAccount(data, { name: ' Карта ', start: '-10,5' }, null, 'n').start, -1050);
  assert.equal(buildAccount(data, { name: 'Карта', start: '' }, null, 'n').start, 0);
  assert.throws(() => buildAccount(data, { name: '', start: '' }, null, 'n'), /название/);
  assert.throws(() => buildAccount(data, { name: 'общий', start: '' }, null, 'n'), /уже есть/);
  assert.throws(() => buildAccount(data, { name: 'К', start: 'x' }, null, 'n'), /число/);
  assert.equal(buildCategory(data, { ...categoryDraft(null, 'expense'), name: 'Спорт', limit: '100' }, null, 'n').limit, 10000);
  assert.equal(buildCategory(data, { ...categoryDraft(null, 'income'), name: 'Еда' }, null, 'n').limit, null);
  assert.throws(() => buildCategory(data, { ...categoryDraft(null, 'expense'), name: 'Спорт', limit: '-1' }, null, 'n'), /Лимит/);
  for (const a of data.accounts) assert.deepEqual(buildAccount(data, accountDraft(a), a), a);
  for (const c of data.categories) assert.deepEqual(buildCategory(data, categoryDraft(c), c), c);
  assert.equal(usedBy(data, 'food'), 2);
});
