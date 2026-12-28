import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOUD_KEY, createCloud, fromRecords, toRecords } from '../js/cloud.js';
import { keysFrom, newCode, parseCode } from '../js/cloud-crypto.js';
import { emptyData } from '../js/data.js';
import { FormError, put, remove } from '../js/edit.js';
import { canonical } from '../js/canonical.js';
import { createStore } from '../js/store.js';
import { buildStart, startDraft } from '../js/start-view.js';
import { accountBalances } from '../js/stats.js';
import { sample } from './sample.mjs';
import { syncServer } from './cloud-server.mjs';

const URL1 = 'https://a.b.workers.dev';
let clock = Date.UTC(2026, 11, 21);

async function device(server) {
  const kept = new Map();
  const base = new Map();
  const local = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  const store = createStore({ local, idb: { get: async (k) => base.get(k), set: async (k, v) => { base.set(k, v); } }, now: () => new Date(clock += 1000) });
  await store.load();
  const cloud = createCloud({ win: { fetch: server.fetch, navigator: { onLine: true } }, local, store, now: () => clock });
  const sync = async () => { const changed = await cloud.step(true); assert.equal(cloud.error, ''); return changed; };
  return { store, cloud, kept, local, sync };
}
const op = (id, rest = {}) => ({ id, type: 'expense', date: '2026-12-20', amount: 1000, currency: 'UAH', base: 1000, accountId: 'a1', toAccountId: null, categoryId: 'e1', note: `тайна ${id}`, ...rest });
const add = (d, item, list = 'operations') => d.store.change('x', put(list, item));
const picture = ({ data }) => canonical(Object.fromEntries(Object.entries(data).map(([k, list]) => [k, [...list].sort((a, b) => (a.id < b.id ? -1 : 1))])));
const equal = (...all) => all.forEach((d) => assert.equal(picture(d.store), picture(all[0].store)));

async function pair(most) {
  const server = await syncServer({ most });
  const [a, b] = [await device(server), await device(server)];
  await add(a, op('1'));
  await a.cloud.create(URL1);
  await b.cloud.join(URL1, a.cloud.code.toLowerCase().replaceAll('-', ' '));
  equal(a, b);
  return { server, a, b };
}

test('код: случайный, читается в любом виде, чужой и неполный — понятная ошибка', async () => {
  const code = newCode();
  assert.match(code, /^IB(-[0-9A-Z]{4}){5}$/);
  assert.notEqual(code, newCode());
  assert.equal(parseCode(` ${code.toLowerCase().replaceAll('-', ' ')} `), code);
  assert.equal(parseCode('OIL0-0000-0000-0000-0000'), 'IB-0110-0000-0000-0000-0000');
  for (const bad of ['', 'IB-1234', 'WA-0000-0000-0000-0000-0000', 'IB-0000-0000-0000-0000-000U']) assert.throws(() => parseCode(bad), FormError);
  const [x, y] = [await keysFrom(code), await keysFrom(newCode())];
  const rid = await x.rid('a');
  const blob = await x.seal(rid, 'тайна');
  assert.equal(await x.open(rid, blob), 'тайна');
  await assert.rejects(x.open('0'.repeat(32), blob));
  await assert.rejects(y.open(rid, blob));
});

test('записи для сервера собираются обратно без потерь, старые копии тоже', () => {
  const mine = { data: { ...emptyData(), ...sample() }, changes: { 'operations/нет': -5 } };
  const back = fromRecords([...toRecords(mine).values()]);
  assert.equal(picture(back), picture(mine));
  assert.deepEqual(back.changes, mine.changes);
});

test('правки, удаления и новые записи доходят до второго устройства; сервер видит только шифр', async () => {
  const { server, a, b } = await pair();
  await add(a, op('2'));
  await add(b, op('3'));
  await a.sync(); await b.sync(); await a.sync();
  equal(a, b);
  await a.store.change('x', remove('operations', '1'));
  await a.sync(); await b.sync();
  assert.deepEqual(b.store.data.operations.map((o) => o.id).sort(), ['2', '3']);
  const sent = JSON.stringify(server.calls);
  for (const secret of ['тайна', 'operations', 'Наличные', a.cloud.code, '"amount"']) assert.ok(!sent.includes(secret), secret);
  assert.equal(await b.sync(), false);
  const { length } = server.calls;
  await a.sync();
  assert.deepEqual(server.calls.slice(length).map(([path]) => path), ['/s/pull'], 'без правок ничего не отправляем');
});

test('без сети обе правили одно и то же: побеждает поздняя, остальное не теряется', async () => {
  const { server, a, b } = await pair();
  server.offline = true;
  await add(a, op('1', { note: 'раньше' }));
  await add(a, op('4'));
  await add(b, op('1', { note: 'позже' }));
  await a.cloud.step(true);
  assert.match(a.cloud.error, /не ответил/);
  server.offline = false;
  await a.sync(); await b.sync(); await a.sync();
  equal(a, b);
  assert.equal(a.store.data.operations.find((o) => o.id === '1').note, 'позже');
  assert.equal(a.store.data.operations.length, 2);
});

