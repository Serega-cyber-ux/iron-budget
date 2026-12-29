// Непонятный вопрос, обычная неделя, курс, движения по счёту, лимит и удаление словами, объединение категорий
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAsk, unclear } from '../js/ask.js';
import { parseOffer } from '../js/offer.js';
import { joinCategory } from '../js/join.js';
import { accountMoves, accountBalances, totals } from '../js/stats.js';
import { emptyData, validateData } from '../js/data.js';
import { putSetting, setting } from '../js/settings.js';

const TODAY = '2026-12-21'; // понедельник
const base = () => putSetting('main', { accountId: 'a2' })(emptyData());
let n = 0;
const id = () => `n${n += 1}`;
const op = (date, amount, more = {}) => ({ id: id(), type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const pay = (date, amount) => op(date, amount, { type: 'income', categoryId: 'i1' });
const withOps = (...operations) => validateData({ ...base(), operations });
const clean = (s) => s.replace(/\s/g, ' ');
const say = (data, line) => parseAsk(data, line, TODAY) ?? parseOffer(data, line, TODAY);
const facts = (data, line) => say(data, line)?.facts.map((f) => clean(f.join(': ')));
const done = (data, line) => { const x = say(data, line); return validateData(x.build(data, x, id).edit(data)); };
const cat = (data, key) => data.categories.find((c) => c.id === key);

test('непонятный вопрос — ответ, а не пустая форма', () => {
  const data = withOps(op('2026-12-20', 30000));
  for (const line of ['какой курс биткоина', 'почему так мало денег', 'как добавить счёт', 'где мои деньги?', 'что делать', 'який сьогодні день']) assert.equal(unclear(data, line, TODAY)?.kind, 'answer', line);
  for (const line of ['кофе 85', 'кофе', 'как обычно обед 200', 'где-то на еду 300', 'корм коту', 'такси 200?']) assert.equal(unclear(data, line, TODAY), null, line);
  assert.ok(unclear(data, 'почему так мало денег', TODAY).help);
  assert.equal(say(data, 'какой остаток').title, 'Остаток');
  assert.equal(say(data, 'кто мне должен').title, 'Долги');
});

test('курс и пересчёт', () => {
  const data = putSetting('rates', { USD: 415000, EUR: 480000, at: '2026-12-20T10:00:00.000Z' })(base());
  for (const line of ['какой курс доллара', 'курс доллара', 'сколько стоит доллар', 'який курс долара']) assert.deepEqual(facts(data, line), ['1 $: 41,50 ₴'], line);
  assert.deepEqual(facts(data, 'курс валют'), ['1 $: 41,50 ₴', '1 €: 48 ₴']);
  for (const line of ['100 долларов в гривнах', 'сколько будет 100 долларов в гривнах', '100 долларов сколько гривен', '100$ в грн']) assert.deepEqual(facts(data, line), ['100 $: 4 150 ₴'], line);
  assert.deepEqual(facts(data, '4150 гривен в долларах'), ['4 150 ₴: 100 $']);
  assert.match(say(base(), 'какой курс доллара').note, /не задан/);
  assert.equal(say(data, 'курс английского 3000'), null, 'это трата');
  assert.equal(say(data, 'книга 25 долларов'), null);
});

test('хватит ли денег до конца месяца', () => {
  const ops = Array.from({ length: 21 }, (_, i) => op(`2026-12-${String(i + 1).padStart(2, '0')}`, 10000));
  const data = withOps(pay('2026-12-01', 1000000), ...ops);
  for (const line of ['хватит ли денег до конца месяца', 'сколько останется к концу месяца', 'сколько денег останется', 'чи вистачить грошей до кінця місяця']) assert.deepEqual(facts(data, line), ['Сейчас: 7 900 ₴', 'Обычные траты, дней: 10: −1 000 ₴', 'Останется к 31 декабря: 6 900 ₴'], line);
  assert.match(say(data, 'хватит ли денег до конца месяца').note, /хватит/i);
  const poor = withOps(pay('2026-12-01', 250000), ...ops);
  assert.match(say(poor, 'хватит ли денег до конца месяца').note, /не хват/i);
  assert.match(say(base(), 'хватит ли денег до конца месяца').note, /записями/);
  assert.match(say(withOps(pay('2026-11-05', 4200000), pay('2026-12-05', 4200000)), 'хватит ли денег до зарплаты').title, /До зарплаты/);
});

test('сколько трачу в неделю и в день — обычная сумма, а не нынешняя', () => {
  const ops = Array.from({ length: 28 }, (_, i) => op(new Date(Date.UTC(2026, 10, 23 + i)).toISOString().slice(0, 10), 10000, { categoryId: i % 7 ? 'e1' : 'e2' })); // 4 целых недели
  const data = withOps(...ops);
  for (const line of ['сколько трачу в неделю', 'сколько я трачу за неделю', 'сколько в среднем трачу в неделю', 'сколько уходит в неделю', 'скільки витрачаю на тиждень']) assert.deepEqual(facts(data, line), ['В среднем за неделю: 700 ₴', 'Прошлая неделя: 700 ₴', 'Эта неделя: 0 ₴'], line);
  assert.equal(facts(data, 'сколько трачу в неделю на еду')[0], 'В среднем за неделю: 600 ₴');
  assert.equal(facts(data, 'сколько трачу в день')[0], 'В среднем за день: 100 ₴');
  assert.match(say(withOps(op('2026-12-20', 100)), 'сколько трачу в неделю').note, /недел/);
  assert.equal(facts(data, 'сколько потратил за неделю')[0], '21 декабря – 27 декабря: 0 ₴', 'прошедшее время — как раньше');
});

test('движения по счёту сходятся с остатком', () => {
  const data = withOps(op('2026-11-30', 5000), pay('2026-12-01', 100000), op('2026-12-02', 20000), op('2026-12-03', 30000, { type: 'transfer', categoryId: null, toAccountId: 'a1' }), op('2026-12-30', 700));
  const card = accountMoves(data, 'a2', '2026-12', TODAY);
  assert.deepEqual([card.start, card.came, card.gone, card.end], [-5000, 100000, 50000, 45000]);
  assert.deepEqual(card.last.map((o) => o.date), ['2026-12-03', '2026-12-02', '2026-12-01', '2026-11-30'], 'новые сверху, будущего нет');
  const cash = accountMoves(data, 'a1', '2026-12', TODAY);
  assert.deepEqual([cash.came, cash.gone, cash.end], [30000, 0, 30000]);
  // Счёт в валюте: считаем в его валюте
  const usd = validateData({ ...putSetting('rates', { USD: 400000, EUR: null, at: null })(data), accounts: [...data.accounts, { id: 'u', name: 'Доллары', currency: 'USD', start: 1000, archived: false }],
    operations: [...data.operations, op('2026-12-04', 40000, { type: 'transfer', categoryId: null, toAccountId: 'u', toAmount: 1000 })] });
  assert.deepEqual([accountMoves(usd, 'u', '2026-12', TODAY).came, accountMoves(usd, 'u', '2026-12', TODAY).end], [1000, 2000]);
});

test('лимит одной строкой', () => {
  const data = withOps(op('2026-12-02', 120000));
  for (const line of ['лимит на еду 5000', 'лимит еда 5000', 'поставь лимит на еду 5000', 'ліміт на їжу 5000'.replace('їжу', 'еду')]) {
    const next = done(data, line);
    assert.equal(cat(next, 'e1').limit, 500000, line);
    assert.equal(next.operations.length, 1);
  }
  assert.match(clean(say(data, 'лимит на еду 5000').lines.join(' ')), /потрачено 1 200 ₴/);
  assert.equal(setting(done(data, 'лимит 20000'), 'budget').total, 2000000);
  assert.equal(setting(done(data, 'лимит на месяц 20000'), 'budget').total, 2000000);
  const has = done(data, 'лимит на еду 5000');
  assert.match(clean(say(has, 'лимит на еду 6000').lines.join(' ')), /5 000 ₴ → 6 000 ₴/);
  assert.equal(cat(done(has, 'убери лимит на еду'), 'e1').limit, null);
  assert.match(say(data, 'лимит на кота 500').note, /нет/);
  assert.match(say(data, 'лимит на еду').note, /сумм/i);
  assert.equal(say(data, 'лимит на зарплату 500').kind, 'answer', 'у дохода лимита нет');
  assert.equal(say(putSetting('features', { off: ['budget'] })(data), 'лимит на еду 5000').kind, 'answer');
});

test('удалить нужную запись словами', () => {
  const data = withOps(op('2026-12-18', 30000, { note: 'атб' }), op('2026-12-19', 25000, { note: 'атб' }), op('2026-12-20', 8500, { note: 'кофе' }), op('2026-12-21', 9900, { note: 'такси', categoryId: 'e2' }));
  const gone = (line) => { const left = done(data, line).operations.map((o) => o.id); return data.operations.filter((o) => !left.includes(o.id)).map((o) => [o.note, o.amount]); };
  assert.deepEqual(gone('удали атб'), [['атб', 25000]]);
  assert.match(say(data, 'удали атб').lines.join(' '), /ещё 1/);
  assert.deepEqual(gone('удали атб 300'), [['атб', 30000]]);
  assert.deepEqual(gone('удали атб за 18 декабря'), [['атб', 30000]]);
  assert.deepEqual(gone('видали кофе вчера'), [['кофе', 8500]]);
  assert.deepEqual(gone('удали 85'), [['кофе', 8500]]);
  assert.deepEqual(gone('удали последнюю'), [['такси', 9900]]);
  assert.match(say(data, 'удали кота').note, /Не нашёл/);
  const debt = withOps(op('2026-12-21', 20000, { note: 'Олег', debt: 'd' }));
  assert.equal(say(debt, 'удали олег').kind, 'answer');
  for (const line of ['удалить зуб 1500', 'видалити зуб 1500']) assert.equal(say(data, line), null, `${line} — это трата`);
  // Правка тоже понимает день
  assert.equal(done(data, 'исправь атб 18 декабря на 350').operations[0].amount, 35000);
});

test('объединить категории: всё переезжает, суммы те же', () => {
  let data = { ...base(), operations: [op('2026-12-01', 100, { categoryId: 'e12' }), op('2026-12-02', 200), op('2026-12-03', 50, { type: 'income', categoryId: 'i1', refund: 'e12' })],
    payments: [{ id: 'p', type: 'expense', name: 'Корм', amount: 100, accountId: 'a2', categoryId: 'e12', every: 'month', next: '2027-01-08', day: 8, archived: false }] };
  data = putSetting('tpl:1', { name: 'Корм', type: 'expense', amount: 100, currency: 'UAH', accountId: 'a2', toAccountId: null, categoryId: 'e12', note: '', used: 0 })(data);
  data = putSetting('small', { no: ['e12|UAH|корм', 'e1|UAH|x'] })(putSetting('regular', { no: ['e12|UAH|корм'] })(data));
  data = validateData(data);
  const next = validateData(joinCategory(data, 'e12', 'e1'));
  assert.equal(cat(next, 'e12'), undefined);
  assert.equal(next.categories.length, data.categories.length - 1);
  assert.ok(!JSON.stringify({ ...next, categories: [] }).includes('e12'), 'ссылок не осталось');
  assert.deepEqual(totals(next.operations), totals(data.operations));
  assert.deepEqual([...accountBalances(next)], [...accountBalances(data)]);
  assert.equal(next.operations[2].refund, 'e1');
  assert.deepEqual(setting(next, 'regular').no, ['e1|UAH|корм']);
  assert.equal(cat(next, 'e1').limit, cat(data, 'e1').limit);
  for (const [a, b] of [['e1', 'e1'], ['e1', 'i1'], ['e1', 'нет']]) assert.throws(() => joinCategory(data, a, b));
});
