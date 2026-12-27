// Семь ошибок, из-за которых учёт путался: расчёты
import test from 'node:test';
import assert from 'node:assert/strict';
import { allowance } from '../js/budget.js';
import { emptyData, fromBackup, toBackup, validateData } from '../js/data.js';
import { doubts } from '../js/doubt.js';
import { put } from '../js/edit.js';
import { usualPerDay } from '../js/forecast.js';
import { buildDebt, buildLoan, buildRepay, debtDraft, debtLeft, isLent } from '../js/plans.js';
import { parseQuick, quickHint } from '../js/quick.js';
import { quietState } from '../js/saving.js';
import { balance, byCategory, daily, inMonth, limits, monthFacts, monthly, search, noFilter, totals } from '../js/stats.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-21';
const quick = (text, data = emptyData()) => parseQuick(data, text, TODAY);

test('быстрый ввод: несколько трат в строке складываются', () => {
  for (const [text, amount, note] of [
    ['пицца 200 и кола 50', '250', 'пицца и кола'],
    ['пицца 200, кола 50', '250', 'пицца, кола'],
    ['пицца 200 + кола 50,50', '250,50', 'пицца, кола'],
    ['хлеб 30, молоко 45, сыр 120 вчера', '195', 'хлеб, молоко, сыр'],
    ['пицца 200 грн и кола 50 грн', '250', 'пицца и кола'],
  ]) {
    const d = quick(text);
    assert.deepEqual([d.amount, d.note, d.sure], [amount, note, false], text);
  }
  assert.match(quickHint(quick('пицца 200 и кола 50')), /Сложил: 200 \+ 50 = 250/);
});

test('быстрый ввод: числа, которые складывать нельзя', () => {
  for (const [text, amount] of [['айфон 15 30000', '30000'], ['хлеб и молоко 120', '120'], ['кофе 85, 21 декабря', '85'], ['айфон 15, 30000 грн', '30000'], ['пицца 20 $ и кола 50 грн', '50'], ['продукты 1 240,50', '1240,50']]) {
    assert.equal(quick(text).amount, amount, text);
  }
});

test('быстрый ввод: снял наличные — это перевод, а не трата', () => {
  const data = emptyData();
  const id = (word) => data.accounts.find((a) => a.name.startsWith(word)).id;
  for (const text of ['снял 1000 наличными', 'снял 1000', 'сняла с карты 1000', 'обналичил 1000 в банкомате', 'зняв 1000 готівки', 'снял деньги 1000 вчера']) {
    const d = quick(text);
    assert.deepEqual([d.type, d.amount, d.accountId, d.toAccountId, d.sure], ['transfer', '1000', id('Карт'), id('Налич'), false], text);
  }
  assert.match(quickHint(quick('снял 1000')), /перевод/i);
  for (const text of ['снял квартиру 9000', 'снял дом на выходные 3000']) assert.equal(quick(text).type, 'expense', text);
  const card = { ...data, accounts: data.accounts.filter((a) => a.name.startsWith('Карт')) };
  assert.equal(quick('снял 1000', card).type, 'expense', 'без наличных переводить некуда');
});

const op = (rest) => ({ id: 'new', type: 'expense', date: TODAY, amount: 1000, base: 1000, currency: 'UAH', accountId: 'a1', toAccountId: null, categoryId: 'food', note: '', ...rest });
const sum = (n) => ({ amount: n, base: n });

test('странная запись: переспрашиваем один раз и по делу', () => {
  const data = sample(); // на счёте 4126,55 ₴
  const ask = (rest, original = null) => doubts(data, op(rest), original, TODAY).join(' ').replace(/\s/g, ' ');
  assert.equal(ask({}), '');
  assert.match(ask(sum(10000000)), /«Общий» 4 126,55 ₴.*−95 873,45 ₴/);
  assert.match(ask({ date: '2030-03-02' }), /в будущем: 2 марта 2030/);
  assert.match(ask({ date: '2016-12-21' }), /давняя: 21 декабря 2016/);
  assert.equal(ask({ date: '2027-01-15' }), '', 'ближайший месяц — обычное дело');
  assert.equal(ask({ date: '2026-11-01' }), '');
  assert.equal(ask({ type: 'income', categoryId: 'pay', ...sum(600000) }), '');
  const below = { ...data, operations: [...data.operations, op({ id: 'x', ...sum(600000) })] };
  assert.deepEqual(doubts(below, op(), null, TODAY), [], 'счёт уже в минусе: не надоедаем');
  const zero = { ...data, operations: [] };
  assert.deepEqual(doubts(zero, op(), null, TODAY), [], 'остаток не указан: не мешаем первой записи');
  // Правка: прежняя сумма уже списана
  const was = data.operations[1];
  assert.deepEqual(doubts(data, { ...was, ...sum(400000) }, was, TODAY), []);
  assert.equal(doubts(data, { ...was, ...sum(9900000) }, was, TODAY).length, 1);
});

