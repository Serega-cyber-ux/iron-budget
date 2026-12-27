import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplate, draftLike, templateDraft, templatesOf, useTemplate } from '../js/templates.js';
import { FormError, buildOperation, plansWith, put } from '../js/edit.js';
import { TEMPLATE, arrange, isSetting, putSetting } from '../js/settings.js';
import { readBackup, toBackup, validateData } from '../js/data.js';
import { merge } from '../js/merge.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-21';
const coffee = (rest) => ({ name: 'Кофе', type: 'expense', amount: 8500, currency: 'UAH', accountId: 'a1', toAccountId: null, categoryId: 'food', note: 'кофе', at: 1, ...rest });
const withOne = (rest, data = sample()) => putSetting(`${TEMPLATE}k`, coffee(rest))(data);
const use = (data) => useTemplate(data, templatesOf(data)[0], TODAY, 'n');

test('шаблон записывает операцию за сегодня, данные остаются верными', () => {
  const data = withOne();
  const { operation } = use(data);
  assert.deepEqual(operation, { id: 'n', type: 'expense', date: TODAY, amount: 8500, currency: 'UAH', base: 8500, accountId: 'a1', toAccountId: null, categoryId: 'food', note: 'кофе' });
  validateData(put('operations', operation)(data));
});

test('чего не хватает — открывается форма с тем, что есть', () => {
  const ask = use(withOne({ amount: 0 })).draft;
  assert.match(ask.hint, /Шаблон «Кофе»\. Укажите сумму/);
  assert.equal(ask.categoryId, 'food');
  assert.match(use(withOne({ categoryId: 'нет' })).draft.hint, /Выберите категорию/);
  assert.equal(use(withOne({ accountId: 'нет' })).operation.accountId, 'a1', 'счёт удалён — берётся обычный');
  assert.match(use(withOne({ currency: 'USD' })).draft.hint, /сумму в гривне/, 'нет курса');
  const rated = putSetting('rates', { USD: 400000, EUR: null, at: null })(withOne({ currency: 'USD', amount: 2000 }));
  assert.equal(use(rated).operation.base, 80000);
});

test('повтор: сегодняшняя дата, без номера; старый курс — только если нового нет', () => {
  const data = sample();
  const copy = draftLike(data, data.operations[1], TODAY);
  assert.deepEqual([copy.date, copy.amount, copy.categoryId, copy.note, copy.id], [TODAY, '123,45', 'food', 'обед <b>дома</b>', undefined]);
  const euro = data.operations[3];
  assert.equal(buildOperation(data, draftLike(data, euro, TODAY), null, 'n').base, 50000);
  const rated = putSetting('rates', { USD: null, EUR: 450000, at: null })(data);
  assert.equal(buildOperation(rated, draftLike(rated, euro, TODAY), null, 'n').base, 45000);
  assert.equal(draftLike(data, data.operations[4], TODAY).amount, '', 'запись без суммы');
});

test('форма шаблона: из записи, из частых, проверки', () => {
  const data = withOne();
  assert.equal(templateDraft(data, 'from-2', TODAY).name, 'обед <b>дома</b>');
  assert.equal(templateDraft(data, 'from-1', TODAY).name, 'Зарплата');
  const like = templateDraft(data, 'like-Обед', TODAY);
  assert.deepEqual([like.name, like.categoryId, like.amount], ['Обед', 'food', '']);
  assert.equal(templateDraft(data, 'нет', TODAY), undefined);
  const saved = templateDraft(data, `${TEMPLATE}k`, TODAY);
  assert.deepEqual(buildTemplate(data, saved, templatesOf(data)[0], 5), coffee());
  assert.throws(() => buildTemplate(data, saved, undefined, 5), FormError, 'название занято');
  for (const bad of [{ name: ' ' }, { categoryId: '' }, { amount: '-1' }, { type: 'transfer' }]) {
    assert.throws(() => buildTemplate(data, { ...saved, ...bad }, templatesOf(data)[0], 5), FormError, JSON.stringify(bad));
  }
});

test('копия, порядок и объединение устройств сохраняют шаблоны', () => {
  const data = putSetting(`${TEMPLATE}m`, coffee({ name: 'Метро', at: 2 }))(withOne());
  const names = (d) => templatesOf(d).map((t) => t.name);
  assert.deepEqual(names(readBackup(toBackup(data, new Date())).data), ['Кофе', 'Метро']);
  assert.deepEqual(names(putSetting(`${TEMPLATE}k`, coffee({ amount: 1 }))(data)), ['Кофе', 'Метро'], 'правка не меняет место');
  assert.deepEqual(names(putSetting('order', { accounts: [], expense: [], income: [], templates: [`${TEMPLATE}m`] })(data)), ['Метро', 'Кофе']);
  assert.ok(isSetting({ id: 'order', value: { accounts: [], expense: [], income: [] } }), 'порядок из старой версии');
  assert.ok(!isSetting({ id: `${TEMPLATE}x`, value: coffee({ amount: 1.5 }) }));
  const other = putSetting(`${TEMPLATE}z`, coffee({ name: 'Обед', at: 3 }))(sample());
  assert.deepEqual(names(merge({ data, changes: {} }, { data: other, changes: {} }).data), ['Кофе', 'Метро', 'Обед']);
  assert.equal(plansWith(data, 'food'), 2);
});

test('новые блоки встают друг за другом после остатка', () => {
  const items = [{ id: 'balance' }, { id: 'quick', after: 'balance' }, { id: 'templates', after: 'quick' }, { id: 'month' }];
  const ids = (order) => arrange(items, order).map((x) => x.id);
  assert.deepEqual(ids(['balance', 'month']), ['balance', 'quick', 'templates', 'month']);
  assert.deepEqual(ids(['quick', 'balance', 'month']), ['quick', 'templates', 'balance', 'month']);
  assert.deepEqual(ids([]), ['balance', 'quick', 'templates', 'month']);
});
