import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, createStore } from '../js/store.js';
import { SCHEMA, emptyData } from '../js/data.js';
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
    async start() {
      const store = createStore({ ...dev, idbWait: 20 });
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
