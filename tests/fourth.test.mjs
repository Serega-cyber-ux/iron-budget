// Четвёртый месяц: вопросы о цели и зарплате, похожая запись, почему вырос расход, когда накоплю, обычный день
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAsk } from '../js/ask.js';
import { parseOffer } from '../js/offer.js';
import { doubts } from '../js/doubt.js';
import { goalPace } from '../js/pace.js';
import { addToGoal, buildGoal, goalDraft } from '../js/plans.js';
import { biggestChange, comparison } from '../js/stats.js';
import { ordinaryDay } from '../js/forecast.js';
import { emptyData, validateData } from '../js/data.js';
import { putSetting } from '../js/settings.js';

const TODAY = '2026-12-21';
const base = () => putSetting('main', { accountId: 'a2' })(emptyData());
let n = 0;
const id = () => `n${n += 1}`;
const op = (date, amount, more = {}) => ({ id: id(), type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const pay = (date, amount = 4200000) => op(date, amount, { type: 'income', categoryId: 'i1' });
const goal = (more = {}) => ({ id: 'g', name: 'Отпуск', target: 1000000, saved: 400000, accountId: null, date: null, ...more });
const clean = (s) => s.replace(/\s/g, ' ');
const ask = (data, text, today = TODAY) => { const a = parseAsk(data, text, today); return a && [a.title, ...a.facts.map(([k, v]) => clean(`${k}: ${v}`))]; };

test('сколько осталось до отпуска — это про цель', () => {
  const data = validateData({ ...base(), goals: [goal()], operations: [pay('2026-12-05')] });
  for (const text of ['сколько осталось до отпуска', 'сколько осталось накопить на отпуск', 'сколько осталось на отпуск', 'скільки залишилось до отпуска']) {
    assert.deepEqual(ask(data, text)?.slice(0, 3), ['Цель «Отпуск»', 'Осталось накопить: 6 000 ₴', 'Уже есть: 4 000 ₴ из 10 000 ₴'], text);
  }
  assert.equal(ask(data, 'когда накоплю на отпуск')[0], 'Цель «Отпуск»');
  assert.deepEqual(ask(data, 'сколько осталось денег'), ['Остаток', 'Сейчас: 42 000 ₴']);
  assert.deepEqual(ask(data, 'сколько осталось'), ['Остаток', 'Сейчас: 42 000 ₴']);
  assert.deepEqual(ask(data, 'сколько осталось на карте'), ['Карта', 'Сейчас: 42 000 ₴']);
  assert.match(parseAsk(data, 'сколько осталось до лета', TODAY).note, /«лета»/, 'не поняли — говорим');
  assert.equal(parseAsk(data, 'когда накоплю', TODAY).title, 'Цель «Отпуск»', 'цель одна — её и имеют в виду');
  assert.equal(parseAsk(data, 'когда накоплю на яхту', TODAY).facts.length, 0);
  // Лимит категории
  const limited = { ...data, categories: data.categories.map((c) => (c.id === 'e1' ? { ...c, limit: 300000 } : c)), operations: [...data.operations, op('2026-12-06', 100000)] };
  assert.deepEqual(ask(limited, 'сколько осталось на еду'), ['Лимит «Еда»', 'Осталось: 2 000 ₴', 'Потрачено: 1 000 ₴ из 3 000 ₴']);
});

test('сколько могу потратить до зарплаты', () => {
  const data = validateData({ ...base(), operations: [pay('2026-11-05'), pay('2026-12-05'), op('2026-12-06', 1200000)] });
  const all = ['До зарплаты 15 дней', 'Можно потратить: 72 000 ₴', 'Это в день: 4 800 ₴'];
  for (const text of ['сколько могу потратить до зарплаты', 'сколько можно тратить до зарплаты', 'сколько осталось до зарплаты', 'скільки можу витратити до зарплати', 'сколько дней до зарплаты']) assert.deepEqual(ask(data, text), all, text);
  assert.match(parseAsk(data, 'сколько могу потратить до зарплаты', TODAY).note, /5 января/);
  // Платежи до зарплаты и отложенное на цели уже заняты
  const payment = { type: 'expense', accountId: 'a2', categoryId: 'e3', every: 'month', archived: false };
  const busy = validateData({ ...data, goals: [goal()], payments: [{ id: 'p', name: 'Аренда', amount: 1000000, next: '2027-01-01', day: 1, ...payment }, { id: 'q', name: 'Зал', amount: 500000, next: '2027-01-05', day: 5, ...payment }] });
  assert.deepEqual(ask(busy, 'сколько могу потратить до зарплаты').slice(1), ['Можно потратить: 58 000 ₴', 'Это в день: 3 866 ₴', 'Платежи до зарплаты: −10 000 ₴', 'Отложено на цели: −4 000 ₴']);
  // Дата из регулярного платежа важнее догадки
  const known = validateData({ ...data, payments: [{ id: 's', type: 'income', name: 'Зарплата', amount: 4200000, accountId: 'a2', categoryId: 'i1', every: 'month', next: '2026-12-28', day: 28, archived: false }] });
  assert.equal(ask(known, 'сколько могу потратить до зарплаты')[0], 'До зарплаты 7 дней');
  // Не знаем, когда зарплата
  const none = parseAsk(base(), 'сколько могу потратить до зарплаты', TODAY);
  assert.deepEqual([none.facts.length, /когда/.test(none.note)], [0, true]);
  // Денег не хватает на платежи — ноль, а не минус в день
  const poor = validateData({ ...busy, operations: [pay('2026-11-05', 100000), pay('2026-12-05', 100000)] });
  assert.match(parseAsk(poor, 'сколько могу потратить до зарплаты', TODAY).note, /Не хватает/);
});

test('похожая запись: переспрашиваем один раз', () => {
  const data = validateData({ ...base(), operations: [pay('2026-12-05'), op('2026-12-20', 30000, { note: 'АТБ' })] });
  const next = (more) => doubts(data, op('2026-12-20', 30000, { note: 'атб', ...more }), null, TODAY);
  assert.match(clean(next().join()), /уже есть.*300 ₴/);
  for (const more of [{ date: TODAY }, { amount: 30100, base: 30100 }, { note: 'сильпо' }, { categoryId: 'e2' }, { accountId: 'a1' }]) assert.ok(!next(more).some((x) => /уже есть/.test(x)), JSON.stringify(more));
  const same = op('2026-12-20', 30000, { note: 'атб' });
  assert.deepEqual(doubts(data, same, same, TODAY), [], 'правка старой записи — не повтор');
  assert.deepEqual(doubts(data, same, null, TODAY, true), [], 'повторили нарочно');
});

test('почему вырос расход', () => {
  const data = validateData({ ...base(), operations: [op('2026-11-01', 100000), op('2026-11-02', 50000, { categoryId: 'e2' }), op('2026-12-01', 550000), op('2026-12-02', 30000, { categoryId: 'e2' })] });
  const why = (d) => { const x = biggestChange(d, comparison(d, '2026-12', TODAY)); return x && [x.category.name, x.by]; };
  assert.deepEqual(why(data), ['Еда', 450000]);
  const less = validateData({ ...base(), operations: [op('2026-11-01', 100000), op('2026-11-02', 500000, { categoryId: 'e2' }), op('2026-12-01', 120000)] });
  assert.deepEqual(why(less), ['Транспорт', -500000], 'расход упал — называем, что сократилось');
  assert.equal(why(validateData({ ...base(), operations: [op('2026-11-01', 100000), op('2026-12-01', 105000)] })), null, 'мелкая разница не новость');
  assert.equal(why(validateData({ ...base(), operations: [op('2026-11-18', 100000), op('2026-12-01', 905000)] })), null, 'сравнивать не с чем');
});

test('когда накоплю: по настоящим взносам', () => {
  const start = goal({ saved: 0, target: 1200000 });
  let g = start;
  for (const date of ['2026-10-05', '2026-11-05', '2026-12-05']) g = addToGoal(g, 200000, date);
  const data = validateData({ ...base(), goals: [g] });
  const p = goalPace(data, g, TODAY);
  assert.deepEqual([p.perMonth, p.month], [200000, '2027-03']);
  // В начале месяца взноса ещё не было: темп от этого не падает
  assert.deepEqual([goalPace(data, g, '2027-01-02').perMonth, goalPace(data, g, '2027-01-02').month], [200000, '2027-04']);
  // Взял обратно — темп ниже
  assert.equal(goalPace(data, addToGoal(g, -300000, '2026-12-10'), TODAY).perMonth, 100000);
  assert.equal(goalPace({ ...data, goals: [goal()] }, goal(), TODAY), null, 'взносов не видели — не гадаем');
  assert.equal(goalPace(data, { ...g, saved: 1200000 }, TODAY), null, 'уже накоплено');
  // Успеваем ли к сроку
  assert.deepEqual([goalPace(data, { ...g, date: '2027-06-01' }, TODAY).late, goalPace(data, { ...g, date: '2027-01-15' }, TODAY).late], [false, true]);
  // Правка цели историю не теряет, сама историей не считается
  const edited = buildGoal(data, { ...goalDraft(g), saved: '7000' }, g, 'g');
  assert.deepEqual([edited.saved, edited.log.length], [700000, 3]);
  assert.throws(() => validateData({ ...data, goals: [{ ...g, log: [{ date: 'вчера', amount: 1 }] }] }));
  assert.match(clean(parseAsk(data, 'когда накоплю на отпуск', TODAY).facts.map((f) => f.join(': ')).join('; ')), /март 2027/i);
});
test('когда накоплю: цель на счёте и план «Откладывать каждый месяц»', () => {
  const boxed = goal({ accountId: 'a3', saved: 0, target: 1200000 });
  const move = (date) => op(date, 300000, { type: 'transfer', categoryId: null, toAccountId: 'a3' });
  const data = validateData({ ...base(), goals: [boxed], operations: [pay('2026-10-01'), move('2026-11-10'), move('2026-12-10')] });
  assert.deepEqual([goalPace(data, boxed, TODAY).perMonth, goalPace(data, boxed, TODAY).month], [300000, '2027-02']);
  const plan = { amount: 500000, day: 1, accountId: null, toAccountId: null, goalId: 'g', since: '2026-12' };
  const planned = putSetting('save', plan)({ ...base(), goals: [goal()] });
  const after = validateData(parseOffer(planned, 'отложил на отпуск 3000', TODAY).build(planned, {}, id).edit(planned));
  assert.equal(goalPace(after, after.goals[0], TODAY).perMonth, 300000, 'взнос по плану тоже виден');
  // Взнос из строки запоминается с датой
  const free = { ...base(), goals: [goal()] };
  const put = validateData(parseOffer(free, 'отложил на отпуск 3000 вчера', TODAY).build(free, {}, id).edit(free));
  assert.deepEqual(put.goals[0].log, [{ date: '2026-12-20', amount: 300000 }]);
});

test('обычный день: без аренды, платежей и крупных покупок', () => {
  const ops = Array.from({ length: 21 }, (_, i) => op(`2026-12-${String(i + 1).padStart(2, '0')}`, 50000));
  const data = validateData({ ...base(), operations: [...ops, op('2026-12-06', 1200000, { categoryId: 'e3', note: 'аренда' })] });
  assert.equal(ordinaryDay(data, '2026-12', TODAY), 50000);
  assert.equal(ordinaryDay(validateData({ ...base(), operations: ops }), '2026-12', TODAY), null, 'то же число второй раз не нужно');
  assert.equal(ordinaryDay(emptyData(), '2026-12', TODAY), null);
});
