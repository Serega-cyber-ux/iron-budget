// Данные лежат в двух местах: localStorage и IndexedDB. При запуске берётся
// самая свежая исправная копия. Перед заменой данных прежние сохраняются
// в снимок, чтобы загрузку можно было отменить. Вместе с данными хранится
// список последних правок: их можно отменить и после перезапуска.
import { LISTS, SCHEMA, DataError, emptyData, readChanges, upgrade, validateData } from './data.js';
import { same } from './canonical.js';
import { merge, stamp } from './merge.js';

export const KEY = 'iron-budget:data';
const BROKEN = 'iron-budget:broken';
const DB = 'iron-budget';
const KEEP_SNAPSHOTS = 5;
const KEEP_UNDO = 20;
const BACKUP_DAYS = 7;
const MANY = 10;
const LOCK_WAIT = 1500;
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

// Что изменилось: было → стало для каждой записи
function diff(before, after) {
  const patches = [];
  for (const list of LISTS) {
    const old = new Map(before[list].map((x, at) => [x.id, { x, at }]));
    const next = new Map(after[list].map((x, at) => [x.id, { x, at }]));
    for (const id of new Set([...old.keys(), ...next.keys()])) {
      const a = old.get(id);
      const b = next.get(id);
      if (a?.x !== b?.x) patches.push({ list, id, before: a?.x ?? null, after: b?.x ?? null, at: (a ?? b).at });
    }
  }
  return patches;
}

function patch(data, patches, side) {
  const next = { ...data };
  for (const p of patches) {
    const items = [...next[p.list]];
    const at = items.findIndex((x) => x.id === p.id);
    const value = p[side];
    if (at >= 0) items.splice(at, 1, ...(value ? [value] : []));
    else if (value) items.splice(p.at, 0, value);
    next[p.list] = items;
  }
  return next;
}

