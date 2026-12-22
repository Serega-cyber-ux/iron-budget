// Автоматическая синхронизация через свой сервер — тот же, что у WINTER ARC, без его изменений.
// Каждая запись шифруется на устройстве; сервер видит только количество, размер и время изменений.
// Спор двух устройств решает merge.js: побеждает более поздняя правка, удаления не теряются.
import { DataError, LISTS, SCHEMA } from './data.js';
import { canonical } from './merge.js';
import { keysFrom, newCode, parseCode } from './cloud-crypto.js';
import { serverAddress } from './push.js';

export const CLOUD_KEY = 'iron-budget:cloud';
const EVERY = 60e3;
const TIMEOUT = 20000;
const BIG = 100; // записей за раз
const SMALL = 8; // на бесплатном сервере большой пакет может не пройти
const LIMIT = 48 * 1024;
const ROUNDS = 6;
const FIRST = ['accounts', 'categories'];

const LOST = { gone: 'на сервере нет данных с этим кодом: их удалили или код введён неверно', auth: 'код не подошёл' };

// Короткий отпечаток, чтобы понять, что запись изменилась
function print(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// Записи для сервера: { ключ: текст }. Удалённое — тоже запись, без содержимого
export function toRecords({ data, changes }) {
  const parts = {};
  for (const [key, at] of Object.entries(changes)) {
    const [list, id, part] = key.split('/');
    if (list === 'debts' && part) (parts[id] ??= {})[part] = at;
  }
  const records = new Map();
  const add = (key, body) => records.set(key, canonical(JSON.parse(JSON.stringify({ schema: SCHEMA, key, ...body }))));
  for (const list of LISTS) {
    for (const item of data[list]) {
      const key = `${list}/${item.id}`;
      add(key, { at: Math.max(0, changes[key] ?? 0), item, ...(list === 'debts' && parts[item.id] ? { parts: parts[item.id] } : {}) });
    }
  }
  for (const [key, at] of Object.entries(changes)) {
    const [list, ...id] = key.split('/');
    if (at < 0 && !records.has(key) && !(list === 'debts' && id.length > 1)) add(key, { at, item: null });
  }
  return records;
}

export function fromRecords(texts) {
  const data = Object.fromEntries(LISTS.map((list) => [list, []]));
  const changes = {};
  for (const text of texts) {
    const { schema, key, at, item, parts } = JSON.parse(text);
    if (schema > SCHEMA) throw new DataError('на другом устройстве приложение новее. Обновите его здесь');
    const list = key.slice(0, key.indexOf('/'));
    if (!LISTS.includes(list)) continue;
    if (at) changes[key] = at;
    if (item) data[list].push(item);
    for (const [part, when] of Object.entries(parts ?? {})) changes[`${key}/${part}`] = when;
  }
  return { data, changes };
}

// Сначала то, на что ссылаются; удаляем в обратном порядке: чужое устройство не увидит операцию без счёта
const order = (key, text) => (FIRST.includes(key.split('/')[0]) ? (text.includes('"item":null') ? 3 : 0) : 1);

export function createCloud({ win, local, store, now = () => Date.now() }) {
  const read = () => {
    try { return JSON.parse(local.getItem(CLOUD_KEY)); } catch { return null; }
  };
  const write = (state) => {
    try { local.setItem(CLOUD_KEY, JSON.stringify(state)); } catch { throw new DataError('на устройстве не хватает места для синхронизации'); }
  };
  let active = null; // состояние, с которым идёт обмен; null — отключили
  const save = (state) => {
    if (active !== state) throw new DataError('синхронизацию отключили');
    write(state);
  };
  let keys = null; // { code, ... }
  const keysOf = async (code) => {
    if (keys?.code !== code) keys = { code, ...(await keysFrom(code)) };
    return keys;
  };

  async function post({ url, code }, path, body = {}) {
    const { space, auth } = await keysOf(code);
    let response;
    try {
      response = await win.fetch(url + path, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ space, auth, ...body }),
        credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      throw Object.assign(new DataError('сервер не ответил. Проверьте интернет и адрес'), { again: true });
    }
    const answer = await response.json().catch(() => ({}));
    if (response.ok) return answer;
    if (LOST[answer.error]) throw Object.assign(new DataError(LOST[answer.error]), { lost: true });
    // Сервер, который умеет только напоминания, ждёт в любом запросе номер устройства
    if (response.status === 400 && answer.error === 'device') throw new DataError('на сервере старая версия, она умеет только уведомления. Его нужно обновить из WINTER ARC');
    throw Object.assign(new DataError(`сервер ответил ошибкой ${response.status}`), { epoch: answer.error === 'epoch', again: response.status >= 500 });
  }

  async function pull(state, since) {
    const { open } = await keysOf(state.code);
    const got = new Map(); // ключ → [ревизия, текст]
    let page;
    let rev = since;
    do {
      page = await post(state, '/s/pull', { since: rev });
      if (state.epoch && page.epoch !== state.epoch) return { epoch: page.epoch, reset: true };
      for (const r of page.records) {
        let text;
        try { text = await open(r.rid, r.blob); } catch { throw new DataError('запись на сервере повреждена'); }
        got.set(JSON.parse(text).key, [r.rev, text]);
      }
      rev = page.rev;
    } while (page.more);
    return { got, rev, epoch: page.epoch };
  }

  // Один обмен. join — первое подключение к чужим данным
  async function exchange(state, join) {
    let changed = false;
    let whole = !state.rev;
    for (let round = 0; round < ROUNDS; round++) {
      // Локально пропало то, что было на сервере: берём всё заново
      const mine = toRecords(store);
      if (Object.keys(state.recs).some((key) => !mine.has(key))) whole = true;
      let answer = await pull(state, whole ? 0 : state.rev);
      if (answer.reset) {
        Object.assign(state, { epoch: answer.epoch, rev: 0, recs: {} });
        answer = await pull(state, 0);
        whole = true;
      }
      if (whole) state.recs = {};
      const absorb = async () => {
        const theirs = fromRecords([...answer.got.values()].map(([, text]) => text));
        if (await store.absorb(theirs, { join })) changed = true;
      };
      if (answer.got.size) {
        try {
          await absorb();
        } catch (e) {
          if (whole || !(e instanceof DataError)) throw e;
          answer = await pull(state, 0); // пришла только часть связанных записей
          state.recs = {};
          await absorb();
        }
      }
      for (const [key, [rev, text]] of answer.got) state.recs[key] = [rev, print(text)];
      Object.assign(state, { rev: answer.rev, epoch: answer.epoch });
      save(state);
      join = false;
      whole = false;
      if (await push(state)) return changed;
    }
    throw new DataError('другое устройство тоже сохраняет. Повторю чуть позже');
  }

  // Отправляет изменённое. false — на сервере успело появиться новое, нужен ещё один обмен
  async function push(state) {
    const { rid, seal } = await keysOf(state.code);
    const list = [...toRecords(store)].filter(([key, text]) => state.recs[key]?.[1] !== print(text));
    list.sort(([a, x], [b, y]) => order(a, x) - order(b, y));
    if (list.some(([, text]) => text.length > LIMIT)) throw new DataError('одна из записей слишком большая');
    let clean = true;
    let size = state.size ?? BIG;
    for (let i = 0; i < list.length;) {
      const part = list.slice(i, i + size);
      const byRid = new Map();
      const records = [];
      for (const [key, text] of part) {
        const id = await rid(key);
        byRid.set(id, [key, text]);
        records.push({ rid: id, base: state.recs[key]?.[0] ?? 0, blob: await seal(id, text) });
      }
      let answer;
      try {
        answer = await post(state, '/s/push', { epoch: state.epoch, records });
      } catch (e) {
        if (e.epoch) return false;
        if (!e.again || size <= SMALL || part.length <= SMALL || win.navigator?.onLine === false) throw e;
        size = Math.max(SMALL, Math.floor(size / 3));
        state.size = size;
        continue;
      }
      for (const { rid: id, rev } of answer.applied) {
        const [key, text] = byRid.get(id);
        state.recs[key] = [rev, print(text)];
      }
      if (answer.conflicts.length) clean = false;
      save(state);
      i += part.length;
    }
    return clean;
  }

  let working = false;
  let seen = null; // данные, которые уже отправлены
  let tried = 0;
  // Две открытые вкладки не должны обмениваться одновременно
  const alone = (task) => (win.navigator?.locks ? win.navigator.locks.request('iron-budget-cloud', { ifAvailable: true }, (lock) => (lock ? task() : false)) : task());

  async function start(url, code, create) {
    const state = { url: serverAddress(url), code, epoch: 0, rev: 0, recs: {}, at: 0, error: '' };
    const { epoch } = await post(state, '/s/open', create ? { create: true } : {});
    state.epoch = epoch;
    active = state;
    working = true;
    try {
      await exchange(state, !create);
    } catch (e) {
      // Подключение состоялось, если часть уже отправлена: продолжит само
      if (!create || e.lost) { local.removeItem(CLOUD_KEY); throw e; }
      write({ ...state, error: e instanceof DataError ? e.message : 'неизвестная ошибка' });
      return;
    } finally {
      working = false;
    }
    seen = store.data;
    write({ ...state, at: now(), error: '' });
  }

  return {
    get on() { return Boolean(read()); },
    get code() { return read()?.code ?? ''; },
    get url() { return read()?.url ?? ''; },
    get at() { return read()?.at ?? 0; },
    get error() { return read()?.error ?? ''; },
    create: (url) => start(url, newCode(), true),
    join: (url, code) => start(url, parseCode(code), false),
    off() { local.removeItem(CLOUD_KEY); active = null; },
    async wipe() {
      await post(read(), '/s/delete');
      this.off();
    },
    // Обменяться, если пора. Возвращает true, если данные на устройстве изменились
    async step(force = false) {
      const state = read();
      if (!state || working || state.lost) return false;
      if (!force && store.data === seen && now() - tried < EVERY) return false;
      if (!force && state.error && now() - tried < EVERY / 2) return false;
      working = true;
      active = state;
      tried = now();
      try {
        return await alone(async () => {
          const before = store.data;
          const changed = await exchange(state, false);
          seen = changed || store.data === before ? store.data : before;
          save(Object.assign(state, { at: now(), error: '' }));
          return changed;
        });
      } catch (e) {
        if (active === state) write({ ...state, error: e instanceof DataError ? e.message : 'неизвестная ошибка', ...(e.lost ? { lost: true } : {}) });
        return false;
      } finally {
        working = false;
      }
    },
  };
}
