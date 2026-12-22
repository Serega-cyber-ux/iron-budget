import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, createStore } from '../js/store.js';
import { SCHEMA, emptyData } from '../js/data.js';
import { put, remove } from '../js/edit.js';
import { sample } from './sample.mjs';

function device() {
  const ls = new Map();
  const db = new Map();
  const dev = {
    ls, db, lsFull: false, idbDown: false, idbHangs: false,
    local: {
      getItem: (k) => ls.get(k) ?? null,
      setItem: (k, v) => { if (dev.lsFull) throw new Error('QuotaExceededError'); ls.set(k, v); },
      removeItem: (k) => ls.delete(k),
    },
    idb: {
      async get(k) { await dev.gate(); return structuredClone(db.get(k)); },
      async set(k, v) { await dev.gate(); db.set(k, structuredClone(v)); },
    },
    gate() {
      if (dev.idbHangs) return new Promise(() => {});
      return dev.idbDown ? Promise.reject(new Error('нет базы')) : Promise.resolve();
    },
    async start(now) {
      const store = createStore({ ...dev, idbWait: 20, ...(now && { now }) });
      return { store, status: await store.load() };
    },
  };
  return dev;
}

const other = () => { const d = sample(); d.operations = d.operations.slice(0, 1); return d; };
const saved = (rev, data) => JSON.stringify({ rev, schema: SCHEMA, data });

test('первый запуск: пустые данные, на устройство ничего не пишется', async () => {
  const dev = device();
  const { store, status } = await dev.start();
  assert.equal(status, 'ok');
  assert.deepEqual(store.data, emptyData());
  assert.equal(dev.ls.size + dev.db.size, 0);
});

test('данные переживают перезапуск и потерю любого из двух хранилищ', async () => {
  for (const lose of [() => {}, (d) => d.ls.clear(), (d) => d.db.clear(), (d) => d.ls.set(KEY, '{обрыв')]) {
    const dev = device();
    await (await dev.start()).store.replace(sample());
    lose(dev);
    const again = await dev.start();
    assert.equal(again.status, 'ok');
    assert.deepEqual(again.store.data, sample());
  }
});

test('берётся более свежая копия', async () => {
  const dev = device();
  dev.ls.set(KEY, saved(1, other()));
  dev.db.set('data', saved(2, sample()));
  assert.deepEqual((await dev.start()).store.data, sample());
});

test('localStorage переполнен: данные в IndexedDB, старая копия не всплывает', async () => {
  const dev = device();
  const { store } = await dev.start();
  await store.replace(other());
  dev.lsFull = true;
  await store.replace(sample());
  assert.deepEqual((await dev.start()).store.data, sample());
  dev.idbHangs = true;
  assert.equal((await dev.start()).status, 'unread');
});

test('сохранить некуда: ошибка, прежние данные на месте', async () => {
  const dev = device();
  const { store } = await dev.start();
  dev.lsFull = true;
  dev.idbDown = true;
  await assert.rejects(store.replace(sample()), /не удалось сохранить/);
  assert.deepEqual(store.data, emptyData());
});

test('замену можно отменить, и отмену тоже', async () => {
  const dev = device();
  const { store } = await dev.start();
  await store.replace(sample());
  assert.equal(store.previous, null);
  await store.replace(other());
  const again = (await dev.start()).store;
  await again.restorePrevious();
  assert.deepEqual(again.data, sample());
  await again.restorePrevious();
  assert.deepEqual(again.data, other());
});

test('без снимка прежних данных замены не будет', async () => {
  const dev = device();
  const { store } = await dev.start();
  await store.replace(sample());
  dev.idbDown = true;
  await assert.rejects(store.replace(other()), /замена отменена/);
  assert.deepEqual(store.data, sample());
});

test('хранилище не ответило: сообщаем и не даём затереть данные', async () => {
  const dev = device();
  dev.db.set('data', saved(3, sample()));
  dev.idbHangs = true;
  const { store, status } = await dev.start();
  assert.equal(status, 'unread');
  dev.idbHangs = false;
  await assert.rejects(store.replace(other()), /не отвечает/);
  assert.deepEqual((await dev.start()).store.data, sample());
});

test('испорченные данные откладываются, а не выбрасываются', async () => {
  const dev = device();
  dev.ls.set(KEY, 'мусор');
  assert.equal((await dev.start()).status, 'broken');
  assert.deepEqual(dev.db.get('iron-budget:broken'), ['мусор']);
  assert.equal(dev.ls.get(KEY), 'мусор');
});

test('правки отменяются по одной, порядок записей восстанавливается', async () => {
  const dev = device();
  const { store } = await dev.start();
  await store.replace(sample());
  const [, second] = sample().operations;
  await store.change('удаление', remove('operations', '2'));
  await store.change('правка', put('operations', { ...sample().operations[2], note: 'новое' }));
  await store.change('счёт', put('accounts', { ...sample().accounts[0], id: 'a2', name: 'Карта' }));

  const again = (await dev.start()).store; // отмена работает и после перезапуска
  assert.equal(again.lastChange, 'счёт');
  await again.undo();
  await again.undo();
  const entry = await again.undo();
  assert.deepEqual(again.data, sample());
  assert.equal(again.lastChange, null);
  await assert.rejects(again.undo(), /отменять нечего/);

  await again.redo(entry);
  assert.ok(!again.data.operations.some((o) => o.id === second.id));
  await again.undo();
  assert.deepEqual(again.data, sample());
});

