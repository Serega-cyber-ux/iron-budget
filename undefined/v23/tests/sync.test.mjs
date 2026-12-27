import test from 'node:test';
import assert from 'node:assert/strict';
import { difference, merge, stamp } from '../js/merge.js';
import { DataError, SCHEMA, emptyData, fromBackup, readBackup, toBackup, validateData } from '../js/data.js';
import { seal, unseal } from '../js/sync.js';
import { createStore } from '../js/store.js';
import { put, remove } from '../js/edit.js';
import { putSetting } from '../js/settings.js';
import { sample } from './sample.mjs';

// Устройство со своими часами
function phone(start = 1000) {
  const ls = new Map();
  const db = new Map();
  const dev = { time: start, ls, db };
  dev.store = createStore({
    local: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, v), removeItem: (k) => ls.delete(k) },
    idb: { get: async (k) => structuredClone(db.get(k)), set: async (k, v) => { db.set(k, structuredClone(v)); } },
    now: () => new Date(dev.time),
  });
  dev.edit = (time, edit) => { dev.time = time; return dev.store.change('правка', edit); };
  dev.file = () => structuredClone({ data: dev.store.data, changes: dev.store.changes });
  return dev;
}
async function pair() {
  const [a, b] = [phone(), phone()];
  for (const p of [a, b]) { await p.store.load(); await p.store.replace(sample()); }
  return [a, b];
}
// Обменялись файлами в обе стороны: данные должны совпасть
async function exchange(a, b) {
  await b.store.combine(a.file());
  await a.store.combine(b.file());
  const sorted = ({ store }) => Object.fromEntries(Object.entries(store.data).map(([k, list]) => [k, [...list].sort((x, y) => (x.id < y.id ? -1 : 1))]));
  assert.deepEqual(sorted(a), sorted(b));
  assert.deepEqual(a.store.changes, b.store.changes);
  validateData(a.store.data);
}
const op = (id, rest = {}) => ({ ...sample().operations[1], id, ...rest });
const note = (id, text) => (data) => put('operations', { ...data.operations.find((o) => o.id === id), note: text })(data);
const has = (dev, id, list = 'operations') => dev.store.data[list].some((x) => x.id === id);

test('записи с обоих устройств складываются, поздняя правка побеждает', async () => {
  const [a, b] = await pair();
  await a.edit(2000, put('operations', op('a')));
  await b.edit(2000, put('operations', op('b')));
  await a.edit(3000, note('2', 'раньше'));
  await b.edit(4000, note('2', 'позже'));
  await exchange(a, b);
  assert.ok(has(a, 'a') && has(a, 'b'));
  assert.equal(a.store.data.operations.find((o) => o.id === '2').note, 'позже');
});

test('удалённое не возвращается, но более поздняя правка важнее удаления', async () => {
  const [a, b] = await pair();
  await a.edit(2000, remove('operations', '2'));
  await a.edit(2000, remove('operations', '3'));
  await b.edit(3000, note('3', 'нужна'));
  await exchange(a, b);
  assert.deepEqual([has(b, '2'), has(b, '3')], [false, true]);
  // Третье устройство со старыми данными удалённое не воскресит
  const c = phone();
  await c.store.load();
  await c.store.replace(sample());
  await exchange(b, c);
  assert.equal(has(c, '2'), false);
});

test('отмена — тоже правка и доходит до другого устройства', async () => {
  const [a, b] = await pair();
  await a.edit(2000, remove('operations', '2'));
  await exchange(a, b);
  a.time = 3000;
  // После объединения список отмены пуст — удаляем и возвращаем заново
  await a.edit(3000, remove('operations', '3'));
  await exchange(b, a);
  await a.edit(4000, put('operations', op('x')));
  a.time = 5000;
  await a.store.undo();
  await exchange(a, b);
  assert.deepEqual([has(b, 'x'), has(b, '3')], [false, false]);
});

test('возврат прежних данных после объединения ничего не удаляет на другом устройстве', async () => {
  const [a, b] = await pair();
  await b.edit(2000, put('operations', op('b')));
  await a.store.combine(b.file());
  assert.ok(has(a, 'b'));
  a.time = 9000;
  await a.store.restorePrevious();
  assert.ok(!has(a, 'b'));
  await exchange(a, b);
  assert.ok(has(b, 'b'));
});

test('новое устройство получает чужие данные без лишних стандартных категорий', async () => {
  const a = phone();
  const b = phone();
  await a.store.load();
  await b.store.load();
  await a.store.replace(sample());
  await b.store.combine(a.file());
  assert.deepEqual(b.store.data, sample());
  assert.deepEqual(difference(a.store.data, merge(a.file(), { data: emptyData(), changes: {} }).data), { added: 0, changed: 0, removed: 0 });
  // Но стандартное, которым пользуются, остаётся
  const c = phone();
  await c.store.load();
  await c.edit(2000, put('operations', op('c', { categoryId: 'e2', accountId: 'a2' })));
  await exchange(a, c);
  assert.ok(has(a, 'e2', 'categories') && has(a, 'a2', 'accounts') && !has(a, 'e3', 'categories'));
});

