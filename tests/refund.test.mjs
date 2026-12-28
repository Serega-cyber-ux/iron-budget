// Честные цифры: год с неполным прошлым, сумма рядом с другими числами, возврат за покупку, обмен валюты
import test from 'node:test';
import assert from 'node:assert/strict';
import * as quick from '../js/quick.js';
import * as stats from '../js/stats.js';
import * as edit from '../js/edit.js';
import { allowance, partial } from '../js/budget.js';
import { review, applyReview } from '../js/bank.js';
import { emptyData, readBackup, toBackup, validateData } from '../js/data.js';
import { forecast } from '../js/forecast.js';
import { merge } from '../js/merge.js';
import { putSetting } from '../js/settings.js';
import { buildTable } from '../js/table.js';
import { templateDraft } from '../js/templates.js';

const TODAY = '2026-12-21';
const base = () => putSetting('main', { accountId: 'a2' })(emptyData());
let n = 0;
const op = (date, amount, more = {}) => ({ id: `t${n += 1}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const back = (date, amount, refund = 'e6', more = {}) => op(date, amount, { type: 'income', categoryId: 'i6', refund, ...more });
const withOps = (...operations) => validateData({ ...base(), operations });
const parse = (text, data = base()) => quick.parseQuick(data, text, TODAY);

// --- 1. Год ---

test('год: сравниваем только с того дня, с которого есть прошлогодние записи', () => {
  const data = withOps(op('2025-11-20', 100000), op('2025-12-10', 50000), op('2026-03-01', 900000), op('2026-11-19', 70000), op('2026-11-25', 110000), op('2026-12-05', 40000));
  const f = stats.yearFacts(data, '2026', TODAY);
  assert.deepEqual([f.now.expense, f.before.expense, f.since, f.whole.expense], [150000, 150000, '2025-11-20', 1120000]);
  assert.deepEqual([f.more, f.less], [[], []], 'раньше показывало «стали тратить больше» на весь год');
  // Год закончился — то же самое
  assert.deepEqual([stats.yearFacts(data, '2026', '2027-02-01').now.expense, stats.yearFacts(data, '2026', '2027-02-01').since], [150000, '2025-11-20']);
  // Общих дней ещё нет — сравнивать не с чем
  const early = stats.yearFacts(data, '2026', '2026-06-01');
  assert.deepEqual([early.hasPast, early.more, early.since], [false, [], '2025-11-20']);
});

test('год: полный прошлый год сравнивается как раньше', () => {
  const data = withOps(op('2024-06-01', 1), op('2025-03-01', 100000), op('2026-02-01', 300000));
  const f = stats.yearFacts(data, '2026', TODAY);
  assert.deepEqual([f.now.expense, f.before.expense, f.since], [300000, 100000, null]);
});

// --- 2. Сумма ---

test('срок «до 5 числа» — не сумма и не дата', () => {
  for (const [text, amount] of [['аренда 12000 до 5 числа', '12000'], ['аренда до 5 числа 12000', '12000'], ['аренда 12000 до 5-го числа', '12000'], ['аренда 12000 до 5-го', '12000'], ['аренда 12000 до 5 января', '12000'], ['аренда 12000 до 05.01', '12000']]) {
    const d = parse(text);
    assert.deepEqual([d.amount, d.date, d.categoryId], [amount, TODAY, 'e3'], text);
    assert.match(d.note, /до 0?5/, text);
  }
  assert.deepEqual([parse('аренда 12000 5 числа').amount, parse('аренда 12000 5 числа').date], ['12000', '2026-12-05']);
  assert.equal(parse('аренда 12000 25 числа').date, '2026-11-25', 'этого числа в месяце ещё не было');
  // Обычные даты читаются как раньше
  assert.deepEqual([parse('кофе 85 5 декабря').date, parse('кофе 85 05.12').date, parse('кофе 85 вчера').date], ['2026-12-05', '2026-12-05', '2026-12-20']);
});

test('«минус 100» и «скидка 100» вычитаются, и видно как', () => {
  for (const [text, amount, sum] of [['сильпо 640 минус 100', '540', '640 − 100 = 540'], ['сильпо 640 мінус 100', '540', '640 − 100 = 540'], ['сильпо 640 -100', '540', '640 − 100 = 540'], ['сильпо 640 - 100', '540', '640 − 100 = 540'],
    ['сильпо 640-100', '540', '640 − 100 = 540'], ['куртка 2000 скидка 200', '1800', '2000 − 200 = 1800'], ['сильпо 640 минус 100 минус 40', '500', '640 − 100 − 40 = 500'], ['сильпо шестьсот сорок минус сто', '540', '640 − 100 = 540']]) {
    const d = parse(text);
    assert.deepEqual([d.amount, d.sum, d.sure, /минус|мінус|скидка/.test(d.note)], [amount, sum, false, false], text);
    assert.match(quick.quickHint(d), /Посчитал: /, text);
  }
  assert.equal(parse('кофе - 85').amount, '85');
  assert.equal(parse('кофе - 85').sure, true);
  assert.equal(parse('куртка 2000 со скидкой 1800').amount, '1800');
  assert.equal(parse('пицца 200 и кола 50').amount, '250');
  assert.equal(parse('вода 2 - 40').amount, '40', 'меньше нуля не бывает');
});

// --- 3. Возврат ---

test('возврат уменьшает расход категории, а доход не трогает', () => {
  const data = withOps(op('2026-12-01', 5000000, { type: 'income', categoryId: 'i1' }), op('2026-12-05', 300000, { categoryId: 'e6' }), op('2026-12-06', 50000), back('2026-12-10', 120000));
  const ops = stats.inMonth(data, '2026-12');
  assert.deepEqual(stats.totals(ops), { income: 5000000, expense: 230000 });
  assert.deepEqual(stats.byCategory(data, ops, 'expense').map((x) => [x.category.id, x.total]), [['e6', 180000], ['e1', 50000]]);
  assert.deepEqual(stats.byCategory(data, ops, 'income').map((x) => x.category.id), ['i1']);
  assert.equal(stats.balance(data), 5000000 - 350000 + 120000, 'деньги вернулись на счёт');
  assert.equal(stats.monthly(data, '2026', 'expense')[11], 230000);
  assert.equal(stats.monthly(data, '2026', 'income')[11], 5000000);
  assert.equal(stats.monthly(data, '2026', 'e6')[11], 180000);
  assert.equal(stats.monthly(data, '2026', 'i6')[11], 0);
  assert.deepEqual(stats.monthFacts(data, '2026-12', TODAY).top.map((o) => o.amount), [300000, 50000]);
  const find = (filter) => stats.search(data, '2026-12', { ...stats.noFilter(), ...filter }).length;
  assert.deepEqual([find({ type: 'income' }), find({ type: 'expense' }), find({ categoryId: 'e6' }), find({ categoryId: 'i6' }), find({ text: 'одежда' })], [1, 3, 2, 0, 2]);
});

test('возврат больше трат месяца: ничего не ломается', () => {
  const data = withOps(op('2026-12-06', 50000), back('2026-12-10', 120000));
  const ops = stats.inMonth(data, '2026-12');
  assert.equal(stats.totals(ops).expense, -70000);
  assert.deepEqual(stats.byCategory(data, ops, 'expense').map((x) => x.category.id), ['e1']);
  assert.ok(stats.daily(data, '2026-12').every((x) => x >= 0), 'столбик не бывает ниже нуля');
  assert.ok(stats.monthly(withOps(back('2026-12-10', 120000)), '2026', 'expense').every((x) => x >= 0));
});

test('возврат освобождает лимит, а сумма на сегодня не подскакивает на весь возврат', () => {
  const money = op('2026-12-01', 9000000, { type: 'income', categoryId: 'i1' });
  const limit = (data, day = 1) => putSetting('budget', { total: 1100000, day, carry: null, start: null })(data);
  const before = limit(withOps(money, op('2026-12-05', 500000, { categoryId: 'e6' })));
  const after = { ...before, operations: [...before.operations, back(TODAY, 110000)] };
  const [a, b] = [allowance(before, TODAY), allowance(after, TODAY)];
  assert.equal(b.spentToday, 0);
  assert.equal(b.today - a.today, 10000, '1 100 ₴ разошлись на 11 оставшихся дней');
  // Купил и вернул в один день — как будто ничего не было
  const same = { ...before, operations: [...before.operations, op(TODAY, 110000, { categoryId: 'e6' }), back(TODAY, 110000)] };
  assert.equal(allowance(same, TODAY).today, a.today);
  // Лимит только у одной категории
  const some = { ...after, settings: [], categories: after.categories.map((c) => (c.id === 'e6' ? { ...c, limit: 600000 } : c)) };
  assert.equal(stats.limits(some, some.operations).find((x) => x.category.id === 'e6').spent, 390000);
  assert.equal(partial({ ...some, categories: some.categories.map((c) => ({ ...c, limit: c.id === 'e1' ? 100 : null })) }, TODAY).outside, 0);
});

test('возврат в прогнозе не считается тратой', () => {
  const list = Array.from({ length: 40 }, (_, i) => op(`2026-${i < 20 ? '11' : '12'}-${String((i % 20) + 1).padStart(2, '0')}`, 10000));
  const money = op('2026-11-01', 9000000, { type: 'income', categoryId: 'i1' });
  const [a, b] = [forecast(withOps(money, ...list), TODAY), forecast(withOps(money, ...list, back('2026-12-10', 100000, 'e1')), TODAY)];
  assert.ok(b.perDay <= a.perDay);
});

test('возврат: форма, правка, старые записи', () => {
  const data = withOps(op('2026-12-05', 300000, { categoryId: 'e6' }));
  const draft = { ...edit.operationDraft(data, null, TODAY), type: 'refund', amount: '1200', categoryId: 'e6' };
  const o = edit.buildOperation(data, draft, null, 'r1');
  assert.deepEqual([o.type, o.refund, o.amount, data.categories.find((c) => c.id === o.categoryId).type], ['income', 'e6', 120000, 'income']);
  const next = validateData(edit.put('operations', o)(data));
  const again = edit.operationDraft(next, o, TODAY);
  assert.deepEqual([again.type, again.categoryId, again.amount], ['refund', 'e6', '1200']);
  assert.deepEqual(edit.buildOperation(next, again, o, 'x'), o, 'открыл и сохранил — ничего не изменилось');
  // Сделали обычным доходом — пометки не остаётся
  assert.equal('refund' in edit.buildOperation(next, { ...again, type: 'income', categoryId: 'i6' }, o, 'x'), false);
  assert.throws(() => edit.buildOperation(data, { ...draft, categoryId: 'i6' }, null, 'r'), /категорию/);
  // Категорию, по которой есть возврат, просто так не удалить
  assert.equal(edit.usedBy({ ...next, operations: [o] }, 'e6'), 1);
  // Источников дохода нет — понятная ошибка, а не поломка
  assert.throws(() => edit.buildOperation({ ...data, categories: data.categories.filter((c) => c.type === 'expense') }, draft, null, 'r'), /источник дохода/);
  assert.throws(() => validateData({ ...data, operations: [back(TODAY, 1, 'нет')] }), /возврат/);
  assert.throws(() => validateData({ ...data, operations: [op(TODAY, 1, { refund: 'e6' })] }), /возврат/);
  // Записанное раньше как доход так и остаётся доходом
  const old = withOps(op(TODAY, 5000, { type: 'income', categoryId: 'i6', note: 'возврат rozetka' }));
  assert.equal(stats.totals(old.operations).income, 5000);
});

test('возврат: копия, таблица, объединение устройств', () => {
  const data = withOps(back('2026-12-10', 120000, 'e6', { note: 'куртка' }));
  assert.deepEqual(readBackup(toBackup(data, new Date())).data, data);
  assert.match(buildTable(data, { period: 'all', decimal: 'comma' }, TODAY).text, /2026-12-10;Возврат;1200,00;UAH;Карта;Одежда;куртка/);
  // Категорию удалили на другом устройстве, а здесь по ней возврат
  const other = { ...base(), categories: base().categories.filter((c) => c.id !== 'e6') };
  const both = merge({ data, changes: {} }, { data: other, changes: { 'categories/e6': -5 } });
  validateData(both.data);
  assert.equal(both.data.operations[0].refund, 'e6');
});

test('возврат строкой', () => {
  const data = withOps(op('2026-12-05', 300000, { categoryId: 'e6', note: 'rozetka' }));
  const d = parse('возврат rozetka 1200', data);
  assert.deepEqual([d.type, d.categoryId, d.amount, d.note], ['refund', 'e6', '1200', 'возврат rozetka']);
  for (const [text, category] of [['возврат кроссовки 1800', 'e6'], ['вернул кроссовки 1800', 'e6'], ['вернули за такси 200', 'e2'], ['повернення кросівки 300', '']]) assert.deepEqual([parse(text).type, parse(text).categoryId], ['refund', category], text);
  assert.deepEqual([parse('возврат 500').type, parse('возврат 500').categoryId, parse('возврат 500').sure], ['refund', '', false]);
  assert.match(quick.quickHint(parse('возврат 500')), /категорию/);
  // Налоги, кредиты и долги — не покупки
  for (const text of ['возврат налога 3000', 'возврат кредита 5000', 'возврат долга 500', 'вернули 500', 'зарплата 40000']) assert.notEqual(parse(text).type, 'refund', text);
  // Своя статья дохода «Возвраты» — решение человека
  const own = { ...base(), categories: [...base().categories, { id: 'mine', type: 'income', name: 'Возвраты', limit: null, archived: false }] };
  assert.deepEqual([parse('возврат rozetka 1200', own).type, parse('возврат rozetka 1200', own).categoryId], ['income', 'mine']);
  // Шаблон из такого слова остаётся допустимым
  assert.ok(['income', 'expense'].includes(templateDraft(base(), 'like-возврат', TODAY).type));
});

test('выписка: деньги из магазина — возврат, от людей — доход', () => {
  const item = (amount, mcc, note, minute = '2026-12-20T10:00') => ({ minute, amount, note, mcc, balance: null });
  const rows = (data, ...items) => review(data, {}, items, 'a2').rows;
  const [shop, person] = rows(base(), item(120000, 5651, 'Одежда Х'), item(50000, 4829, 'Від: Олег', '2026-12-20T11:00'));
  assert.deepEqual([shop.operation.type, shop.operation.refund], ['income', 'e6']);
  assert.deepEqual([person.operation.type, person.operation.refund], ['income', undefined]);
  validateData(applyReview(base(), review(base(), {}, [item(120000, 5651, 'Одежда Х')], 'a2')));
  // Возврат, записанный руками, узнаётся
  assert.equal(rows(withOps(back('2026-12-20', 120000)), item(120000, 5651, 'Одежда Х'))[0].status, 'twin');
  // Раньше человек записывал это доходом — продолжаем так же
  const past = withOps(op('2026-12-01', 5000, { type: 'income', categoryId: 'i6', note: 'Одежда Х' }));
  assert.equal(rows(past, item(120000, 5651, 'Одежда Х'))[0].operation.refund, undefined);
});

// --- 4. Обмен валюты ---

test('«купил 50 долларов» — обмен, а не трата', async () => {
  const { parseExchange } = await import('../js/exchange.js');
  const rich = { ...putSetting('rates', { USD: 420000, EUR: null, at: TODAY })(base()) };
  rich.accounts = [...rich.accounts, { id: 'usd', name: 'Доллары', currency: 'USD', start: 100000, archived: false }];
  const at = (text, data = rich) => parseExchange(data, text, TODAY);
  const buy = (text) => { const { draft: d } = at(text); return [d.type, d.accountId, d.toAccountId, d.amount, d.toAmount]; };
  assert.deepEqual(buy('купил 50 долларов'), ['transfer', 'a2', 'usd', '2100', '50']);
  assert.deepEqual(buy('купил 50 долларов по 42,5'), ['transfer', 'a2', 'usd', '2125', '50']);
  assert.deepEqual(buy('купила 50$ за 2150'), ['transfer', 'a2', 'usd', '2150', '50']);
  assert.deepEqual(buy('купил доллары 50 по 43'), ['transfer', 'a2', 'usd', '2150', '50']);
  assert.deepEqual(buy('обменял 2100 на 50 долларов'), ['transfer', 'a2', 'usd', '2100', '50']);
  assert.equal(at('купил 50 долларов вчера').draft.date, '2026-12-20');
  const o = edit.buildOperation(rich, at('купил 50 долларов за 2150').draft, null, 'x');
  assert.deepEqual([o.type, o.amount, o.currency, o.toAmount], ['transfer', 215000, 'UAH', 5000]);
  const after = validateData(edit.put('operations', o)(rich));
  assert.deepEqual(stats.totals(after.operations), { income: 0, expense: 0 });
  assert.equal(stats.accountBalances(after).get('usd'), 105000);

  const sell = (text) => { const { draft: d } = at(text); return [d.type, d.accountId, d.toAccountId, d.amount, d.currency, d.base]; };
  assert.deepEqual(sell('продал 50 долларов'), ['transfer', 'usd', 'a2', '50', 'USD', '2100']);
  assert.deepEqual(sell('поменял 50 долларов за 2050'), ['transfer', 'usd', 'a2', '50', 'USD', '2050']);
  assert.deepEqual(sell('продал 50 долларов по 41'), ['transfer', 'usd', 'a2', '50', 'USD', '2050']);
  // Курса нет — просим сумму, а не придумываем
  const norate = { ...rich, settings: rich.settings.filter((s) => s.id !== 'rates') };
  assert.equal(at('купил 50 долларов', norate).draft.amount, '');
  assert.match(at('купил 50 долларов', norate).draft.hint, /гривен/);
  // Счёта в валюте нет
  assert.deepEqual(at('купил 50 долларов', base()), { need: 'USD' });
  assert.deepEqual(at('купил 100 евро'), { need: 'EUR' });
  // Обычные покупки — не обмен
  for (const text of ['книга 25 долларов', 'купил книгу 25 долларов', 'купил хлеб 50', 'продал велосипед 100 долларов', 'купил 50', 'кофе 85']) assert.equal(at(text), null, text);
  // Для этого уже есть своя категория
  assert.equal(at('купил 50 долларов', { ...rich, categories: [...rich.categories, { id: 'v', type: 'expense', name: 'Валюта', limit: null, archived: false }] }), null);
});