export function createStore({ local, idb, locks, now = () => new Date(), idbWait = IDB_WAIT }) {
  let rev = 0;
  let data = emptyData();
  let undoList = []; // последняя правка — в конце
  let backup = null; // { at, rev } — когда и какие данные сохранены в файл
  let changes = {}; // когда что менялось — для объединения с другим устройством
  let snapshots = [];
  let fresh = false;
  let unread = false; // копию в IndexedDB прочитать не вышло, а другой нет

  function parse(text) {
    const saved = JSON.parse(text);
    return {
      rev: saved.rev,
      data: upgrade(saved.schema, saved.data),
      // С формата 2 прежние записи не менялись, поэтому старые правки можно отменить
      undoList: saved.schema >= 2 && Array.isArray(saved.undo) ? saved.undo : [],
      backup: saved.backup ?? null,
      changes: readChanges(saved.changes),
    };
  }

  function adopt(saved) {
    ({ rev, data, undoList, backup, changes } = saved);
  }

  // Другая вкладка могла успеть сохранить более свежие данные
  function catchUp() {
    try {
      const saved = parse(local.getItem(KEY));
      if (saved.rev > rev) adopt(saved);
    } catch { /* нет или не читается — остаёмся на своих */ }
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
    if (good.length) adopt(good.reduce((a, b) => (b.rev > a.rev ? b : a)));
    unread = !answered && good.length === 0;
    fresh = answered && !texts.some((x) => typeof x === 'string');
    if (unread) return 'unread';
    return bad.length && !good.length ? 'broken' : 'ok';
  }

  async function write(next, undo, marks, saved = backup ?? { at: now().toISOString(), rev: 0 }) {
    // Иначе можно затереть данные, которые просто не успели прочитаться
    if (unread) throw new DataError('хранилище устройства не отвечает, закройте приложение и откройте снова');
    const text = JSON.stringify({ rev: rev + 1, schema: SCHEMA, data: next, undo, backup: saved, changes: marks });
    let first = false;
    let second = false;
    try { local.setItem(KEY, text); first = true; } catch { /* место кончилось: будет копия в IndexedDB */ }
    try { await within(idb.set('data', text), idbWait); second = true; } catch { /* есть копия в localStorage */ }
    if (!first && !second) throw new DataError('на устройстве не удалось сохранить данные');
    // Устаревшая копия не должна всплыть, если IndexedDB однажды не ответит
    if (!first) try { local.removeItem(KEY); } catch { /* хранилище недоступно */ }
    adopt({ rev: rev + 1, data: next, undoList: undo, backup: saved, changes: marks });
  }

  // Правка: функция получает данные и возвращает изменённую копию
  async function change(label, edit) {
    catchUp();
    const next = validateData(edit(data));
    const patches = diff(data, next);
    if (patches.length) await write(next, [...undoList, { label, patches }].slice(-KEEP_UNDO), stamp(changes, patches, now().getTime()));
  }

  // Запись от самого приложения (курс дня): не шаг для «Отменить» и не повод напоминать о копии
  async function quiet(edit) {
    catchUp();
    const next = validateData(edit(data));
    const patches = diff(data, next);
    if (patches.length) await write(next, undoList, stamp(changes, patches, now().getTime()), backup?.rev === rev ? { ...backup, rev: rev + 1 } : backup ?? undefined);
    return patches.length > 0;
  }

  // Отменяет последнюю правку и возвращает её, чтобы можно было вернуть
  async function undo() {
    catchUp();
    const last = undoList.at(-1);
    if (!last) throw new DataError('отменять нечего');
    const next = validateData(patch(data, last.patches, 'before'));
    await write(next, undoList.slice(0, -1), stamp(changes, diff(data, next), now().getTime()));
    return last;
  }

  async function keep() {
    const kept = [{ savedAt: now().toISOString(), schema: SCHEMA, data, changes }, ...snapshots].slice(0, KEEP_SNAPSHOTS);
    try {
      await within(idb.set('snapshots', kept), idbWait);
    } catch {
      throw new DataError('не удалось сохранить прежние данные, поэтому замена отменена');
    }
    snapshots = kept;
  }

  // Прежние данные остаются в снимке. marks — отметки о правках из файла
  async function replace(next, marks = {}, saved = { at: now().toISOString(), rev: rev + 1 }) {
    if (unread) throw new DataError('хранилище устройства не отвечает, закройте приложение и откройте снова');
    catchUp();
    if (rev > 0) await keep();
    await write(next, [], marks, saved);
  }

  // Объединяет с данными другого устройства. Копией в файл это не считается
  async function combine(theirs) {
    catchUp();
    const next = merge({ data, changes }, theirs);
    await replace(validateData(next.data), next.changes, backup ?? undefined);
  }

  // Что получится при подключении к чужим данным: ничего не записывает
  const preview = (theirs) => merge({ data, changes }, theirs, { mine: true, theirs: false }).data;

  // Правки с другого устройства. Возвращает true, если данные изменились.
  // join — первое подключение: прежние данные остаются в снимке
  async function absorb(theirs, { join = false } = {}) {
    catchUp();
    const next = merge({ data, changes }, theirs, { mine: join, theirs: false });
    const patches = diff(data, next.data).filter((p) => !same(p.before, p.after));
    if (!patches.length && same(changes, next.changes)) return false;
    validateData(next.data);
    if (join) {
      await replace(next.data, next.changes, backup ?? undefined);
    } else {
      // Чужая правка меняет счета или много записей сразу — оставляем путь назад
      const old = patches.filter((p) => p.before);
      if (old.length >= MANY || old.some((p) => p.list === 'accounts')) await keep();
      // Отмена не должна стирать то, что пришло с другого устройства
      const touched = new Set(patches.map((p) => `${p.list}/${p.id}`));
      await write(next.data, undoList.filter((u) => !u.patches.some((p) => touched.has(`${p.list}/${p.id}`))), next.changes);
    }
    return patches.length > 0;
  }

  // Две вкладки тоже пишут по очереди. Уснувшая вкладка может не отпустить замок — ждём недолго
  async function alone(task) {
    const shared = locks?.();
    if (!shared) return task();
    let started = false;
    try {
      return await shared.request('iron-budget-data', { signal: AbortSignal.timeout(LOCK_WAIT) }, () => { started = true; return task(); });
    } catch (e) {
      if (started) throw e;
      return task();
    }
  }

  // Записи идут по очереди: две одновременные не должны затереть друг друга
  let tail = Promise.resolve();
  const inTurn = (task) => (...args) => {
    const result = tail.then(() => alone(() => task(...args)));
    tail = result.catch(() => {});
    return result;
  };

  return {
    load,
    preview,
    replace: inTurn(replace),
    combine: inTurn(combine),
    absorb: inTurn(absorb),
    change: inTurn(change),
    quiet: inTurn(quiet),
    undo: inTurn(undo),
    redo: inTurn((entry) => change(entry.label, (current) => patch(current, entry.patches, 'after'))),
    get lastChange() { return undoList.at(-1)?.label ?? null; },
    // Файл с копией сохранён
    markBackup: inTurn(() => write(data, undoList, changes, { at: now().toISOString(), rev: rev + 1 })),
    get undoCount() { return undoList.length; },
    // Когда копию сохраняли последний раз; rev 0 — ещё ни разу
    get lastBackup() { return backup?.rev ? { at: backup.at, changed: rev > backup.rev } : null; },
    // Есть правки, которых нет в файле, и файл старше недели
    get backupDue() {
      return Boolean(backup) && rev > backup.rev
        && now() - new Date(backup.at) > BACKUP_DAYS * 86400000;
    },
    // Ничего ещё не сохраняли и не теряли
    get fresh() { return fresh && rev === 0; },
    get data() { return data; },
    get changes() { return changes; },
    get previous() { return snapshots[0] ?? null; },
    restorePrevious: inTurn(async () => {
      const { schema, data: old, changes: marks } = snapshots[0];
      await replace(upgrade(schema, old), readChanges(marks));
    }),
  };
}
