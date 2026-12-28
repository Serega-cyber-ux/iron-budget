import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStart, nextStep, startDraft } from '../js/start-view.js';
import { emptyData, validateData } from '../js/data.js';
import { FormError } from '../js/edit.js';
import { isOn } from '../js/features.js';

const names = (d) => d.accounts.map((a) => [a.name, a.start]);

test('настройка: счета, функции и лимиты записываются вместе', () => {
  const data = emptyData();
  const draft = startDraft(data);
  draft.accounts[0].start = '1 500,50';
  assert.equal(nextStep(data, draft), false); // счета
  assert.equal(nextStep(data, draft), false); // чем платите
  draft.off = ['debts'];
  assert.equal(nextStep(data, draft), false); // функции
  assert.equal(nextStep(data, draft), false); // зарплата
  draft.limits.values.e1 = '6000';
  assert.equal(nextStep(data, draft), true);
  const next = validateData(buildStart(data, draft, '2026-12-21')(data));
  assert.deepEqual(names(next), [['Наличные', 150050], ['Карта monobank', 0]]);
  assert.equal(next.categories[0].limit, 600000);
  assert.ok(!isOn(next, 'debts') && isOn(next, 'budget'));
});

test('без бюджета шаг с лимитами пропускается', () => {
  const data = emptyData();
  const draft = { ...startDraft(data), step: 2, off: ['budget', 'payments'] };
  draft.limits.values.e1 = 'ерунда';
  assert.equal(nextStep(data, draft), true);
  assert.ok(buildStart(data, draft, '2026-12-21')(data).categories.every((c) => c.limit === null));
});

test('ошибки объяснены, шаг не меняется; счёт с записями не удаляется', () => {
  const data = emptyData();
  for (const spoil of [(d) => d.accounts.forEach((a) => { a.on = false; }), (d) => { d.accounts[0].name = ' '; }, (d) => { d.accounts[0].name = 'карта MONOBANK'; }, (d) => { d.accounts[0].start = 'много'; }]) {
    const draft = startDraft(data);
    spoil(draft);
    assert.throws(() => nextStep(data, draft), FormError);
    assert.equal(draft.step, 0);
  }
  const busy = { ...data, operations: [{ id: '1', type: 'expense', date: '2026-12-01', amount: 1, currency: 'UAH', base: 1, accountId: 'a3', toAccountId: null, categoryId: 'e1', note: '' }] };
  validateData(buildStart(data, startDraft(data), '2026-12-21')(busy));
});
