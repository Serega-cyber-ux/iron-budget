import test from 'node:test';
import assert from 'node:assert/strict';
import { allowance, averages, limitState, suggestLimit } from '../js/budget.js';
import { FormError, buildLimits, limitsDraft, putLimits } from '../js/edit.js';
import { validateData } from '../js/data.js';
import { sample } from './sample.mjs';

// Лимиты: Еда 1000 ₴, Кино 100 ₴
function budget(...ops) {
  const data = sample();
  data.operations = [data.operations[0]];
  ops.forEach(([date, hryvnias, categoryId = 'food'], i) => data.operations.push({ ...sample().operations[1], id: `n${i}`, date, amount: hryvnias * 100, base: hryvnias * 100, categoryId }));
  return data;
}

test('норма на день: остаток лимитов на оставшиеся дни вместе с сегодняшним', () => {
  const a = allowance(budget(['2026-12-01', 100], ['2026-12-05', 777, 'other']), '2026-12-22');
  assert.deepEqual(a, { days: 10, norm: 10000, spentToday: 0, today: 10000, next: 11100, byMoney: false });
});

test('сегодняшние траты не меняют норму, а вычитаются из неё', () => {
  const a = allowance(budget(['2026-12-01', 100], ['2026-12-22', 30]), '2026-12-22');
  assert.deepEqual([a.norm, a.spentToday, a.today], [10000, 3000, 7000]);
  const over = allowance(budget(['2026-12-01', 100], ['2026-12-22', 280]), '2026-12-22');
  assert.deepEqual([over.norm, over.today, over.next], [10000, -18000, 8000]);
});

test('последний день месяца, исчерпанные лимиты, нет лимитов', () => {
  const last = allowance(budget(['2026-12-01', 1000]), '2026-12-31');
  assert.deepEqual([last.days, last.norm, last.next, last.spare], [1, 3500, null, 10000]); // обычная норма, остальное в запасе
  assert.equal(allowance(budget(['2026-12-01', 2000]), '2026-12-22').norm, 0);
  const none = budget();
  none.categories.forEach((c) => { c.limit = null; });
  assert.equal(allowance(none, '2026-12-22'), null);
});

test('денег меньше, чем лимитов: считаем от остатка', () => {
  const a = allowance(budget(['2026-11-30', 4900, 'other']), '2026-12-22');
  assert.deepEqual([a.byMoney, a.norm], [true, 1000]);
});

test('состояние лимита', () => {
  const at = (spent) => limitState({ category: { limit: 1000 }, spent, left: 1000 - spent });
  assert.deepEqual([799, 800, 1000, 1001].map(at), ['ok', 'near', 'near', 'over']);
});

test('средний расход: три прошлых месяца, пустые не считаются, текущий не входит', () => {
  const a = averages(budget(['2026-12-01', 999], ['2026-11-01', 100], ['2026-09-01', 201], ['2026-08-01', 5000]), '2026-12-22');
  assert.equal(a.months, 2);
  assert.deepEqual([...a.byId], [['food', 15050]]);
  assert.equal(suggestLimit(15050), 20000);
  assert.equal(suggestLimit(15000), 15000);
  assert.equal(averages(budget(), '2026-01-05').months, 0);
});

test('лимиты сохраняются разом, пустое поле снимает лимит', () => {
  const data = sample();
  const draft = limitsDraft(data);
  assert.deepEqual(draft.values, { food: '1000', fun: '100', other: '' });
  Object.assign(draft.values, { food: '1500,50', fun: '' });
  const next = validateData(putLimits(buildLimits(data, draft))(data));
  assert.deepEqual(next.categories.map((c) => c.limit), [150050, null, null, null]);
  assert.equal(next.categories[3], data.categories[3]);
  draft.values.fun = 'сто';
  assert.throws(() => buildLimits(data, draft), (e) => e instanceof FormError && /«Кино»/.test(e.message));
});
