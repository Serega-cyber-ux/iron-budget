// Бюджет: общий лимит, месяц от зарплаты до зарплаты, перенос остатка, подсказка от дохода.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sample } from './sample.mjs';
import { allowance, limitState } from '../js/budget.js';
import { budgetLimits, buildPlan, incomeOf, limitTotal, lost, periodFor, periodOf, periodWords, planDraft, suggestFromIncome } from '../js/period.js';
import { fromBackup, toBackup, validateData } from '../js/data.js';
import { putSetting } from '../js/settings.js';
import { REMIND, reminders } from '../js/remind.js';
import { active } from '../js/features.js';

const op = (id, date, hryvnias, categoryId = 'food', rest = {}) => ({ ...sample().operations[1], id, note: '', date, amount: hryvnias * 100, base: hryvnias * 100, categoryId, ...rest });
const make = (plan, ...ops) => {
  const data = { ...sample(), operations: [op('in', '2026-06-01', 100000, 'pay', { type: 'income' }), ...ops.map((o, i) => op(`n${i}`, ...o))] };
  return plan ? putSetting('budget', plan)(data) : data;
};

test('период: обычный месяц, от зарплаты до зарплаты, 31-е в коротком месяце', () => {
  assert.deepEqual(periodOf(make(), '2026-12-21'), { key: '2026-12', from: '2026-12-01', to: '2026-12-31' });
  const five = make({ day: 5 });
  assert.deepEqual(periodOf(five, '2026-12-21'), { key: '2026-12', from: '2026-12-05', to: '2027-01-04' });
  assert.deepEqual(periodOf(five, '2027-01-04'), { key: '2026-12', from: '2026-12-05', to: '2027-01-04' });
  assert.equal(periodOf(five, '2027-01-05').key, '2027-01');
  const last = make({ day: 31 });
  assert.deepEqual(periodOf(last, '2027-02-28'), { key: '2027-02', from: '2027-02-28', to: '2027-03-30' });
  assert.deepEqual(periodOf(last, '2027-02-27'), { key: '2027-01', from: '2027-01-31', to: '2027-02-27' });
  // Каждый день попадает ровно в один период
  for (const day of [1, 5, 29, 30, 31]) {
    const data = make({ day });
    for (let i = 0; i < 430; i += 1) {
      const date = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      const p = periodOf(data, date);
      assert.ok(p.from <= date && date <= p.to, `${day} ${date}`);
      assert.deepEqual(periodOf(data, p.to), p);
    }
  }
  assert.equal(periodWords(periodOf(five, '2026-12-21')), '5 декабря – 4 января');
});

test('листаем месяцы: идущий период — тот, где сегодня', () => {
  const data = make({ day: 10 });
  assert.equal(periodFor(data, '2027-01', '2027-01-05').key, '2026-12');
  assert.equal(periodFor(data, '2026-12', '2027-01-05').key, '2026-11');
  assert.equal(periodFor(data, '2027-01', '2027-01-15').key, '2027-01');
});

test('общий лимит считает все траты, в том числе без своего лимита', () => {
  const data = make({ total: 310000 }, ['2026-12-01', 100], ['2026-12-05', 777, 'other']);
  const t = limitTotal(data, periodOf(data, '2026-12-22'));
  assert.deepEqual([t.limit, t.spent, t.left], [310000, 87700, 222300]);
  const a = allowance(data, '2026-12-22');
  assert.deepEqual([a.days, a.norm], [10, 22200]);
  assert.equal(allowance(make({ total: 310000 }, ['2026-12-22', 50, 'other']), '2026-12-22').spentToday, 5000);
  const none = make({ total: 310000 });
  none.categories.forEach((c) => { c.limit = null; });
  assert.ok(allowance(none, '2026-12-22'), 'хватит и одного общего лимита');
  const out = allowance(make({ total: 10000 }, ['2026-12-02', 200]), '2026-12-22');
  assert.deepEqual([out.norm, out.why], [0, { id: 'limits', spent: 20000, limit: 10000, worst: null, whole: true }]);
});

test('без настройки всё как раньше: сумма лимитов категорий', () => {
  const data = make(null, ['2026-12-01', 100], ['2026-12-05', 777, 'other']);
  assert.equal(limitTotal(data, periodOf(data, '2026-12-22')).limit, 110000);
  assert.deepEqual(allowance(data, '2026-12-22'), { days: 10, norm: 10000, spentToday: 0, today: 10000, next: 11100, byMoney: false });
});

test('от зарплаты до зарплаты: дни, траты и платежи берутся за период', () => {
  const data = make({ day: 5, total: 310000 }, ['2026-12-04', 3000], ['2026-12-05', 100], ['2027-01-02', 100]);
  data.payments = [{ id: 'p', type: 'expense', name: 'Свет', amount: 30000, accountId: 'a1', categoryId: 'other', every: 'once', next: '2027-01-04', day: 4, archived: false }];
  const a = allowance(data, '2027-01-03');
  assert.deepEqual([a.days, a.planned, a.until], [2, 30000, '2027-01-04']);
  assert.equal(limitTotal(data, periodOf(data, '2027-01-03')).spent, 20000);
});

test('отложенное в прошлом календарном месяце, но в этом периоде, тратить не предлагаем', () => {
  let data = make({ day: 5, total: 100000000 });
  data = putSetting('save', { amount: 100000, day: 1, accountId: null, toAccountId: null, goalId: null })(data);
  data = putSetting('put:1', { date: '2026-12-20', amount: 100000, currency: 'UAH', goalId: null })(data);
  assert.equal(allowance(data, '2027-01-03').saved, 100000);
});

