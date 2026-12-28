// Подорожавшие подписки, вопросы строкой, покупка пополам, регулярный платёж и цель из строки, мелочь
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAsk } from '../js/ask.js';
import { parseOffer } from '../js/offer.js';
import { rises, sawRise } from '../js/price.js';
import { smalls } from '../js/small.js';
import { findRegular } from '../js/regular.js';
import { debtLeft } from '../js/plans.js';
import { emptyData, validateData } from '../js/data.js';
import { putSetting, setting } from '../js/settings.js';
import { accountBalances, totals } from '../js/stats.js';
import { FEATURES, GROUPS } from '../js/features.js';

const TODAY = '2026-12-21';
const base = () => putSetting('main', { accountId: 'a2' })(emptyData());
let n = 0;
const id = () => `n${n += 1}`;
const op = (date, amount, more = {}) => ({ id: id(), type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const withOps = (...operations) => validateData({ ...base(), operations });
const clean = (s) => s.replace(/\s/g, ' ');

// --- 5 ---

const netflix = (...sums) => sums.map((amount, i) => op(`2026-${String(13 - sums.length + i).padStart(2, '0')}-10`, amount, { note: 'Netflix', categoryId: 'e10' }));
test('подписка подорожала: замечаем, считаем за год, второй раз не говорим', () => {
  const data = withOps(...netflix(22900, 22900, 22900, 34900));
  const [x] = rises(data, TODAY);
  assert.deepEqual([x.name, x.before, x.now, x.month, x.year, x.payment], ['Netflix', 22900, 34900, 12000, 144000, null]);
  assert.deepEqual(rises(validateData(sawRise(x)(data)), TODAY), []);
  // Подорожала ещё раз — скажем снова
  const next = sawRise(x)(data);
  assert.equal(rises({ ...next, operations: [...next.operations, op('2027-01-10', 34900, { note: 'Netflix', categoryId: 'e10' }), op('2027-02-10', 39900, { note: 'Netflix', categoryId: 'e10' })] }, '2027-02-11').length, 1);
  // В предложениях регулярных она тоже есть, хотя цена выросла больше чем на четверть
  assert.deepEqual(findRegular(data, TODAY).map((f) => [f.payment.name, f.payment.amount]), [['Netflix', 34900]]);
});
test('подорожание: свет каждый месяц разный, подешевело, давно, разовая цена', () => {
  for (const sums of [[50000, 62000, 58000, 90000], [34900, 34900, 22900], [22900, 34900], [22900, 22900, 34900, 34900, 34900, 34900, 34900]]) assert.deepEqual(rises(withOps(...netflix(...sums)), TODAY), [], String(sums));
  // Есть платёж со старой ценой — предложим обновить
  const data = { ...withOps(...netflix(22900, 22900, 34900)), payments: [{ id: 'p', type: 'expense', name: 'Netflix', amount: 22900, accountId: 'a2', categoryId: 'e10', every: 'month', next: '2027-01-10', day: 10, archived: false }] };
  assert.equal(rises(data, TODAY)[0].payment.id, 'p');
  assert.deepEqual(rises(putSetting('features', { off: ['payments'] })(data), TODAY), []);
});

// --- 6 ---

test('вопрос строкой: кофе за месяц и за год', () => {
  const data = withOps(op('2026-01-05', 8500, { note: 'кофе' }), op('2026-12-02', 9000, { note: 'Кофе с собой' }), op('2026-12-03', 100000, { note: 'продукты' }), op('2025-12-03', 5000, { note: 'кофе' }), op('2026-12-04', 30000, { categoryId: 'e2' }), op('2026-11-04', 20000, { categoryId: 'e2' }), op('2026-12-01', 4000000, { type: 'income', categoryId: 'i1' }));
  const ask = (text) => { const a = parseAsk(data, text, TODAY); return a && [a.title, ...a.facts.map(([k, v]) => clean(`${k}: ${v}`))]; };
  assert.deepEqual(ask('сколько потратил на кофе?'), ['Расход: кофе', 'Декабрь: 90 ₴', '2026 год: 175 ₴']);
  assert.deepEqual(ask('скільки витратив на каву'), ['Расход: каву', 'Декабрь: 0 ₴', '2026 год: 0 ₴']);
  assert.deepEqual(ask('сколько ушло на транспорт'), ['Расход: Транспорт', 'Декабрь: 300 ₴', '2026 год: 500 ₴']);
  assert.deepEqual(ask('сколько я потратил на транспорт в ноябре'), ['Расход: Транспорт', 'Ноябрь: 200 ₴']);
  assert.deepEqual(ask('сколько потратила на кофе в прошлом году'), ['Расход: кофе', '2025 год: 50 ₴']);
  assert.deepEqual(ask('сколько потратил в прошлом месяце'), ['Расход', 'Ноябрь: 200 ₴']);
  assert.deepEqual(ask('сколько потратил сегодня'), ['Расход', 'Сегодня: 0 ₴']);
  assert.deepEqual(ask('сколько потратил'), ['Расход', 'Декабрь: 1 390 ₴', '2026 год: 1 675 ₴']);
  assert.deepEqual(ask('сколько заработал'), ['Доход', 'Декабрь: 40 000 ₴', '2026 год: 40 000 ₴']);
  assert.equal(ask('сколько осталось денег')[0], 'Остаток');
  assert.match(parseAsk(data, 'сколько потратил на яхту', TODAY).note, /нет/);
  assert.deepEqual([parseAsk(data, 'сколько потратил на кофе', TODAY).filter.text, parseAsk(data, 'сколько потратил на транспорт', TODAY).filter.categoryId], ['кофе', 'e2']);
  for (const text of ['кофе 85', 'сколько-то дал 500', 'такси 240 вчера', 'несколько пирожков 90']) assert.equal(parseAsk(data, text, TODAY), null, text);
});
test('вопрос о январе в январе и о будущем месяце', () => {
  const data = withOps(op('2025-12-05', 7000), op('2026-01-02', 3000));
  const at = (text, today) => parseAsk(data, text, today).facts.map(([k, v]) => clean(`${k}: ${v}`));
  assert.deepEqual(at('сколько потратил в декабре', '2026-01-10'), ['Декабрь 2025: 70 ₴']);
  assert.deepEqual(at('сколько потратил в прошлом месяце', '2026-01-10'), ['Декабрь 2025: 70 ₴']);
});

test('вопрос: две категории, несколько месяцев, в среднем', () => {
  const data = withOps(op('2026-09-25', 1000), op('2026-10-05', 30000), op('2026-11-05', 10000, { categoryId: 'e2' }), op('2026-12-05', 5000), op('2026-12-06', 70000, { categoryId: 'e3' }));
  const ask = (text) => { const a = parseAsk(data, text, TODAY); return [a.title, ...a.facts.map(([k, v]) => clean(`${k}: ${v}`))]; };
  assert.deepEqual(ask('сколько потратил на еду и транспорт'), ['Расход: Еда, Транспорт', 'Декабрь: 50 ₴', '2026 год: 460 ₴']);
  assert.deepEqual(ask('сколько потратил за последние 3 месяца'), ['Расход', 'С 22 сентября: 1 160 ₴']);
  assert.deepEqual(ask('сколько потратил на еду за 30 дней'), ['Расход: Еда', 'С 22 ноября: 50 ₴']);
  assert.deepEqual(ask('сколько в среднем трачу на еду'), ['Расход: Еда', 'В среднем за месяц: 150 ₴'], 'октябрь и ноябрь — целые месяцы');
  assert.equal(parseAsk(data, 'сколько потратил на еду и транспорт', TODAY).filter, undefined, 'фильтр умеет только одну категорию');
});

// --- 7 ---

const build = (data, x, more = {}) => validateData(x.build(data, { ...x, ...more }, id).edit(data));
test('пополам: своя половина — расход, вторая — долг', () => {
  const data = base();
  const x = parseOffer(data, 'такси 200 пополам с Олегом', TODAY);
  assert.equal(x.kind, 'split');
  assert.match(clean(x.lines.join(' ')), /Вы: 100 ₴.*Олег: 100 ₴/);
  const after = build(data, x);
  assert.deepEqual(totals(after.operations), { income: 0, expense: 10000 });
  assert.equal(accountBalances(after).get('a2'), -20000, 'со счёта ушло всё');
  assert.deepEqual(after.debts.map((d) => [d.name, d.direction, debtLeft(d)]), [['Олег', 'owed', 10000]]);
  assert.equal(after.operations.find((o) => !o.debt).categoryId, 'e2');
  assert.equal(after.operations.find((o) => !o.debt).note, 'такси');
});
test('пополам: имена, трое, копейки, без имени', () => {
  const names = (text) => { const after = build(base(), parseOffer(base(), text, TODAY)); return [after.operations.find((o) => !o.debt).amount, ...after.debts.map((d) => `${d.name} ${d.amount}`)]; };
  assert.deepEqual(names('такси 200 пополам с Петей'), [10000, 'Петя 10000']);
  assert.deepEqual(names('пополам с женой продукты 500,01'), [25001, 'Жена 25000']);
  assert.deepEqual(names('обед 300 поровну с Сашей и Андреем'), [10000, 'Саша 10000', 'Андрей 10000']);
  assert.deepEqual(names('обед 300 на троих с Игорем и Машей'), [10000, 'Игорь 10000', 'Маша 10000']);
  const alone = parseOffer(base(), 'обед 300 на троих', TODAY);
  assert.equal(alone.needName, true);
  assert.throws(() => alone.build(base(), alone, id), /Кто/);
  assert.deepEqual(build(base(), alone, { offerName: 'Друзья' }).debts.map((d) => [d.name, d.amount]), [['Друзья', 20000]]);
  // Категорию не поняли — спросим, а не придумаем
  const odd = parseOffer(base(), 'абракадабра 200 пополам с Олегом', TODAY);
  assert.equal(odd.needCategory, true);
  assert.throws(() => odd.build(base(), odd, id), /категорию/);
  assert.equal(build(base(), odd, { offerCategory: 'e9' }).operations.find((o) => !o.debt).categoryId, 'e9');
  assert.equal(parseOffer(base(), 'пополам с Олегом', TODAY), null, 'без суммы делить нечего');
  assert.equal(parseOffer(putSetting('features', { off: ['debts'] })(base()), 'такси 200 пополам с Олегом', TODAY), null);
  assert.equal(parseOffer(base(), 'такси 200 пополам с Олегом с карты', TODAY).offerAccount, 'a2');
});

// --- 8 ---

test('каждый месяц: запись сегодня и платёж дальше', () => {
  const data = base();
  const x = parseOffer(data, 'netflix 349 каждый месяц', TODAY);
  assert.equal(x.kind, 'repeat');
  assert.match(clean(x.lines.join(' ')), /349 ₴ запишется сегодня.*21 января/);
  const after = build(data, x);
  assert.deepEqual(after.payments.map((p) => [p.name, p.amount, p.every, p.next, p.day, p.categoryId]), [['Netflix', 34900, 'month', '2027-01-21', 21, 'e10']]);
  assert.deepEqual(after.operations.map((o) => [o.date, o.amount, o.note]), [[TODAY, 34900, 'Netflix']]);
});
test('каждый месяц: число, неделя, год, доход, уже есть', () => {
  const pay = (text, data = base()) => { const after = build(data, parseOffer(data, text, TODAY)); return [after.operations.length, ...after.payments.flatMap((p) => [p.name, p.type, p.amount, p.every, p.next])]; };
  assert.deepEqual(pay('аренда 12000 каждый месяц до 5 числа'), [0, 'Аренда', 'expense', 1200000, 'month', '2027-01-05']);
  assert.deepEqual(pay('аренда 12000 каждое 25 число'), [0, 'Аренда', 'expense', 1200000, 'month', '2026-12-25']);
  assert.deepEqual(pay('зал 500 еженедельно'), [1, 'Зал', 'expense', 50000, 'week', '2026-12-28']);
  assert.deepEqual(pay('icloud 1200 раз в год вчера'), [1, 'Icloud', 'expense', 120000, 'year', '2027-12-20']);
  assert.deepEqual(pay('зарплата 40000 каждый месяц'), [1, 'Зарплата', 'income', 4000000, 'month', '2027-01-21']);
  const has = build(base(), parseOffer(base(), 'netflix 229 каждый месяц', TODAY));
  assert.deepEqual(pay('netflix 349 каждый месяц', has).slice(0, 4), [2, 'Netflix', 'expense', 34900], 'второй такой же не появляется, меняется сумма');
  assert.equal(pay('netflix 349 каждый месяц', has).length, 6);
  for (const text of ['netflix 349', 'netflix каждый месяц', 'откладываю 2000 каждый месяц']) assert.equal(parseOffer(base(), text, TODAY), null, text);
  assert.equal(parseOffer(putSetting('features', { off: ['payments'] })(base()), 'netflix 349 каждый месяц', TODAY), null);
});

// --- 9 ---

const goal = (name, more = {}) => ({ id: name, name, target: 1000000, saved: 100000, accountId: null, date: null, ...more });
test('отложил на отпуск: пополняем цель', () => {
  const data = { ...base(), goals: [goal('Отпуск'), goal('Ноутбук')] };
  const x = parseOffer(data, 'отложил на отпуск 2000', TODAY);
  assert.equal(x.kind, 'aside');
  assert.match(clean(x.lines.join(' ')), /станет 3 000 ₴ из 10 000 ₴/);
  const after = build(data, x);
  assert.deepEqual(after.goals.map((g) => g.saved).sort(), [100000, 300000]);
  assert.deepEqual(after.operations, [], 'это не расход');
  // Цель не названа, их несколько — выбираем
  const which = parseOffer(data, 'отложил 2000', TODAY);
  assert.deepEqual([which.needGoal, build(data, which, { offerGoal: 'Ноутбук' }).goals.find((g) => g.id === 'Ноутбук').saved], [true, 300000]);
  assert.throws(() => which.build(data, which, id), /цель/);
  assert.equal(build({ ...data, goals: [goal('Отпуск')] }, parseOffer({ ...data, goals: [goal('Отпуск')] }, 'отложила 2000', TODAY)).goals[0].saved, 300000);
});
test('отложил: цель на счёте, план на месяц, цели ещё нет', () => {
  const boxed = { ...base(), goals: [goal('Отпуск', { accountId: 'a3', saved: 0 })] };
  const after = build(boxed, parseOffer(boxed, 'отложил на отпуск 2000', TODAY));
  assert.deepEqual(after.operations.map((o) => [o.type, o.accountId, o.toAccountId, o.amount]), [['transfer', 'a2', 'a3', 200000]]);
  // Цель входит в план «Откладывать каждый месяц» — засчитывается и там
  const plan = { amount: 500000, day: 1, accountId: null, toAccountId: null, goalId: 'Отпуск', since: '2026-12' };
  const planned = putSetting('save', plan)({ ...base(), goals: [goal('Отпуск')] });
  const done = build(planned, parseOffer(planned, 'отложил на отпуск 2000', TODAY));
  assert.deepEqual([done.goals[0].saved, done.settings.filter((s) => s.id.startsWith('put:')).length], [300000, 1]);
  const none = parseOffer(base(), 'отложил на отпуск 2000', TODAY);
  assert.deepEqual([none.create.name, none.create.saved], ['Отпуск', '2000']);
  assert.equal(parseOffer(base(), 'отложил 2000', TODAY), null);
  assert.equal(parseOffer({ ...base(), categories: [...base().categories, { id: 'z', type: 'expense', name: 'Отпуск', limit: null, archived: false }] }, 'отложил на отпуск 2000', TODAY), null, 'своя категория — решение человека');
});

// --- 10 ---

test('мелочь: частые небольшие траты за месяц и за год', () => {
  const coffee = Array.from({ length: 60 }, (_, i) => op(`2026-${String(7 + (i % 6)).padStart(2, '0')}-${String(1 + Math.floor(i / 6) * 2).padStart(2, '0')}`, 8500, { note: i % 2 ? 'кофе' : 'Кофе' }));
  const phone = Array.from({ length: 6 }, (_, i) => op(`2026-${String(7 + i).padStart(2, '0')}-03`, 15000, { note: 'телефон' }));
  const data = withOps(...coffee, ...phone, op('2026-12-01', 900000, { note: 'куртка' }), op('2026-12-02', 5000, { note: 'жвачка' }));
  const s = smalls(data, TODAY);
  assert.deepEqual(s.rows.map((r) => [r.name, r.times, r.year, r.month]), [['Кофе', 60, 510000, 85000]]);
  assert.equal(s.since, '2026-07-01');
  assert.equal(smalls(withOps(op('2026-12-01', 5000)), TODAY), null);
  assert.ok(FEATURES.some((f) => f.id === 'small') && GROUPS.some((g) => g.ids.includes('small')), 'карточку можно выключить');
  assert.equal(smalls(putSetting('features', { off: ['small'] })(data), TODAY), null);
  assert.deepEqual(setting(data, 'prices'), { seen: [] });
});