test('неверная правка не сохраняется', async () => {
  const { store } = await device().start();
  await store.replace(sample());
  await assert.rejects(store.change('счёт с операциями', remove('accounts', 'a1')));
  assert.deepEqual(store.data, sample());
  assert.equal(store.lastChange, null);
});

test('список отмены не растёт бесконечно', async () => {
  const { store } = await device().start();
  await store.replace(sample());
  for (let i = 0; i < 30; i += 1) await store.change(`${i}`, put('accounts', { ...sample().accounts[0], name: `${i}` }));
  let count = 0;
  while (store.lastChange) { await store.undo(); count += 1; }
  assert.equal(count, 20);
});

test('правка из другой вкладки не затирается', async () => {
  const dev = device();
  const a = (await dev.start()).store;
  await a.replace(sample());
  const b = (await dev.start()).store;
  await a.change('a', remove('operations', '1'));
  await b.change('b', remove('operations', '2'));
  assert.deepEqual(b.data.operations.map((o) => o.id), ['3', '4', '5']);
});

test('данные версии 0.2.0 на устройстве читаются', async () => {
  const dev = device();
  const old = JSON.parse(await readFile(new URL('fixtures/backup-v1.json', import.meta.url), 'utf8'));
  dev.ls.set(KEY, JSON.stringify({ rev: 7, schema: 1, data: old.data }));
  const { store, status } = await dev.start();
  assert.equal(status, 'ok');
  assert.deepEqual(store.data, sample());
  await store.change('правка', remove('operations', '1'));
  await store.undo();
  assert.deepEqual((await dev.start()).store.data, sample());
});

test('напоминание о копии: через неделю и только если есть новые записи', async () => {
  let day = 1;
  const { store } = await device().start(() => new Date(Date.UTC(2026, 11, day)));
  await store.replace(sample());
  day = 20;
  assert.equal(store.backupDue, false, 'в файле всё уже есть');
  await store.change('правка', remove('operations', '1'));
  assert.equal(store.backupDue, true);
  await store.markBackup();
  assert.equal(store.backupDue, false);
  await store.change('правка', remove('operations', '2'));
  assert.equal(store.backupDue, false, 'неделя не прошла');
});

test('правки, сделанные в версии 0.5.0, можно отменить после обновления', async () => {
  const dev = device();
  const old = JSON.parse(await readFile(new URL('fixtures/backup-v2.json', import.meta.url), 'utf8'));
  const [first, ...rest] = old.data.operations;
  const undo = [{ label: 'Удалено', patches: [{ list: 'operations', id: first.id, before: first, after: null, at: 0 }] }];
  dev.ls.set(KEY, JSON.stringify({ rev: 9, schema: 2, data: { ...old.data, operations: rest }, undo }));
  const { store } = await dev.start();
  await store.undo();
  assert.deepEqual(store.data.operations, old.data.operations);
});

test('перед загрузкой файла сохраняются и данные без операций', async () => {
  const { store } = await device().start();
  const goal = { id: 'g', name: 'Цель', target: 100, saved: 0, accountId: null, date: null };
  await store.change('цель', put('goals', goal));
  await store.replace(sample());
  assert.deepEqual(store.previous.data.goals, [goal]);
});

// Замок браузера, общий для вкладок
function sharedLocks() {
  let tail = Promise.resolve();
  return { request: (name, options, task) => { const r = tail.then(() => task({ name })); tail = r.catch(() => {}); return r; } };
}
const goal = (id) => ({ id, name: id, target: 100, saved: 0, accountId: null, date: null });

test('две вкладки сохраняют одновременно — остаются обе записи', async () => {
  const dev = device();
  const one = sharedLocks();
  dev.locks = () => one;
  const { gate, ls } = dev;
  dev.gate = async () => { await new Promise((r) => { setTimeout(r, 5); }); return gate(); };
  // Вкладка видит запись соседней не сразу
  const tabs = [new Map(), new Map()];
  const open = async (i) => {
    const local = {
      getItem: (k) => tabs[i].get(k) ?? null,
      setItem: (k, v) => { tabs[i].set(k, v); ls.set(k, v); setTimeout(() => tabs[1 - i].set(k, v), 1); },
      removeItem: (k) => tabs[i].delete(k),
    };
    const store = createStore({ ...dev, local, idbWait: 50 });
    await store.load();
    return store;
  };
  const [a, b] = [await open(0), await open(1)];
  await Promise.all([a.change('1', put('goals', goal('1'))), b.change('2', put('goals', goal('2')))]);
  assert.deepEqual((await dev.start()).store.data.goals.map((g) => g.id), ['1', '2']);
});

test('замок не отпускают (вкладка заснула) — сохраняем и без него', async () => {
  const dev = device();
  dev.locks = () => ({ request: (name, { signal }) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); }) });
  const awake = setTimeout(() => {}, 5000); // срок ожидания сам не держит процесс
  const { store } = await dev.start();
  await store.change('1', put('goals', goal('1')));
  clearTimeout(awake);
  assert.equal(store.data.goals.length, 1);
});
