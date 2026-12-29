// Второй месяц с приложением: честное сравнение, мелочь без продуктов, счёт с человеком, зарплата в прогнозе, остаток рассрочки
import test from 'node:test';
import assert from 'node:assert/strict';
import { comparison } from '../js/stats.js';
import { smalls } from '../js/small.js';
import { findRegular } from '../js/regular.js';
import { peopleOf, settle, personDraft } from '../js/person.js';
import { PHRASES, phrasesFor } from '../js/phrases.js';
import { closeEarly, debtLeft, partsLeft } from '../js/plans.js';
import { parseAsk } from '../js/ask.js';
import { parseOffer, parseSeveral } from '../js/offer.js';
import { parseQuick } from '../js/quick.js';
import { emptyData, validateData } from '../js/data.js';
import { putSetting, setting } from '../js/settings.js';
import { accountBalances, totals } from '../js/stats.js';

const TODAY = '2026-12-21';
const base = () => putSetting('main', { accountId: 'a2' })(emptyData());
let n = 0;
const id = () => `n${n += 1}`;
const op = (date, amount, more = {}) => ({ id: id(), type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const withOps = (...operations) => validateData({ ...base(), operations });
const days = (from, count, amount, more) => Array.from({ length: count }, (_, i) => op(new Date(Date.UTC(2026, 11, from + i)).toISOString().slice(0, 10), amount, more));

test('записи начались посреди прошлого месяца — сравнивать не с чем', () => {
  const late = withOps(op('2026-11-18', 1000), op('2026-12-05', 5000));
  assert.equal(comparison(late, '2026-12', TODAY).since, '2026-11-18');
  assert.equal(comparison(withOps(op('2026-11-02', 1000), op('2026-12-05', 5000)), '2026-12', TODAY).since, null, 'пара дней погоды не делает');
  assert.equal(comparison(withOps(op('2026-09-02', 1000), op('2026-11-18', 1000)), '2026-12', TODAY).since, null);
  assert.equal(comparison(emptyData(), '2026-12', TODAY).since, null);
});

test('мелочь: продукты и безымянные покупки еды — не мелочь, остальное можно убрать самому', () => {
  const data = withOps(...days(1, 10, 20000, { note: 'сильпо' }), ...days(1, 10, 25000, { note: 'АТБ' }), ...days(1, 10, 21000), ...days(1, 10, 8500, { note: 'кофе' }), ...days(1, 10, 9000, { note: 'обед' }), ...days(1, 8, 12000, { categoryId: 'e2' }));
  assert.deepEqual(smalls(data, TODAY).rows.map((r) => r.name), ['Транспорт', 'Обед', 'Кофе']);
  const less = putSetting('small', { no: [smalls(data, TODAY).rows[1].key] })(data);
  assert.deepEqual([smalls(less, TODAY).rows.map((r) => r.name), smalls(less, TODAY).hidden], [['Транспорт', 'Кофе'], 1]);
  assert.equal(smalls(data, TODAY).hidden, 0);
  assert.deepEqual(setting(data, 'small'), { no: [] });
  const all = putSetting('small', { no: smalls(data, TODAY).rows.map((r) => r.key) })(data);
  assert.deepEqual([smalls(all, TODAY).rows, smalls(all, TODAY).hidden], [[], 3], 'убрал всё — карточка остаётся, чтобы можно было вернуть');
});

test('зарплату предлагаем учитывать со второго раза, случайный доход — с третьего', () => {
  const pay = (...dates) => dates.map((d, i) => op(d, 4200000 + i * 100000, { type: 'income', categoryId: 'i1' }));
  const [x] = findRegular(withOps(...pay('2026-11-05', '2026-12-05')), TODAY);
  assert.deepEqual([x.payment.type, x.payment.name, x.payment.amount, x.payment.next], ['income', 'Зарплата', 4300000, '2027-01-05']);
  assert.deepEqual(findRegular(withOps(...pay('2026-12-05')), TODAY), []);
  assert.deepEqual(findRegular(withOps(op('2026-11-05', 50000, { type: 'income', categoryId: 'i2' }), op('2026-12-05', 50000, { type: 'income', categoryId: 'i2' })), TODAY), []);
  const added = { ...withOps(...pay('2026-11-05', '2026-12-05')), payments: [{ id: 'p', ...x.payment }] };
  assert.deepEqual(findRegular(validateData(added), TODAY), []);
  assert.deepEqual(findRegular(putSetting('regular', { no: [x.key] })(withOps(...pay('2026-11-05', '2026-12-05'))), TODAY), []);
  // Аванс и зарплата с пометками — два разных поступления
  const two = withOps(...['аванс', 'зарплата'].flatMap((note, i) => [op(`2026-11-${20 - i * 15}`.replace(/-5$/, '-05'), 2000000, { type: 'income', categoryId: 'i1', note }), op(`2026-12-${20 - i * 15}`.replace(/-5$/, '-05'), 2000000, { type: 'income', categoryId: 'i1', note })]));
  assert.deepEqual(findRegular(two, TODAY).map((f) => f.payment.name).sort(), ['аванс', 'зарплата']);
});

const debt = (name, direction, amount, more = {}) => ({ id: id(), direction, name, amount, date: null, note: '', repaid: [], ...more });
// Долг, по которому деньги записаны: операция ушла или пришла
const lent = (name, direction, amount) => { const o = op('2026-12-01', amount, { type: direction === 'owed' ? 'expense' : 'income', categoryId: direction === 'owed' ? 'e9' : 'i1' }); const d = debt(name, direction, amount, { operationId: o.id }); return [d, { ...o, debt: d.id }]; };
test('общий счёт с человеком: сальдо и расчёт одной кнопкой', () => {
  const parts = [lent('Олег', 'owed', 10000), lent('олег', 'owe', 20000), lent('Олег ', 'owed', 15000)];
  const data = validateData({ ...base(), debts: [...parts.map(([d]) => ({ ...d, name: d.name.trim() })), debt('Маша', 'owe', 5000), debt('Олег', 'owed', 1000, { currency: 'USD' })], operations: parts.map(([, o]) => o) });
  const people = peopleOf(data);
  assert.deepEqual(people.map((p) => [p.name, p.currency, p.net, p.debts.length]), [['Олег', 'UAH', 5000, 3], ['Маша', 'UAH', -5000, 1], ['Олег', 'USD', 1000, 1]]);
  const was = accountBalances(data).get('a2');
  const done = settle(data, people[0], { ...personDraft(data, people[0], TODAY), accountId: 'a2' }, id);
  const after = validateData(done.edit(data));
  assert.deepEqual(after.debts.slice(0, 3).map(debtLeft), [0, 0, 0]);
  assert.equal(accountBalances(after).get('a2') - was, 5000, 'на счёт пришла только разница');
  assert.deepEqual(totals(after.operations), { income: 0, expense: 0 });
  assert.equal(debtLeft(after.debts[3]), 5000, 'чужие долги не тронуты');
  // Счёт сам — тот, откуда давали; не выбран — просим выбрать
  assert.equal(personDraft(data, people[0], TODAY).accountId, 'a2');
  assert.throws(() => settle(data, people[0], { ...personDraft(data, people[0], TODAY), accountId: '?' }, id), /счёт/i);
});
test('общий счёт: деньги по долгу раньше не записывали', () => {
  const data = validateData({ ...base(), debts: [debt('Олег', 'owed', 10000), debt('Олег', 'owe', 4000)] });
  const [p] = peopleOf(data);
  const draft = personDraft(data, p, TODAY);
  assert.equal(draft.accountId, '?');
  const quiet = validateData(settle(data, p, { ...draft, accountId: '' }, id).edit(data));
  assert.deepEqual([quiet.debts.map(debtLeft), quiet.operations.length], [[0, 0], 0]);
  assert.throws(() => settle(data, p, { ...draft, accountId: 'a2' }, id), /категорию/i);
  const loud = validateData(settle(data, p, { ...draft, accountId: 'a2', expenseId: 'e9', incomeId: 'i1' }, id).edit(data));
  assert.deepEqual(totals(loud.operations), { income: 10000, expense: 4000 });
});

test('рассрочка: сколько осталось и досрочное закрытие', () => {
  const p = { id: 'p', type: 'expense', name: 'Телефон', amount: 200000, accountId: 'a2', categoryId: 'e9', every: 'month', next: '2027-01-31', day: 31, times: 5, archived: false };
  assert.deepEqual(partsLeft(p), { sum: 1000000, last: '2027-05-31' });
  assert.equal(partsLeft({ ...p, times: undefined }), null);
  const data = validateData({ ...base(), payments: [p] });
  const { operation, edit } = closeEarly(p, TODAY, id(), data);
  const after = validateData(edit(data));
  assert.deepEqual([operation.amount, operation.date, after.payments.length, totals(after.operations).expense], [1000000, TODAY, 0, 1000000]);
});

test('«Что умеет строка»: каждый пример правда работает', () => {
  const data = validateData({ ...base(), goals: [{ id: 'g', name: 'Отпуск', target: 5000000, saved: 100000, accountId: null, date: null }], operations: [op('2026-11-05', 4200000, { type: 'income', categoryId: 'i1' }), op('2026-12-05', 4200000, { type: 'income', categoryId: 'i1' }), op('2026-12-20', 8500, { note: 'кофе' })] });
  assert.ok(PHRASES.length >= 4);
  for (const group of PHRASES) for (const { line, kind, about, maybe } of group.items) {
    assert.ok(about, line);
    const got = parseAsk(data, line, TODAY) ?? parseOffer(data, line, TODAY) ?? parseSeveral(data, line, TODAY);
    if (kind) assert.equal(got?.kind, kind, line);
    else { assert.equal(got, null, line); const q = parseQuick(data, line, TODAY); assert.ok(q.amount, line); }
    if (kind === 'answer') assert.ok(got.facts.length || (maybe && got.note), line);
  }
  // Выключенные функции не рекламируем
  const off = phrasesFor(putSetting('features', { off: ['debts', 'goals', 'payments', 'save'] })(data));
  assert.ok(!off.some((g) => g.items.some((x) => /Олег|отпуск|каждый месяц|рассрочк/.test(x.line))) && off.every((g) => g.items.length));
});