test('категорию удалили на одном устройстве, а на другом ей пользуются', async () => {
  const { a, b } = await pair();
  await a.store.change('x', remove('categories', 'e5'));
  await add(b, op('5', { categoryId: 'e5' }));
  await b.sync(); await a.sync(); await b.sync(); await a.sync();
  equal(a, b);
  assert.ok(a.store.data.categories.some((c) => c.id === 'e5'));
});

test('отмена не стирает чужую правку, но своя отменяется', async () => {
  const { a, b } = await pair();
  await add(b, op('6'));
  await add(b, op('1', { note: 'моё' }));
  await add(a, op('1', { note: 'чужое' }));
  await a.sync(); await b.sync();
  assert.equal(b.store.undoCount, 1);
  await b.store.undo();
  assert.deepEqual(b.store.data.operations.map((o) => o.note), ['чужое']);
});

test('много записей: сервер не принимает большие пакеты — отправляем мельче, ничего не двоится', async () => {
  const server = await syncServer({ most: 20 });
  const [a, b] = [await device(server), await device(server)];
  await a.store.change('x', (d) => ({ ...d, operations: Array.from({ length: 620 }, (_, i) => op(`n${i}`)) }));
  await a.cloud.create(URL1);
  for (let i = 0; i < 3 && a.cloud.error; i++) await a.cloud.step(true);
  assert.equal(a.cloud.error, '');
  await b.cloud.join(URL1, a.cloud.code);
  equal(a, b);
  assert.equal(b.store.data.operations.length, 620);
});

test('на устройстве пропали данные — возвращаются с сервера, а не стираются там', async () => {
  const { a, b, server } = await pair();
  const again = await device(server);
  again.local.setItem(CLOUD_KEY, b.kept.get(CLOUD_KEY));
  await again.sync();
  equal(a, again);
  await a.sync();
  assert.equal(a.store.data.operations.length, 1);
});

test('неверный код ничего не меняет; удаление с сервера останавливает остальных', async () => {
  const { server, a, b } = await pair();
  const c = await device(server);
  const before = picture(c.store);
  await assert.rejects(c.cloud.join(URL1, newCode()), /нет данных с этим кодом/);
  assert.ok(!c.cloud.on);
  assert.equal(picture(c.store), before);
  await a.cloud.wipe();
  assert.ok(!a.cloud.on);
  await b.cloud.step(true);
  assert.match(b.cloud.error, /нет данных/);
  const { length } = server.calls;
  await b.cloud.step(true);
  assert.equal(server.calls.length, length);
  assert.equal(b.store.data.operations.length, 1);
});

test('отключили посреди обмена — само не включится', async () => {
  const { server, a } = await pair();
  const request = server.request;
  server.request = (...x) => { a.cloud.off(); return request(...x); };
  await a.cloud.step(true);
  assert.ok(!a.cloud.on);
});

test('правка во время обмена не теряется', async () => {
  const { server, a, b } = await pair();
  await add(b, op('7'));
  await b.sync();
  const request = server.request;
  let once = true;
  server.request = async (...x) => { const r = await request(...x); if (once) { once = false; add(a, op('8')); } return r; };
  await a.sync(); await a.sync(); await b.sync();
  equal(a, b);
  assert.equal(b.store.data.operations.length, 3);
});

test('сервер ещё без синхронизации: понятно, что его нужно обновить, на устройстве ничего не включилось', async () => {
  const server = await syncServer();
  server.request = async () => [400, { error: 'device' }]; // так отвечает прежняя версия сервера
  const d = await device(server);
  await add(d, op('1'));
  await assert.rejects(d.cloud.create(URL1), /старая версия.*обновить/);
  await assert.rejects(d.cloud.join(URL1, newCode()), /обновить/);
  assert.ok(!d.cloud.on);
  assert.equal(d.store.data.operations.length, 1);
});

// --- Знакомство двух устройств, которые раньше не обменивались ---

const setup = (d, accounts, limits = {}, off = []) => {
  const draft = startDraft(d.store.data);
  draft.accounts.forEach((a, i) => Object.assign(a, { on: Boolean(accounts[i]) }, accounts[i] && { name: accounts[i][0], start: accounts[i][1] ?? '' }));
  Object.assign(draft.limits.values, limits);
  draft.off = off;
  return d.store.change('Начальная настройка', buildStart(d.store.data, draft, '2026-12-21'));
};
const money = ({ store }) => store.data.accounts.map((a) => [a.name, accountBalances(store.data).get(a.id)]).sort((a, b) => b[1] - a[1]);
const PHONE = [['Наличные', '500'], ['Карта monobank', '10000'], ['Накопления', '50000']];
const FULL = [['Накопления', 5000000], ['Карта monobank', 1000000], ['Наличные', 50000]];
const byFile = async (a, b) => {
  const file = { data: a.store.data, changes: a.store.changes };
  await a.store.combine({ data: b.store.data, changes: b.store.changes });
  await b.store.combine(file);
};
async function both(phone, tablet) {
  const server = await syncServer();
  const [a, b] = [await device(server), await device(server)];
  await phone(a); await tablet(b);
  return { a, b, cloud: async () => { await a.cloud.create(URL1); await b.cloud.join(URL1, a.cloud.code); await a.sync(); await b.sync(); equal(a, b); } };
}

