import test from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES, active, available, blocksOf, isOn, sectionsOf, switched } from '../js/features.js';
import { putSetting, setting } from '../js/settings.js';
import { DataError, readBackup, toBackup, validateData } from '../js/data.js';
import { usesCurrency } from '../js/edit.js';
import { REMIND, reminders } from '../js/remind.js';
import { renderNav } from '../js/shell.js';
import { SECTIONS, routeFromHash } from '../js/sections.js';
import { sample } from './sample.mjs';
import { doc, node } from './dom.mjs';

const without = (...off) => putSetting('features', { off })(sample());
const ids = (list) => list.map((x) => x.id);

test('по умолчанию включено всё; выключение сохраняется, лишнее не принимается', () => {
  assert.ok(FEATURES.every((f) => isOn(sample(), f.id)));
  assert.deepEqual(ids(sectionsOf(sample())), ids(SECTIONS));
  const data = without('goals');
  assert.deepEqual(switched(data, 'goals', false), { off: ['goals'] }, 'дважды не записываем');
  assert.deepEqual(switched(data, 'sync', false), { off: ['goals', 'sync'] });
  assert.deepEqual(switched(data, 'goals', true), { off: [] });
  assert.deepEqual(setting(readBackup(toBackup(data, new Date())).data, 'features'), { off: ['goals'] });
  assert.throws(() => validateData(putSetting('features', { off: 'goals' })(sample())), DataError);
});

test('раздел пропадает вместе с функцией, «Цели» — только без всех карточек и меняет название', () => {
  const extra = ['save', 'invest', 'cushion', 'wishes', 'quiet', 'rest'];
  const title = (...off) => sectionsOf(without(...extra, ...off)).find((s) => s.id === 'goals')?.title;
  assert.ok(!ids(sectionsOf(without('budget'))).includes('budget'));
  assert.deepEqual([title(), title('debts'), title('goals'), title('goals', 'debts'), title('goals', 'payments'), title('goals', 'payments', 'debts')],
    ['Цели', 'Цели', 'Планы', 'Платежи', 'Долги', undefined]);
  assert.deepEqual(ids(blocksOf(sample())).filter((x) => !ids(blocksOf(without('budget', 'payments', 'goals'))).includes(x)), ['due', 'daily', 'warnings', 'goals']);
  const nav = node();
  renderNav(doc, nav, 'overview', sectionsOf(sample()));
  renderNav(doc, nav, 'overview', sectionsOf(without('goals')));
  assert.ok(nav.textContent.includes('Планы'), 'название в панели обновилось');
});

test('страницы выключенной функции закрыты, настройка функций открыта всегда', () => {
  const all = without(...ids(FEATURES));
  for (const id of ['budget', 'limits', 'goals', 'goal/new', 'payment/new', 'debt/new', 'push', 'sync']) assert.ok(!available(all, routeFromHash(`#${id}`).page), id);
  for (const id of ['overview', 'operations', 'add', 'more', 'features', 'look', 'lock', 'accounts']) assert.ok(available(all, routeFromHash(`#${id}`).page), id);
  assert.ok(available(without('goals'), routeFromHash('#goals').page));
});

test('напоминания выключенной функции не приходят, данные на месте', () => {
  const plans = {
    payments: [{ id: 'p', type: 'expense', name: 'Интернет', amount: 1, accountId: 'a1', categoryId: 'other', every: 'year', next: '2026-12-24', day: 24, archived: false }],
    debts: [{ id: 'd', direction: 'owe', name: 'Оля', amount: 5, date: '2026-12-25', note: '', repaid: [] }],
  };
  const titles = (...off) => reminders(active({ ...without(...off), ...plans }), { ...REMIND, monthly: 'off', before: '0' }, new Date(2026, 11, 21, 10)).map((r) => r.title);
  assert.deepEqual(titles(), ['Сегодня платёж: Интернет', 'Сегодня вернуть долг: Оля']);
  assert.deepEqual(titles('payments'), ['Сегодня вернуть долг: Оля']);
  assert.deepEqual(titles('debts'), ['Сегодня платёж: Интернет']);
});

test('без валют их не предлагаем, но запись в валюте открывается', () => {
  const rates = putSetting('rates', { USD: 400000, EUR: null, at: null });
  assert.ok(usesCurrency(rates(sample()), { currency: 'UAH' }));
  assert.ok(!usesCurrency(rates(without('currency')), { currency: 'UAH' }));
  assert.ok(usesCurrency(rates(without('currency')), { currency: 'USD' }));
});

test('бюджет выключен — о лимитах не напоминаем', () => {
  const data = sample();
  data.operations.push({ ...data.operations[1], id: 'big', date: '2026-12-21', amount: 95000, base: 95000 });
  const titles = (d) => reminders(active(d), { ...REMIND, monthly: 'off' }, new Date(2026, 11, 21, 22)).map((r) => r.title);
  assert.equal(titles(data).length, 1);
  assert.deepEqual(titles(putSetting('features', { off: ['budget'] })(data)), []);
});