test('последний день месяца: остаток лимитов — не повод потратить всё сегодня', () => {
  const data = sample(); // лимиты 1100 ₴, то есть 35 ₴ в день
  data.operations = [data.operations[0]];
  const last = allowance(data, '2026-12-31');
  assert.deepEqual([last.norm, last.today, last.spare], [3500, 3500, 110000]);
  assert.equal(allowance(data, '2026-12-01').norm, 3500);
  assert.equal(allowance(data, '2026-12-01').spare, undefined);
  const before = allowance(data, '2026-12-30');
  assert.deepEqual([before.norm, before.next], [3500, 3500]);
  // Середина месяца считается как раньше
  assert.equal(allowance(data, '2026-12-22').norm, 11000);
});

const lend = (rest = {}, data = sample()) => {
  const draft = { ...debtDraft(null, TODAY), direction: 'owed', name: 'Вася', amount: '500', accountId: 'a1', ...rest };
  return buildLoan(data, draft, buildDebt(draft, null, 'd'), 'loan', TODAY).edit(data);
};

test('дал в долг: деньги уходят со счёта, но это не трата; вернул — приходят', () => {
  const data = sample();
  const facts = (d) => [totals(inMonth(d, '2026-12')), byCategory(d, d.operations, 'expense').map((x) => x.total), limits(d, d.operations).map((x) => x.left), daily(d, '2026-12'),
    monthFacts(d, '2026-12', TODAY).top.length, monthly(d, '2026', 'expense'), monthly(d, '2026', 'other'), usualPerDay(d, TODAY), quietState(d, TODAY), search(d, '2026-12', { ...noFilter(), categoryId: 'other' }).length];
  const given = validateData(lend());
  assert.equal(balance(given), balance(data) - 50000);
  assert.deepEqual(facts(given), facts(data), 'в отчётах ничего не изменилось');
  assert.ok(isLent(given, given.debts[0]));
  const repay = debtDraft(given.debts[0], TODAY, given).repay;
  assert.equal(repay.accountId, 'a1', 'возврат — туда же, откуда дали');
  const back = validateData(buildRepay(given, { ...repay, amount: '200' }, given.debts[0], 'r', 'back').edit(given));
  assert.equal(balance(back), balance(data) - 30000);
  assert.equal(debtLeft(back.debts[0]), 30000);
  assert.deepEqual(facts(back), facts(data));
  assert.deepEqual(fromBackup(toBackup(back, new Date())), back, 'копия открывается без потерь');
});

test('взял в долг: остаток растёт, доход — нет', () => {
  const data = sample();
  const took = validateData(lend({ direction: 'owe' }));
  assert.equal(balance(took), balance(data) + 50000);
  assert.deepEqual(totals(took.operations), totals(data.operations));
});

test('долг: счёт нужно выбрать, молча остаток не остаётся прежним', () => {
  assert.throws(() => lend({ accountId: '?' }), /с какого счёта/i);
  assert.throws(() => lend({ accountId: '?', direction: 'owe' }), /на какой счёт/i);
  const apart = lend({ accountId: '' });
  assert.equal(balance(apart), balance(sample()));
  assert.equal(apart.operations.length, 5);
  const debt = apart.debts[0];
  assert.ok(!isLent(apart, debt));
  assert.throws(() => buildRepay(apart, debtDraft(debt, TODAY, apart).repay, debt, 'r', 'o'), /на какой счёт/i);
  assert.throws(() => lend({ accountId: 'нет такого' }), /счёт/i);
});

test('исправили сумму долга — исправилась и операция', () => {
  const data = lend();
  const draft = { ...debtDraft(data.debts[0], TODAY, data), amount: '700' };
  const next = validateData(buildLoan(data, draft, buildDebt(draft, data.debts[0]), 'x', TODAY).edit(data));
  assert.equal(balance(next), balance(sample()) - 70000);
  assert.equal(next.operations.length, 6);
});

test('старые долги и записи о возврате остаются как были', () => {
  const debt = { id: 'd', direction: 'owe', name: 'Оля', amount: 1000, date: null, note: '', repaid: [] };
  const data = validateData(put('debts', debt)(sample()));
  const next = buildRepay(data, { amount: '4', date: TODAY, accountId: 'a1', categoryId: 'other' }, debt, 'r', 'op').edit(data);
  assert.equal(next.operations.at(-1).debt, undefined);
  assert.equal(totals(next.operations).expense, totals(data.operations).expense + 400);
});
