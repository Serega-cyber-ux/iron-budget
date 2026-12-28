// Первый запуск и быстрая запись: расчёты
import test from 'node:test';
import assert from 'node:assert/strict';
import { calc } from '../js/money.js';
import { emptyData, fromBackup, toBackup, validateData } from '../js/data.js';
import { buildOperation, frequentFirst, operationDraft } from '../js/edit.js';
import { buildSplit } from '../js/split.js';
import { review } from '../js/bank.js';
import { newcomer } from '../js/features.js';
import { homeHint, wantsBank } from '../js/home.js';
import { merge } from '../js/merge.js';
import { parseQuick } from '../js/quick.js';
import { mainAccount, putSetting, setting } from '../js/settings.js';
import { buildStart, nextStep, startDraft } from '../js/start-view.js';
import { totals } from '../js/stats.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-21';
const op = (id, categoryId, date = TODAY, rest = {}) => ({ id, type: 'expense', date, amount: 100, base: 100, currency: 'UAH', accountId: 'a1', toAccountId: null, categoryId, note: '', ...rest });

test('калькулятор в сумме: целые копейки, порядок действий, ошибки', () => {
  for (const [text, want] of [['120+45', 16500], ['120 + 45,50', 16550], ['100-20', 8000], ['3×45', 13500], ['2*10+5', 2500], ['5+2×10', 2500], ['100÷3', 3333], ['0,1+0,2', 30],
    ['85', 8500], ['1 240,50', 124050], ['-5', -500], ['', undefined], ['120+', null], ['5÷0', null], ['+', null], ['1++2', null], ['сто', null], ['99999999999×99999', null]]) assert.equal(calc(text), want, text);
});

test('сумма-выражение записывается результатом', () => {
  const draft = { ...operationDraft(sample(), null, TODAY), amount: '120+45', categoryId: 'food' };
  assert.equal(buildOperation(sample(), draft, null, 'x').amount, 16500);
});

const withMain = (id, data = emptyData()) => putSetting('main', { accountId: id })(data);
test('основной счёт: быстрый ввод записывает сразу с первого дня', () => {
  const [cash, card] = emptyData().accounts;
  const sure = (text, data) => { const d = parseQuick(data, text, TODAY); return [d.sure, d.accountId]; };
  assert.equal(sure('кофе 85', emptyData())[0], false, 'без основного счёта всё как раньше');
  for (const text of ['кофе 85', 'такси 140', 'еда 100', 'сильпо 640,30', 'зарплата 30000']) assert.deepEqual(sure(text, withMain(card.id)), [true, card.id], text);
  assert.deepEqual(sure('кофе 85 наличными', withMain(card.id))[1], cash.id);
  for (const text of ['велосипед 5000', 'пицца 200 и кола 50', 'кофе', 'айфон 15 30000', 'снял 1000', 'кофе интернет 200']) assert.equal(sure(text, withMain(card.id))[0], false, text);
  const data = withMain(card.id);
  data.operations.push(op('1', 'e1', TODAY, { accountId: cash.id }));
  assert.equal(operationDraft(data, null, TODAY).accountId, card.id, 'форма тоже начинает с основного');
  assert.equal(mainAccount(withMain('нет такого')), null);
  validateData(data);
  assert.throws(() => validateData(withMain(5)));
});

test('частые категории первыми; свой порядок не трогаем', () => {
  const data = sample();
  const list = data.categories.filter((c) => c.type === 'expense');
  const names = (d) => frequentFirst(d, list, 'expense', TODAY).map((c) => c.id);
  data.operations = Array.from({ length: 9 }, (_, i) => op(`f${i}`, 'fun'));
  assert.deepEqual(names(data), ['food', 'fun', 'other'], 'записей мало — порядок обычный');
  data.operations.push(op('x', 'other'), op('y', 'food', '2025-01-01'));
  assert.deepEqual(names(data), ['fun', 'other', 'food']);
  const own = putSetting('order', { ...setting(data, 'order'), expense: ['food', 'fun', 'other'] })(data);
  assert.deepEqual(names(own), ['food', 'fun', 'other']);
});