test('пустая настройка нового устройства не обнуляет остатки, лимиты и функции и не удаляет счёт', async () => {
  for (const way of ['cloud', 'file']) {
    const env = await both((a) => setup(a, PHONE, { e1: '6000' }, ['debts']), (b) => setup(b, [['Наличные'], ['Карта monobank']]));
    await (way === 'cloud' ? env.cloud() : byFile(env.a, env.b));
    for (const d of [env.a, env.b]) {
      assert.deepEqual(money(d), FULL, way);
      assert.equal(d.store.data.categories.find((c) => c.id === 'e1').limit, 600000);
      assert.deepEqual(d.store.data.settings.find((s) => s.id === 'features').value.off, ['debts']);
    }
    equal(env.a, env.b);
  }
});

test('на новом устройстве уже есть трата, а остаток не указан — остаток берём с первого', async () => {
  const { a, cloud } = await both((x) => setup(x, PHONE), async (x) => { await setup(x, [['Наличные'], ['Карта monobank']]); await add(x, op('t')); });
  await cloud();
  assert.deepEqual(money(a).at(-1), ['Наличные', 49000]);
});

test('разные счета и категории с одним номером остаются разными, операции — при своих', async () => {
  for (const way of ['cloud', 'file']) {
    const env = await both(
      async (a) => { await setup(a, [['Наличные', '100'], ['monobank', '1000']]); await add(a, op('a', { accountId: 'a2' })); await a.store.change('x', (d) => ({ ...d, categories: d.categories.map((c) => (c.id === 'e5' ? { ...c, name: 'Аптека' } : c)) })); await add(a, op('ac', { categoryId: 'e5' })); },
      async (b) => { await setup(b, [['Наличные'], ['ПриватБанк', '2000']]); await add(b, op('b', { accountId: 'a2' })); await b.store.change('x', (d) => ({ ...d, categories: d.categories.map((c) => (c.id === 'e5' ? { ...c, name: 'Кот' } : c)) })); await add(b, op('bc', { categoryId: 'e5' })); });
    await (way === 'cloud' ? env.cloud() : byFile(env.a, env.b));
    equal(env.a, env.b);
    const { data } = env.a.store;
    const at = (id) => { const o = data.operations.find((x) => x.id === id); return [data.accounts.find((x) => x.id === o.accountId).name, data.categories.find((x) => x.id === o.categoryId).name]; };
    assert.deepEqual([at('a')[0], at('b')[0], at('ac')[1], at('bc')[1]], ['monobank', 'ПриватБанк', 'Аптека', 'Кот'], way);
    assert.deepEqual(money(env.a), [['ПриватБанк', 199000], ['monobank', 99000], ['Наличные', 8000]], way);
  }
});

test('знакомые устройства: переименование, ноль и удаление счёта доходят как обычно', async () => {
  const { a, b, cloud } = await both((x) => setup(x, PHONE), (x) => setup(x, [['Наличные']]));
  await cloud();
  await a.store.change('x', (d) => ({ ...d, accounts: d.accounts.filter((x) => x.id !== 'a3').map((x) => (x.id === 'a1' ? { ...x, name: 'Кошелёк', start: 0 } : x)) }));
  await byFile(a, b);
  equal(a, b);
  assert.deepEqual(money(b), [['Карта monobank', 1000000], ['Кошелёк', 0]]);
});

test('валюту счёта сменили, а на другом устройстве по нему есть запись — обмен не встаёт', async () => {
  const { a, b } = await pair();
  await a.store.change('x', (d) => ({ ...d, accounts: d.accounts.map((x) => (x.id === 'a2' ? { ...x, currency: 'USD' } : x)) }));
  await add(b, op('u', { accountId: 'a2' }));
  await add(a, op('other'));
  await a.sync(); await b.sync(); await a.sync();
  equal(a, b);
  assert.equal(a.store.data.operations.length, 3);
  assert.equal(a.store.data.accounts.find((x) => x.id === 'a2').currency, 'UAH');
});

test('если чужая правка меняет счёт, прежние данные можно вернуть', async () => {
  const { a, b } = await pair();
  await add(b, op('9'));
  await b.sync(); await a.sync();
  assert.equal(a.store.previous, null, 'из-за обычных записей снимок не нужен');
  await b.store.change('x', (d) => ({ ...d, accounts: d.accounts.map((x) => ({ ...x, start: 5 })) }));
  await b.sync(); await a.sync();
  assert.equal(a.store.previous.data.accounts[0].start, 0);
});