test('перенос: остаток прошлого месяца прибавляется, перерасход — нет, до включения — тоже нет', () => {
  const ops = [['2026-12-03', 400], ['2026-12-04', 150, 'fun'], ['2027-01-02', 100]];
  const data = make({ carry: '2026-12' }, ...ops);
  const [food, fun] = budgetLimits(data, periodOf(data, '2027-01-10'));
  assert.deepEqual([food.limit, food.carried, food.left], [160000, 60000, 150000]);
  assert.deepEqual([fun.limit, fun.carried], [10000, 0]);
  assert.equal(limitState({ ...food, spent: 100000, left: 60000 }), 'ok', 'доля — от лимита вместе с перенесённым');
  const now = budgetLimits(data, periodOf(data, '2026-12-20'));
  assert.deepEqual(now.map((x) => x.carried), [0, 0]);
  const all = make({ carry: '2026-12', total: 200000 }, ...ops);
  assert.deepEqual([limitTotal(all, periodOf(all, '2027-01-10')).limit, limitTotal(all, periodOf(all, '2027-01-10')).carried], [345000, 145000]);
});

test('форма: пусто — ничего не записываем; проверка суммы; копия открывается', () => {
  const data = make();
  assert.equal(buildPlan(data, planDraft(data), '2026-12-21'), null);
  assert.throws(() => buildPlan(data, { ...planDraft(data), total: 'сто' }, '2026-12-21'), /Всего на месяц/);
  const plan = buildPlan(data, { ...planDraft(data), total: '20 000', day: '5', carry: 'on' }, '2027-01-02');
  assert.deepEqual(plan, { total: 2000000, day: 5, carry: '2026-12', start: null });
  const next = validateData(putSetting('budget', plan)(data));
  assert.deepEqual(fromBackup(toBackup(next, new Date())).settings, next.settings);
  assert.equal(buildPlan(next, { ...planDraft(next) }, '2027-03-10'), null, 'не меняли — не записываем');
  for (const bad of [{ day: 0 }, { day: 32 }, { total: 1.5 }, { total: -1 }, { carry: '2026-13' }, { start: '2026-13-01' }]) assert.throws(() => validateData(putSetting('budget', bad)(data)), undefined, JSON.stringify(bad));
});

test('подсказка от дохода: минус то, что откладываем; категории — по обычным тратам, но не больше общего', () => {
  const plain = make();
  assert.deepEqual([suggestFromIncome(plain, 4000000, '2026-12-21').total, suggestFromIncome(plain, 4000000, '2026-12-21').aside], [3600000, 400000]);
  const save = putSetting('save', { amount: 1000000, day: 1, accountId: null, toAccountId: null, goalId: null })(plain);
  const s = suggestFromIncome(save, 4000000, '2026-12-21');
  assert.deepEqual([s.total, s.aside, s.byPlan], [3000000, 1000000, true]);
  const spent = make(null, ['2026-11-01', 6000], ['2026-11-02', 2000, 'other']);
  const cut = suggestFromIncome(spent, 500000, '2026-12-21');
  assert.deepEqual([cut.total, [...cut.byId]], [450000, [['food', 335000], ['other', 110000]]]);
  assert.ok([...cut.byId.values()].reduce((a, b) => a + b) <= cut.total);
  assert.equal(suggestFromIncome(save, 900000, '2026-12-21'), null, 'откладываем больше, чем получаем');
});

test('доход берём из регулярных поступлений, иначе — из прошлых месяцев', () => {
  const data = make();
  assert.equal(incomeOf(data, '2026-12-21'), null);
  data.operations.push(op('i', '2026-11-05', 30000, 'pay', { type: 'income' }), op('j', '2026-10-05', 20000, 'pay', { type: 'income' }));
  assert.equal(incomeOf(data, '2026-12-21'), 2500000);
  data.payments = [{ id: 's', type: 'income', name: 'Зарплата', amount: 4000000, accountId: 'a1', categoryId: 'pay', every: 'month', next: '2027-01-05', day: 5, archived: false }];
  assert.equal(incomeOf(data, '2026-12-21'), 4000000);
});

test('дни без записей считаются только внутри периода', () => {
  const data = make(null, ['2026-11-20', 10], ['2026-12-10', 10]);
  assert.equal(lost(data, '2026-12-10'), 9);
  assert.equal(lost(data, '2026-12-21'), 9 + 11);
  assert.equal(lost(make(null, ['2026-12-20', 10]), '2026-12-21') > 0, true);
  assert.equal(lost(make(null, ...Array.from({ length: 21 }, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, 1])), '2026-12-21'), 0);
});

test('напоминание о лимите: общий лимит и период от зарплаты; выключенный бюджет молчит', () => {
  const data = make({ total: 100000, day: 5 }, ['2026-12-21', 900, 'other'], ['2026-12-03', 5000]);
  const names = (d) => reminders(active(d), { ...REMIND, limits: 'full' }, new Date(2026, 11, 21, 12)).filter((r) => r.id.startsWith('limit@')).map((r) => r.title);
  assert.deepEqual(names(data), ['Лимит почти исчерпан: Всего на месяц']);
  assert.deepEqual(names(putSetting('features', { off: ['budget'] })(data)), []);
});