test('чек по категориям: сумма сходится, ошибки понятны, банк узнаёт чек целиком', () => {
  const data = sample();
  let n = 0;
  const build = (parts, rest = {}) => buildSplit(data, { ...operationDraft(data, null, TODAY), amount: '500', categoryId: 'food', note: 'АТБ', parts, ...rest }, () => `s${++n}`);
  const list = build([{ amount: '120', categoryId: 'fun' }, { amount: '', categoryId: '' }, { amount: '30+0,50', categoryId: 'other' }]);
  assert.deepEqual(list.map((o) => [o.categoryId, o.amount, o.note]), [['food', 34950, 'АТБ'], ['fun', 12000, 'АТБ'], ['other', 3050, 'АТБ']]);
  assert.equal(new Set(list.map((o) => o.split)).size, 1);
  const next = validateData({ ...data, operations: [...data.operations, ...list] });
  assert.deepEqual(fromBackup(toBackup(next, new Date())), next);
  assert.equal(totals(next.operations).expense, totals(data.operations).expense + 50000);
  assert.throws(() => build([{ amount: '500', categoryId: 'fun' }]), /больше|остаться/);
  assert.throws(() => build([{ amount: '10', categoryId: '' }]), /категорию/);
  assert.throws(() => build([{ amount: '', categoryId: 'fun' }]), /сумму/i);
  const item = { minute: `${TODAY} 10:00`, amount: -50000, note: 'ATB', mcc: 5411, balance: null };
  const [row] = review(next, {}, [item], 'a1').rows;
  assert.equal(row.status, 'twin', 'вторую запись на ту же покупку не предлагаем');
  const marked = { ...next, operations: next.operations.map((o) => (o === row.twin ? { ...o, bank: row.operation.id } : o)) };
  assert.equal(review(marked, {}, [{ ...item, minute: `${TODAY} 11:00`, amount: -12000 }], 'a1').rows[0].status, 'new', 'часть узнанного чека — уже не отдельная покупка');
});

test('настройка: зарплата и основной счёт', () => {
  const data = emptyData();
  const draft = startDraft(data);
  while (draft.step < 3) nextStep(data, draft);
  Object.assign(draft, { salary: '30000', payday: '5' });
  assert.equal(nextStep(data, draft), false);
  assert.equal(nextStep(data, draft), true);
  const next = validateData(buildStart(data, draft, TODAY)(data));
  assert.deepEqual(next.payments.map((p) => [p.type, p.name, p.amount, p.every, p.next, p.day, p.accountId]), [['income', 'Зарплата', 3000000, 'month', '2027-01-05', 5, 'a2']]);
  assert.equal(mainAccount(next).id, 'a2');
  const at = (payday) => { draft.payday = payday; return buildStart(data, draft, TODAY)(data).payments[0].next; };
  assert.deepEqual([at('21'), at('31')], ['2026-12-21', '2026-12-31']);
  for (const [salary, payday] of [['много', '5'], ['30000', ''], ['30000', '32']]) {
    assert.throws(() => nextStep(data, Object.assign(draft, { step: 3, salary, payday })), /зарплат|числ/i, `${salary} ${payday}`);
  }
  Object.assign(draft, { salary: '', payday: '' });
  assert.deepEqual(buildStart(data, draft, TODAY)(data).payments, []);
});

test('основной счёт нового телефона не меняет привычки там, где уже есть данные', () => {
  const fresh = { data: withMain('a2', newcomer(emptyData())), changes: { 'settings/features': 2000, 'settings/main': 2000 } };
  const old = { data: sample(), changes: { 'operations/1': 1000 } };
  for (const both of [merge(fresh, old, { mine: true, theirs: false }), merge(old, fresh)]) assert.equal(mainAccount(both.data), null);
});

test('подсказка про экран «Домой» и предложение банка — только кому нужно', () => {
  const win = (userAgent, home = false, touch = 5) => ({ navigator: { userAgent, standalone: home, maxTouchPoints: touch }, matchMedia: () => ({ matches: home }) });
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile Safari/604';
  assert.equal(homeHint(win(iphone)), 'ios');
  assert.equal(homeHint(win(iphone, true)), null);
  assert.equal(homeHint(win('Mozilla/5.0 (Macintosh) Safari')), 'ios', 'iPad называет себя Mac');
  assert.equal(homeHint(win('Mozilla/5.0 (Macintosh) Safari', false, 0)), null);
  assert.equal(homeHint(win('Mozilla/5.0 (Linux; Android 15) Chrome')), 'android');
  const data = newcomer({ ...sample(), operations: ['01', '03', '05', '08', '09'].map((d) => op(d, 'food', `2026-12-${d}`)) });
  assert.ok(wantsBank(data, TODAY));
  assert.ok(!wantsBank(data, '2026-12-05'), 'первую неделю не отвлекаем');
  assert.ok(!wantsBank({ ...data, settings: [] }, TODAY), 'давним пользователям не предлагаем');
  assert.ok(!wantsBank({ ...data, operations: [...data.operations, op('mono:1', 'food')] }, TODAY));
});