test('категорию удалили, а на другом устройстве ею пользуются', async () => {
  const [a, b] = await pair();
  const extra = { id: 'new', type: 'expense', name: 'Кофе', limit: null, archived: false };
  await a.edit(2000, put('categories', extra));
  await exchange(a, b);
  await a.edit(4000, remove('categories', 'new'));
  await b.edit(3000, put('operations', op('coffee', { categoryId: 'new' })));
  await exchange(a, b);
  assert.ok(has(a, 'new', 'categories') && has(a, 'coffee'));
});

test('возвраты одного долга с двух устройств складываются', async () => {
  const [a, b] = await pair();
  const debt = { id: 'd', direction: 'owe', name: 'x', amount: 1000, date: null, note: '', repaid: [] };
  await a.edit(2000, put('debts', debt));
  await exchange(a, b);
  const repay = (id, amount) => (data) => put('debts', { ...data.debts[0], repaid: [...data.debts[0].repaid, { id, date: '2026-12-01', amount }] })(data);
  await a.edit(3000, repay('r1', 400));
  await b.edit(4000, repay('r2', 500));
  await exchange(a, b);
  assert.deepEqual(a.store.data.debts[0].repaid.map((r) => r.id).sort(), ['r1', 'r2']);
  await a.edit(5000, (data) => put('debts', { ...data.debts[0], repaid: data.debts[0].repaid.filter((r) => r.id !== 'r1') })(data));
  await exchange(a, b);
  assert.deepEqual(b.store.data.debts[0].repaid.map((r) => r.id), ['r2']);
  // Вместе вышло бы больше долга: остаётся поздняя запись
  await a.edit(6000, repay('r3', 500));
  await b.edit(7000, repay('r4', 400));
  await exchange(a, b);
  assert.deepEqual(a.store.data.debts[0].repaid.map((r) => r.id).sort(), ['r2', 'r4']);
});

test('настройки объединяются по одной', async () => {
  const [a, b] = await pair();
  await a.edit(2000, putSetting('look', { theme: 'light' }));
  await b.edit(3000, putSetting('rates', { USD: 430000 }));
  await exchange(a, b);
  assert.deepEqual(a.store.data.settings.map((s) => s.id).sort(), ['look', 'rates']);
});

test('часы отстали: новая правка всё равно новее своей прежней', () => {
  const patch = [{ list: 'operations', id: 'x', before: null, after: {} }];
  assert.deepEqual(stamp({ 'operations/x': 5000 }, patch, 100), { 'operations/x': 5001 });
});

test('отметки переживают перезапуск и резервную копию', async () => {
  const [a] = await pair();
  await a.edit(2000, remove('operations', '2'));
  const again = phone();
  for (const [k, v] of a.ls) again.ls.set(k, v);
  await again.store.load();
  assert.deepEqual(again.store.changes, { 'operations/2': -2000 });
  const text = toBackup(a.store.data, new Date(0), a.store.changes);
  assert.deepEqual(readBackup(text).changes, { 'operations/2': -2000 });
  assert.deepEqual(fromBackup(text), a.store.data);
});

test('зашифрованный файл открывается только верным паролем и ничего не выдаёт', async () => {
  const side = { data: sample(), changes: { 'operations/2': 5 } };
  const text = await seal(side, 'длинный пароль', new Date(0));
  assert.ok(!/обед|Зарплата|operations|5000/.test(text));
  const { data, changes } = await unseal(text, 'длинный пароль');
  assert.deepEqual({ data, changes }, side);
  assert.notEqual(JSON.parse(await seal(side, 'длинный пароль', new Date(0))).box, JSON.parse(text).box);

  const file = JSON.parse(text);
  const box = `${file.box.slice(0, 40)}${file.box[40] === 'A' ? 'B' : 'A'}${file.box.slice(41)}`;
  const bad = (content, password, message) => assert.rejects(unseal(content, password), (e) => e instanceof DataError && message.test(e.message));
  await bad(text, 'другой пароль', /пароль не подошёл/);
  await bad(JSON.stringify({ ...file, box }), 'длинный пароль', /повреждён/);
  await bad(JSON.stringify({ ...file, iterations: 1e12 }), 'длинный пароль', /повреждён/);
  await bad(JSON.stringify({ ...file, version: 2 }), 'длинный пароль', /более новой/);
  await bad(toBackup(sample(), new Date(0)), 'длинный пароль', /резервная копия/);
  await bad('{', 'длинный пароль', /не файл/);
  assert.throws(() => fromBackup(text), /Синхронизация/);
  assert.equal(SCHEMA, 4);
});
