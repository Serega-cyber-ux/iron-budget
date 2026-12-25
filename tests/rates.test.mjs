import test from 'node:test';
import assert from 'node:assert/strict';
import { createRates, dailyDue, dailyRates, fillRates, rateFields, rateNote, readRates } from '../js/rates.js';
import { buildRates, put, ratesDraft } from '../js/edit.js';
import { rateOf } from '../js/stats.js';
import { createStore } from '../js/store.js';
import { validateData } from '../js/data.js';
import { putSetting, setting } from '../js/settings.js';
import { sample } from './sample.mjs';

const LIST = [
  { currencyCodeA: 840, currencyCodeB: 980, rateBuy: 44.83, rateSell: 45.2407 },
  { currencyCodeA: 978, currencyCodeB: 980, rateBuy: 47.89, rateSell: 48.5296 },
  { currencyCodeA: 978, currencyCodeB: 840, rateBuy: 1.065, rateSell: 1.075 },
];

test('из ответа банка берём продажу доллара и евро к гривне, мусор пропускаем', () => {
  assert.deepEqual(readRates(LIST), { USD: 452407, EUR: 485296 });
  assert.deepEqual(readRates([{ currencyCodeA: 840, currencyCodeB: 980, rateCross: 45.1 }]), { USD: 451000 });
  for (const bad of [null, {}, [null], [{ currencyCodeA: 840, currencyCodeB: 980, rateSell: 'x' }], [{ currencyCodeA: 840, currencyCodeB: 980, rateSell: -5 }]]) assert.deepEqual(readRates(bad), {});
});

test('поля заполняются, но исправленное и очищенное человеком не трогаем', () => {
  const data = putSetting('rates', { USD: 400000, at: '2026-12-01' })(sample());
  const draft = ratesDraft(data);
  const fill = (rates) => fillRates(draft, rateFields(data, 'rates', draft), rates);
  assert.deepEqual(fill({}), []);
  assert.deepEqual(fill(readRates(LIST)), ['USD', 'EUR']);
  assert.deepEqual([draft.USD, draft.EUR], ['45,2407', '48,5296']);
  draft.USD = '46';
  draft.EUR = '';
  assert.deepEqual(fill({ USD: 460001, EUR: 490000 }), []);
  assert.deepEqual([draft.USD, draft.EUR], ['46', '']);
  const typed = { ...ratesDraft(data), USD: '41' };
  fillRates(typed, rateFields(data, 'rates', typed), readRates(LIST));
  assert.equal(typed.USD, '41', 'успели вписать до ответа банка');
});

test('инвестиции и счёт: курс следует за выбранной валютой; если он уже задан, поля нет', () => {
  const draft = { currency: 'USD', rate: '', to: '' };
  const fill = () => fillRates(draft, rateFields(sample(), 'invest', draft), readRates(LIST));
  fill();
  assert.equal(draft.rate, '45,2407');
  draft.currency = 'EUR';
  fill();
  assert.equal(draft.rate, '48,5296');
  draft.rate = '50';
  fill();
  assert.equal(draft.rate, '50', 'вписанное остаётся');
  draft.currency = 'USD';
  fill();
  assert.equal(draft.rate, '45,2407', 'курс евро доллару не достаётся');
  assert.deepEqual(rateFields(sample(), 'account', { currency: 'UAH' }), []);
  assert.deepEqual(rateFields(putSetting('rates', { USD: 1 })(sample()), 'invest', { currency: 'USD', to: '' }), []);
});

test('запрос один на всех, без ключа и данных; неудача не мешает и повторяется не сразу', async () => {
  let time = 1e12;
  let answer = () => ({ ok: false });
  const calls = [];
  const live = createRates({ now: () => time, win: { fetch: async (...args) => { calls.push(args); return answer(); } } });
  assert.deepEqual([live.due, rateNote(live)], [true, 'Узнаём сегодняшний курс…']);
  await Promise.all([live.load(), live.load()]);
  assert.deepEqual([calls.length, live.state, live.due], [1, 'fail', false]);
  assert.deepEqual([calls[0][1].headers, calls[0][1].body, calls[0][1].credentials], [undefined, undefined, 'omit']);
  time += 61e3;
  assert.equal(live.due, true);
  answer = () => ({ ok: true, json: async () => LIST });
  await live.load();
  assert.deepEqual([live.state, live.rates.USD, live.due], ['ok', 452407, false]);
  assert.match(rateNote(live), /^Курс продажи monobank на \d\d:\d\d/);
});

test('раз в день обновляются только уже заданные курсы; выключенное и пустое не трогаем', () => {
  const TODAY = '2026-12-26';
  const make = (rates) => putSetting('rates', rates)(sample());
  const old = make({ USD: 400000, EUR: null, at: '2026-12-25' });
  const next = validateData(dailyRates(readRates(LIST), TODAY)(old));
  assert.deepEqual(setting(next, 'rates'), { USD: 452407, EUR: null, at: TODAY });
  assert.deepEqual(next.operations, old.operations, 'старые операции по своему курсу');
  assert.equal(dailyDue(next, TODAY), false);
  for (const still of [sample(), make({ USD: 400000, EUR: null, at: TODAY }), make({ USD: 400000, EUR: null, at: '2026-12-01', auto: false })]) {
    assert.equal(dailyDue(still, TODAY), false);
    assert.equal(dailyRates(readRates(LIST), TODAY)(still), still);
  }
  assert.equal(dailyRates({}, TODAY)(old), old, 'банк не ответил — курс прежний');
  assert.equal(buildRates(old, { ...ratesDraft(old), daily: false }, TODAY).auto, false);
  assert.equal(ratesDraft(make({ USD: 1, EUR: null, at: TODAY, auto: false })).daily, false);
});

test('курс дня не занимает «Отменить» и не просит сохранить копию', async () => {
  const map = new Map();
  let time = new Date('2026-12-01T10:00:00Z');
  const store = createStore({
    now: () => time,
    local: { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) },
    idb: { get: async (k) => map.get(`db:${k}`), set: async (k, v) => { map.set(`db:${k}`, v); } },
  });
  await store.load();
  await store.replace(putSetting('rates', { USD: 400000, EUR: null, at: '2026-12-01' })(sample()));
  await store.change('Счёт', put('accounts', { ...store.data.accounts[0], name: 'Карта' }));
  await store.markBackup();
  time = new Date('2026-12-20T10:00:00Z');
  assert.equal(await store.quiet(dailyRates(readRates(LIST), '2026-12-20')), true);
  assert.deepEqual([rateOf(store.data, 'USD'), store.lastChange, store.backupDue], [452407, 'Счёт', false]);
  assert.equal(await store.quiet(dailyRates(readRates(LIST), '2026-12-20')), false);
  assert.ok(store.changes['settings/rates'], 'уйдёт и на другие устройства');
  await store.undo();
  assert.deepEqual([store.data.accounts[0].name, rateOf(store.data, 'USD')], ['Общий', 452407]);
  await store.change('Ещё', put('accounts', { ...store.data.accounts[0], name: 'Х' }));
  assert.equal(store.backupDue, true, 'о настоящих записях напоминаем как раньше');
});
