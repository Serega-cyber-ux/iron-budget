// Кто-то заплатил за меня, проценты, «2 по 85», рассрочка, взял из цели, команды, новые вопросы
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAsk } from '../js/ask.js';
import { parseOffer } from '../js/offer.js';
import { parseQuick } from '../js/quick.js';
import { buildPayment, debtLeft, paymentDraft, recordPayment, skipPayment, terms } from '../js/plans.js';
import { emptyData, validateData } from '../js/data.js';
import { putSetting } from '../js/settings.js';
import { accountBalances, totals } from '../js/stats.js';

const TODAY = '2026-12-21';
const base = () => putSetting('main', { accountId: 'a2' })(emptyData());
let n = 0;
const id = () => `n${n += 1}`;
const op = (date, amount, more = {}) => ({ id: id(), type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const withOps = (...operations) => validateData({ ...base(), operations });
const clean = (s) => s.replace(/\s/g, ' ');
const build = (data, x, more = {}) => validateData(x.build(data, { ...x, ...more }, id).edit(data));
const goal = (name, more = {}) => ({ id: name, name, target: 1000000, saved: 100000, accountId: null, date: null, ...more });

// --- 1 ---

test('Олег заплатил за меня: мой расход и мой долг, со счёта ничего не ушло', () => {
  assert.equal(parseOffer(base(), 'Аня заплатила за кофе 85', TODAY).kind, 'paid');
  for (const text of ['такси 200 Олег заплатил', 'Олег заплатил за меня 200 такси', 'олег заплатил за такси 200', 'за меня заплатил Олег такси 200', 'за такси 200 заплатил Олег']) {
    const x = parseOffer(base(), text, TODAY);
    assert.equal(x?.kind, 'paid', text);
    const after = build(base(), x);
    assert.deepEqual(totals(after.operations), { income: 0, expense: 20000 }, text);
    assert.equal(accountBalances(after).get('a2'), 0);
    assert.deepEqual(after.debts.map((d) => [d.name, d.direction, debtLeft(d)]), [['Олег', 'owe', 20000]], text);
    assert.equal(after.operations.find((o) => !o.debt).categoryId, 'e2', text);
    assert.equal(after.operations.find((o) => !o.debt).note, 'такси', text);
  }
  const half = build(base(), parseOffer(base(), 'такси 200 пополам, Олег заплатил', TODAY));
  assert.deepEqual([totals(half.operations).expense, debtLeft(half.debts[0])], [10000, 10000]);
  assert.deepEqual(build(base(), parseOffer(base(), 'мама заплатила за продукты 500', TODAY)).debts.map((d) => d.name), ['Мама']);
});
test('заплатил сам — обычная трата', () => {
  for (const text of ['заплатил за такси 200', 'Интернет оплатил 250', 'Аренду заплатил 5000', 'заплатил Олегу 200', 'такси 200', 'я заплатил за такси 200', 'вчера заплатил 200 за такси', 'Коммуналка оплатил 900']) assert.equal(parseOffer(base(), text, TODAY), null, text);
  assert.equal(parseOffer(putSetting('features', { off: ['debts'] })(base()), 'такси 200 Олег заплатил', TODAY), null);
});

// --- 2, 3 ---

test('проценты и количество', () => {
  const q = (text) => { const d = parseQuick(base(), text, TODAY); return [d.amount, d.note, d.sum ?? '']; };
  assert.deepEqual(q('такси 200 минус 10%'), ['180', 'такси', '200 − 10% = 180']);
  assert.deepEqual(q('куртка 2000 скидка 15 %'), ['1700', 'куртка', '2000 − 15% = 1700']);
  assert.deepEqual(q('куртка 2000 -15%'), ['1700', 'куртка', '2000 − 15% = 1700']);
  assert.deepEqual(q('ужин 900 чаевые 10%'), ['990', 'ужин', '900 + 10% = 990']);
  assert.deepEqual(q('ужин 900 плюс 10 процентов'), ['990', 'ужин', '900 + 10% = 990']);
  assert.deepEqual(q('ужин 99,99 скидка 7%'), ['92,99', 'ужин', '99,99 − 7% = 92,99']);
  assert.deepEqual(q('2 кофе по 85'), ['170', 'кофе', '2 × 85 = 170']);
  assert.deepEqual(q('кофе 3 шт по 85'), ['255', 'кофе', '3 × 85 = 255']);
  assert.deepEqual(q('бензин 20 литров по 58,50'), ['1170', 'бензин', '20 × 58,50 = 1170']);
  assert.deepEqual(q('мясо 1,5 кг по 240'), ['360', 'мясо', '1,5 × 240 = 360']);
  assert.deepEqual(q('кофе 85 х2'), ['170', 'кофе', '85 × 2 = 170']);
  assert.deepEqual(q('кофе 85*2'), ['170', 'кофе', '85 × 2 = 170']);
  assert.deepEqual(q('кофе 2 x 85 грн'), ['170', 'кофе', '2 × 85 = 170']);
  assert.deepEqual(q('2 кофе по 85 и булка 40')[0], '210');
  assert.deepEqual(q('два кофе по 85')[0], '170');
  assert.deepEqual(q('2 билета по 1 200 грн'), ['2400', 'билета', '2 × 1200 = 2400']);
  assert.equal(q('кофе 85, 3 шт')[0], '85', 'штуки — не деньги');
  assert.equal(q('зал 500 2 раза в неделю')[0], '500');
  assert.equal(q('500 на 3 месяца интернет')[0], '500');
  assert.equal(q('яйца 10 шт 65')[0], '65');
  // Посчитанное показываем в форме, молча не записываем
  for (const text of ['такси 200 минус 10%', '2 кофе по 85', 'кофе 85х2']) assert.equal(parseQuick(base(), text, TODAY).sure, false, text);
});
test('проценты и количество: где считать нечего, всё как раньше', () => {
  const q = (text) => { const d = parseQuick(base(), text, TODAY); return [d.amount, d.note]; };
  assert.deepEqual(q('такси по городу 200'), ['200', 'такси по городу']);
  assert.deepEqual(q('молоко 2.5% 48'), ['48', 'молоко 2.5%']);
  assert.deepEqual(q('кофе 85'), ['85', 'кофе']);
  assert.deepEqual(q('рамка 20х30 500'), ['500', 'рамка 20х30']);
  assert.deepEqual(q('аренда с 1 по 15 12000')[0], '12000');
  assert.equal(parseQuick(base(), 'кофе 85', TODAY).sure, true);
});

// --- 4 ---

test('рассрочка: первый платёж сегодня, остальные по месяцам, потом заканчивается', () => {
  const data = base();
  const x = parseOffer(data, 'купил телефон 12000 в рассрочку на 6 месяцев', TODAY);
  assert.equal(x.kind, 'parts');
  assert.match(clean(x.lines.join(' ')), /6 платежей по 2 000 ₴/);
  let after = build(data, x, { offerCategory: 'e9' });
  assert.deepEqual(after.operations.map((o) => [o.date, o.amount]), [[TODAY, 200000]]);
  assert.deepEqual(after.payments.map((p) => [p.name, p.amount, p.every, p.next, p.times]), [['Телефон', 200000, 'month', '2027-01-21', 5]]);
  assert.deepEqual(terms(after.payments[0], '2029-01-01').length, 5, 'в прогнозе — только пять');
  // Пропуск — это перенос: платежей осталось столько же
  assert.equal(skipPayment(after.payments[0])(after).payments[0].times, 5);
  for (let i = 0; i < 5; i += 1) after = validateData(recordPayment(after.payments[0], after.payments[0].next, id(), after).edit(after));
  assert.deepEqual([after.payments.length, after.operations.length, totals(after.operations).expense], [0, 6, 1200000]);
  const later = build(data, x, { offerCategory: 'e9', offerFirst: 'later' });
  assert.deepEqual([later.operations.length, later.payments[0].times, later.payments[0].next], [0, 6, '2027-01-21']);
});
test('рассрочка: разные слова, без числа платежей, один платёж назван', () => {
  const p = (text, more) => { const after = build(base(), parseOffer(base(), text, TODAY), { offerCategory: 'e9', offerFirst: 'later', ...more }); return [after.payments[0].name, after.payments[0].amount, after.payments[0].times]; };
  assert.deepEqual(p('телефон 12000 частями на 4 платежа'), ['Телефон', 300000, 4]);
  assert.deepEqual(p('ноутбук 30000 оплата частями 10 платежей'), ['Ноутбук', 300000, 10]);
  assert.deepEqual(p('телефон в рассрочку по 2000 на 6 месяцев'), ['Телефон', 200000, 6]);
  assert.deepEqual(p('iphone 15 pro 45000 в рассрочку на 10 месяцев'), ['Iphone 15 pro', 450000, 10]);
  assert.equal(parseOffer(base(), 'оплата частями 6000', TODAY).title, 'Рассрочка');
  assert.deepEqual(p('телефон 1000 в рассрочку на 3 месяца'), ['Телефон', 33333, 3]);
  const open = parseOffer(base(), 'телефон 12000 в рассрочку', TODAY);
  assert.equal(open.needTimes, true);
  assert.throws(() => open.build(base(), { ...open, offerCategory: 'e9' }, id), /сколько/i);
  assert.deepEqual(p('телефон 12000 в рассрочку', { offerTimes: '12' }), ['Телефон', 100000, 12]);
  assert.equal(parseOffer(putSetting('features', { off: ['payments'] })(base()), 'телефон 12000 в рассрочку на 6 месяцев', TODAY), null);
});
test('форма платежа: сколько раз ещё', () => {
  const data = base();
  const make = (more, old = null) => buildPayment(data, { ...paymentDraft(data, old, TODAY), name: 'Курсы', amount: '500', accountId: 'a2', categoryId: 'e9', ...more }, old, 'p');
  assert.equal('times' in make({}), false, 'обычный платёж не меняется');
  const p = make({ times: '3' });
  assert.equal(p.times, 3);
  assert.equal(paymentDraft(data, p, TODAY).times, '3');
  assert.equal('times' in make({ times: '' }, p), false);
  assert.equal('times' in make({ times: '3', every: 'once' }, p), false);
  for (const times of ['0', 'много', '2,5', '1000']) assert.throws(() => make({ times }), /раз/, times);
  assert.throws(() => validateData({ ...data, payments: [{ ...p, times: 0 }] }));
});

// --- 5 ---

test('взял из отпуска: цель уменьшается, это не доход', () => {
  const data = { ...base(), goals: [goal('Отпуск')] };
  for (const text of ['взял из отпуска 500', 'снял с отпуска 500', 'забрала 500 из цели отпуск']) {
    const after = build(data, parseOffer(data, text, TODAY));
    assert.deepEqual([after.goals[0].saved, after.operations.length], [50000, 0], text);
  }
  assert.throws(() => { const x = parseOffer(data, 'взял из отпуска 5000', TODAY); x.build(data, x, id); }, /больше/);
  const boxed = { ...base(), goals: [goal('Отпуск', { accountId: 'a3', saved: 0 })], operations: [op('2026-12-01', 300000, { type: 'income', categoryId: 'i1', accountId: 'a3' })] };
  const after = build(boxed, parseOffer(boxed, 'взял из отпуска 500', TODAY));
  assert.deepEqual(after.operations.slice(1).map((o) => [o.type, o.accountId, o.toAccountId, o.amount]), [['transfer', 'a3', 'a2', 50000]]);
  for (const text of ['снял с карты 1000', 'снял 1000', 'взял кофе 85', 'взял из дома 500']) assert.equal(parseOffer(data, text, TODAY), null, text);
});

// --- 6 ---

test('команды: отмени последнюю, повтори', () => {
  const data = withOps(op('2026-12-20', 20000, { note: 'такси', categoryId: 'e2' }), op('2026-12-20', 8500, { note: 'кофе' }), op('2026-12-21', 5000, { note: 'булка' }));
  const drop = parseOffer(data, 'отмени последнюю', TODAY);
  assert.equal(drop.kind, 'drop');
  assert.match(clean(drop.lines.join(' ')), /булка.*50 ₴/i);
  assert.deepEqual(build(data, drop).operations.map((o) => o.note), ['такси', 'кофе']);
  for (const text of ['удали последнюю запись', 'Отмени', 'удалить последнюю трату']) assert.equal(parseOffer(data, text, TODAY)?.kind, 'drop', text);
  const day = parseOffer(data, 'повтори вчера', TODAY);
  assert.match(clean(day.title), /2 записи.*285 ₴/);
  assert.deepEqual(build(data, day).operations.slice(3).map((o) => [o.date, o.note, o.amount]), [[TODAY, 'такси', 20000], [TODAY, 'кофе', 8500]]);
  assert.deepEqual(build(data, parseOffer(data, 'повтори последнюю', TODAY)).operations.slice(3).map((o) => o.note), ['булка']);
  assert.deepEqual(build(data, parseOffer(data, 'повтори такси', TODAY)).operations.slice(3).map((o) => [o.note, o.date]), [['такси', TODAY]]);
  assert.match(parseOffer(data, 'повтори яхту', TODAY).note, /Не нашёл/);
  assert.match(parseOffer(base(), 'отмени последнюю', TODAY).note, /нет/i);
  assert.equal(parseOffer(data, 'отмена подписки 200', TODAY), null);
  // Деньги по долгу и плановые платежи второй раз не записываем
  const own = withOps(op('2026-12-20', 100, { plan: true }));
  assert.equal(parseOffer(own, 'повтори вчера', TODAY).kind, 'answer');
});

// --- 7 ---

const facts = (data, text, today = TODAY) => { const a = parseAsk(data, text, today); return a && [a.title, ...a.facts.map(([k, v]) => clean(`${k}: ${v}`))]; };
test('на что трачу больше всего', () => {
  const data = withOps(op('2026-12-05', 5000), op('2026-12-06', 70000, { categoryId: 'e3' }), op('2026-11-06', 90000, { categoryId: 'e2' }));
  assert.deepEqual(facts(data, 'на что я трачу больше всего'), ['Больше всего: Декабрь', 'Дом: 700 ₴', 'Еда: 50 ₴']);
  assert.deepEqual(facts(data, 'куда ушли деньги в ноябре'), ['Больше всего: Ноябрь', 'Транспорт: 900 ₴']);
  assert.deepEqual(facts(data, 'на что ушло больше всего за год'), ['Больше всего: 2026 год', 'Транспорт: 900 ₴', 'Дом: 700 ₴', 'Еда: 50 ₴']);
  assert.match(parseAsk(base(), 'на что я трачу больше всего', TODAY).note, /нет/i);
});
test('сравни два месяца: идущий — по сегодняшнее число', () => {
  const data = withOps(op('2026-10-02', 10000), op('2026-10-30', 20000), op('2026-11-05', 50000), op('2026-11-25', 40000, { categoryId: 'e2' }), op('2026-12-05', 70000));
  assert.deepEqual(facts(data, 'сравни ноябрь и октябрь'), ['Октябрь и ноябрь', 'Октябрь: 300 ₴', 'Ноябрь: 900 ₴', 'Разница: +600 ₴', 'Транспорт: +400 ₴', 'Еда: +200 ₴']);
  assert.deepEqual(facts(data, 'сравни октябрь с ноябрём'), facts(data, 'сравни ноябрь и октябрь'));
  const now = ['Ноябрь и декабрь', 'Ноябрь: 500 ₴', 'Декабрь: 700 ₴', 'Разница: +200 ₴', 'Еда: +200 ₴'];
  for (const text of ['сравни этот месяц с прошлым', 'сравни декабрь и ноябрь', 'сравни с прошлым месяцем']) assert.deepEqual(facts(data, text), now, text);
  assert.match(parseAsk(data, 'сравни декабрь и ноябрь', TODAY).note, /по 21-е/);
  assert.deepEqual(facts(data, 'сравни еду в ноябре и октябре'), ['Еда: октябрь и ноябрь', 'Октябрь: 300 ₴', 'Ноябрь: 500 ₴', 'Разница: +200 ₴']);
  // Записи начались с середины — сравнение нечестное, говорим об этом
  assert.match(parseAsk(withOps(op('2026-10-20', 100), op('2026-11-05', 500)), 'сравни ноябрь и октябрь', TODAY).note, /20 октября/);
  assert.equal(facts(data, 'сравни цены 500'), null);
  // Январь: прошлый месяц — декабрь прошлого года
  assert.deepEqual(facts(data, 'сравни этот месяц с прошлым', '2027-01-10').slice(1, 3), ['Декабрь 2026: 700 ₴', 'Январь: 0 ₴']);
});

// --- 8 ---

test('отложил 10% от зарплаты', () => {
  const data = { ...withOps(op('2026-11-05', 9000000, { type: 'income', categoryId: 'i1' }), op('2026-12-05', 4200000, { type: 'income', categoryId: 'i1' }), op('2026-12-10', 100000, { type: 'income', categoryId: 'i2', note: 'подарок' })), goals: [goal('Отпуск')] };
  const x = parseOffer(data, 'отложил 10% от зарплаты', TODAY);
  assert.match(clean([x.title, ...x.lines].join(' ')), /4 200 ₴.*10% от 42 000 ₴/);
  assert.equal(build(data, x).goals[0].saved, 520000);
  assert.equal(build(data, parseOffer(data, 'отложил 10% от зарплаты на отпуск', TODAY)).goals[0].saved, 520000);
  assert.equal(build(data, parseOffer(data, 'отложила 20 процентов от 5000 на отпуск', TODAY)).goals[0].saved, 200000);
  assert.equal(build(data, parseOffer(data, 'отложил 10%', TODAY)).goals[0].saved, 110000, 'без слова — от последнего дохода');
  assert.match(parseOffer({ ...base(), goals: [goal('Отпуск')] }, 'отложил 10% от зарплаты', TODAY).note, /Не нашёл/);
});
