// Главное число не обманывает: про что оно, с чем сравнивать покупку, неполный первый месяц
import test from 'node:test';
import assert from 'node:assert/strict';
import { sample } from './sample.mjs';
import { allowance, partial } from '../js/budget.js';
import { canBuy } from '../js/buy.js';
import { emptyData, fromBackup, toBackup, validateData } from '../js/data.js';
import { put, putLimits } from '../js/edit.js';
import { budgetLimits, buildPlan, limitTotal, periodFor, periodOf, planDraft, withLimits } from '../js/period.js';
import { putSetting, setting } from '../js/settings.js';
import { buildStart, nextStep, startDraft } from '../js/start-view.js';

const TODAY = '2026-12-21';
const op = (id, date, hryvnias, categoryId) => ({ ...sample().operations[1], id, note: '', date, amount: hryvnias * 100, base: hryvnias * 100, categoryId });
const world = (ops = [], { start = 4000000, limits = { food: 600000 }, settings = [] } = {}) => {
  const data = sample();
  data.accounts[0].start = start;
  data.categories.forEach((c) => { c.limit = limits[c.id] ?? null; });
  return validateData({ ...data, operations: ops, payments: [], settings });
};

test('лимит только на еду: сумма на день — про еду, остальное видно отдельно', () => {
  const data = world([op('n1', TODAY, 3000, 'fun'), op('n2', TODAY, 100, 'food')]);
  const p = partial(data, TODAY);
  assert.deepEqual([p.names, p.words, p.outside], [['Еда'], 'Еда', 300000]);
  assert.equal(partial(putSetting('budget', { ...setting(data, 'budget'), total: 2000000 })(data), TODAY), null, 'общий лимит — про всё');
  assert.equal(partial(world([], { limits: {} }), TODAY), null, 'лимитов нет');
  assert.equal(partial(world([], { limits: { food: 1, fun: 1, other: 1 } }), TODAY), null, 'лимит у каждой категории');
});

test('могу купить: с лимитом еды сравниваем только еду', () => {
  const data = world();
  assert.equal(canBuy(data, 1000000, TODAY, 'fun').verdict, 'yes');
  assert.equal(canBuy(data, 1000000, TODAY, 'fun').picked, true);
  assert.equal(canBuy(data, 1000000, TODAY).picked, false, 'категория не выбрана — подскажем выбрать');
  const food = canBuy(data, 1000000, TODAY, 'food');
  assert.deepEqual([food.verdict, food.over, food.name], ['over', 400000, 'Еда']);
  // На остальное хватает, но на еду после этого не останется
  const tight = canBuy(data, 3800000, TODAY, 'fun');
  assert.deepEqual([tight.verdict, tight.forLimits, tight.planned], ['slow', 200000, 600000]);
});

test('могу купить: общий лимит есть, а в категории уже пусто', () => {
  const data = world([op('n1', '2026-12-10', 5900, 'food')], { settings: [{ id: 'budget', value: { total: 3000000, day: 1, carry: null } }] });
  assert.deepEqual([canBuy(data, 50000, TODAY, 'food').verdict, canBuy(data, 50000, TODAY, 'food').over], ['over', 40000]);
  assert.notEqual(canBuy(data, 50000, TODAY, 'fun').verdict, 'over');
});

test('начали посреди месяца: сумма на день сразу обычная и 1-го числа не падает', () => {
  const data = emptyData();
  const draft = { ...startDraft(data), step: 4, total: '18 600' };
  draft.accounts[1].start = '40000';
  assert.equal(nextStep(data, draft), true);
  const next = validateData(buildStart(data, draft, TODAY)(data));
  assert.equal(setting(next, 'budget').start, TODAY);
  assert.deepEqual([limitTotal(next, periodOf(next, TODAY)).limit, allowance(next, TODAY).norm], [660000, 60000]);
  assert.equal(allowance(next, '2027-01-01').norm, 60000);
  assert.equal(limitTotal(next, periodOf(next, '2027-01-01')).limit, 1860000);
  assert.deepEqual(periodFor(next, '2026-12', '2027-01-10'), periodOf(next, TODAY), 'в прошлом месяце лимит остаётся неполным');
  assert.deepEqual(fromBackup(toBackup(next, new Date())).settings, next.settings);
  assert.throws(() => nextStep(data, { ...draft, total: 'много' }), /Всего на месяц/);
});

test('неполный месяц не появляется там, где его нет', () => {
  const edit = putLimits(new Map([['food', 600000]]));
  const start = (data, day = TODAY) => setting(withLimits(edit, day)(data), 'budget').start;
  const none = (ops) => world(ops, { limits: {} });
  assert.equal(start(none([])), TODAY);
  assert.equal(start(none([op('n', TODAY, 5, 'food')])), TODAY, 'записи только сегодня');
  assert.equal(start(none([op('n', '2026-12-03', 5, 'food')])), null, 'в этом месяце уже вели учёт');
  assert.equal(start(none([]), '2026-12-01'), null, 'первое число');
  assert.equal(start(world()), null, 'лимиты уже были');
  assert.equal(setting(withLimits(put('accounts', sample().accounts[0]), TODAY)(none([])), 'budget').start, null, 'лимитов так и нет');
});

test('перенос остатка из неполного месяца — от неполного лимита; старые данные считаются как раньше', () => {
  const plan = { total: null, day: 1, carry: '2026-12', start: TODAY };
  const data = world([op('n', '2026-12-22', 1000, 'food')], { settings: [{ id: 'budget', value: plan }] });
  assert.equal(limitTotal(data, periodOf(data, TODAY)).limit, 212900); // 6000 × 11 / 31
  assert.equal(budgetLimits(data, periodOf(data, '2027-01-02'))[0].carried, 112900);
  const old = world([], { settings: [{ id: 'budget', value: { total: null, day: 1, carry: null } }] });
  assert.equal(limitTotal(old, periodOf(old, TODAY)).limit, 600000);
  // Сменили начало месяца — неполного больше нет
  assert.equal(buildPlan(data, { ...planDraft(data), day: '5' }, '2026-12-22').start, null);
});
