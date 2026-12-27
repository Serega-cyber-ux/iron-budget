// Объединение данных двух устройств.
//
// changes = { 'список/номер': время } — когда запись менялась на устройстве;
// отрицательное время — запись удалена. Без отметки — не менялась.
// Побеждает более поздняя правка, а то, чего на другом устройстве просто нет, добавляется.
// Результат не зависит от того, на каком из двух устройств объединяют.
import { LISTS, emptyData } from './data.js';
import { canonical, same } from './canonical.js';
import { introduce, met, repairCurrencies } from './meet.js';

const keyOf = (...path) => path.join('/');

// Отмечает правки: patches — [{ list, id, before, after }]
export function stamp(changes, patches, now) {
  const next = { ...changes };
  const mark = (key, exists) => {
    const at = Math.max(now, Math.abs(next[key] ?? 0) + 1);
    next[key] = exists ? at : -at;
  };
  for (const { list, id, before, after } of patches) {
    mark(keyOf(list, id), after);
    if (list !== 'debts') continue;
    // Возвраты отмечаются по одному: их могли записать на обоих устройствах
    const old = new Map((before?.repaid ?? []).map((r) => [r.id, r]));
    const left = new Map((after?.repaid ?? []).map((r) => [r.id, r]));
    for (const part of new Set([...old.keys(), ...left.keys()])) {
      if (old.get(part) !== left.get(part)) mark(keyOf(list, id, part), left.has(part));
    }
  }
  return next;
}

// drop — с какой стороны не брать нетронутые стандартные счета и категории
// Обе — при обмене файлом, только mine — при подключении к серверу, ни одной — уже подключены
export function merge(mine, theirs, drop = { mine: true, theirs: true }) {
  if (drop.mine && !met(mine, theirs)) [mine, theirs] = introduce(mine, theirs, !drop.theirs);
  const changes = {};
  const when = (side, key) => side.changes[key] ?? 0;

  function mergeItems(prefix, a, b, combine = (x) => x, skip = () => false) {
    const left = new Map(a.map((x) => [x.id, x]));
    const right = new Map(b.map((x) => [x.id, x]));
    const result = [];
    for (const id of new Set([...left.keys(), ...right.keys()])) {
      const key = keyOf(prefix, id);
      const [x, y] = [left.get(id), right.get(id)];
      const [tx, ty] = [when(mine, key), when(theirs, key)];
      const at = Math.max(Math.abs(tx), Math.abs(ty));
      let item;
      if (x && y) {
        const first = tx === ty ? canonical(x) >= canonical(y) : tx > ty;
        item = combine(first ? x : y, x, y);
      } else {
        const there = x ? tx : ty;
        const gone = x ? ty : tx;
        item = gone < 0 && -gone >= there ? undefined : x ?? y;
        if (item && drop[x ? 'mine' : 'theirs'] && skip(item)) continue;
      }
      if (item) result.push(item);
      if (at) changes[key] = item ? at : -at;
    }
    // Удалённое с обеих сторон остаётся отмеченным: есть и третьи устройства
    for (const side of [mine, theirs]) {
      for (const [key, at] of Object.entries(side.changes)) {
        const id = key.slice(prefix.length + 1);
        if (at < 0 && key.startsWith(`${prefix}/`) && !id.includes('/') && !left.has(id) && !right.has(id)) {
          changes[key] = Math.min(changes[key] ?? 0, at);
        }
      }
    }
    return result;
  }

  // Нетронутые стандартные счета и категории не примешиваются к своим
  const standard = emptyData();
  const used = new Set([mine, theirs].flatMap(({ data }) => [...data.operations, ...data.goals, ...data.payments]
    .flatMap((o) => [o.accountId, o.toAccountId, o.categoryId])));
  const untouched = (list) => (item) => !used.has(item.id) && standard[list].some((s) => same(s, item));

  const debt = (winner, x, y) => {
    const repaid = mergeItems(keyOf('debts', winner.id), x.repaid, y.repaid)
      .sort((p, q) => (p.date + p.id < q.date + q.id ? -1 : 1));
    const fits = repaid.reduce((s, r) => s + r.amount, 0) <= winner.amount;
    return fits ? { ...winner, repaid } : winner;
  };

  const data = { ...theirs.data, ...mine.data };
  for (const list of LISTS) {
    data[list] = mergeItems(list, mine.data[list], theirs.data[list],
      list === 'debts' ? debt : undefined, list === 'accounts' || list === 'categories' ? untouched(list) : undefined);
  }

  // Счёт или категорию удалили здесь, а там ими уже пользуются — возвращаем
  const needed = new Set([...data.operations, ...data.goals, ...data.payments].flatMap((o) => [o.accountId, o.toAccountId, o.categoryId]));
  for (const list of ['accounts', 'categories']) {
    const has = new Set(data[list].map((x) => x.id));
    for (const item of [...mine.data[list], ...theirs.data[list]]) {
      if (!needed.has(item.id) || has.has(item.id)) continue;
      has.add(item.id);
      data[list].push(item);
      changes[keyOf(list, item.id)] = Math.abs(changes[keyOf(list, item.id)] ?? 0) + 1;
    }
  }
  repairCurrencies(data, changes, [mine, theirs]);
  return { data, changes };
}

// Что изменится в данных
export function difference(before, after) {
  const count = { added: 0, changed: 0, removed: 0 };
  for (const list of LISTS) {
    const old = new Map(before[list].map((x) => [x.id, x]));
    for (const x of after[list]) {
      if (!old.has(x.id)) count.added += 1;
      else if (!same(old.get(x.id), x)) count.changed += 1;
      old.delete(x.id);
    }
    count.removed += old.size;
  }
  return count;
}
