// Данные лежат в двух местах: localStorage и IndexedDB. При запуске берётся
// самая свежая исправная копия. Перед заменой данных прежние сохраняются
// в снимок, чтобы загрузку можно было отменить.
import { SCHEMA, DataError, emptyData, upgrade } from './data.js';

export const KEY = 'iron-budget:data';
const BROKEN = 'iron-budget:broken';
const DB = 'iron-budget';
const KEEP_SNAPSHOTS = 5;
const IDB_WAIT = 3000; // IndexedDB на iOS иногда не отвечает: запуск её вечно не ждёт

const within = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('IndexedDB не отвечает')), ms);
  promise.then(resolve, reject).finally(() => clearTimeout(timer));
});

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function idbStorage(indexedDB) {
  let opened;
  const open = () => {
    opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('kv');
      request.onsuccess = () => {
        // iOS может закрыть базу в фоне — тогда откроем заново
        request.result.onclose = () => { opened = null; };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    }).catch((e) => { opened = null; throw e; });
    return opened;
  };
  return {
    async get(key) {
      return done((await open()).transaction('kv').objectStore('kv').get(key));
    },
    async set(key, value) {
      const tx = (await open()).transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    },
  };
}

export function createStore({ local, idb, now = () => new Date(), idbWait = IDB_WAIT }) {
  let rev = 0;
  let data = emptyData();
  let snapshots = [];
  let unread = false; // копию в IndexedDB прочитать не вышло, а другой нет

  function parse(text) {
    const saved = JSON.parse(text);
    return { rev: saved.rev, data: upgrade(saved.schema, saved.data) };
  }

  // Возвращает 'ok', 'broken' (сохранённое испорчено) или 'unread' (хранилище не ответило)
  async function load() {
    const texts = [];
    try { texts.push(local.getItem(KEY)); } catch { /* хранилище недоступно */ }
    let answered = true;
    try {
      texts.push(await within(idb.get('data'), idbWait));
      snapshots = (await within(idb.get('snapshots'), idbWait)) ?? [];
    } catch { answered = false; }

    const good = [];
    const bad = [];
    for (const text of texts) {
      if (typeof text !== 'string') continue;
      try { good.push(parse(text)); } catch { bad.push(text); }
    }
    // Испорченное не выбрасываем: откладываем, чтобы можно было восстановить
    if (bad.length) await within(idb.set(BROKEN, bad), idbWait).catch(() => {});
    if (good.length) ({ rev, data } = good.reduce((a, b) => (b.rev > a.rev ? b : a)));
    unread = !answered && good.length === 0;
    if (unread) return 'unread';
    return bad.length && !good.length ? 'broken' : 'ok';
  }

  async function write(next) {
    const text = JSON.stringify({ rev: rev + 1, schema: SCHEMA, data: next });
    let first = false;
    let second = false;
    try { local.setItem(KEY, text); first = true; } catch { /* место кончилось: будет копия в IndexedDB */ }
    try { await within(idb.set('data', text), idbWait); second = true; } catch { /* есть копия в localStorage */ }
    if (!first && !second) throw new DataError('на устройстве не удалось сохранить данные');
    // Устаревшая копия не должна всплыть, если IndexedDB однажды не ответит
    if (!first) try { local.removeItem(KEY); } catch { /* хранилище недоступно */ }
    rev += 1;
    data = next;
  }

  async function replace(next) {
    // Иначе можно затереть данные, которые просто не успели прочитаться
    if (unread) throw new DataError('хранилище устройства не отвечает, закройте приложение и откройте снова');
    if (data.operations.length) {
      const kept = [{ savedAt: now().toISOString(), schema: SCHEMA, data }, ...snapshots].slice(0, KEEP_SNAPSHOTS);
      try {
        await within(idb.set('snapshots', kept), idbWait);
      } catch {
        throw new DataError('не удалось сохранить прежние данные, поэтому замена отменена');
      }
      snapshots = kept;
    }
    await write(next);
  }

  return {
    load,
    replace,
    get data() { return data; },
    get previous() { return snapshots[0] ?? null; },
    async restorePrevious() {
      const { schema, data: old } = snapshots[0];
      await replace(upgrade(schema, old));
    },
  };
}
