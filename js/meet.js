// Первая встреча двух устройств. Стартовые счета и категории на всех устройствах имеют
// одинаковые номера, поэтому до первого обмена одинаковый номер ещё не значит «та же запись»,
// а пустая настройка нового устройства не должна затирать настоящие остатки и лимиты.
import { emptyData, fits } from './data.js';
import { canonical, print, same } from './canonical.js';
import { plansWith, usedBy } from './edit.js';
import { SAVE, TEMPLATE } from './settings.js';

const STANDARD = ['accounts', 'categories'];
const plain = (name) => name.trim().toLowerCase().replaceAll('ё', 'е');
const names = Object.fromEntries(STANDARD.map((list) => [list, new Set([...emptyData()[list].map((x) => plain(x.name)), 'карта monobank'])]));
const used = (data, id) => usedBy(data, id) + plansWith(data, id) > 0;
const fromBank = (id) => id.startsWith('mono:'); // у банка номера одинаковы на всех устройствах

// Уже обменивались: есть общая правка (с точностью до миллисекунды) или общая запись
export function met(a, b) {
  if (Object.entries(a.changes).some(([key, at]) => !key.startsWith('operations/mono:') && b.changes[key] === at)) return true;
  const standard = emptyData();
  return ['operations', 'goals', 'payments', 'debts', ...STANDARD].some((list) => {
    const ids = new Set(a.data[list].map((x) => x.id));
    return b.data[list].some((x) => ids.has(x.id) && !fromBank(x.id) && !standard[list].some((s) => s.id === x.id));
  });
}

// Записал ли человек сюда что-то своё
const blank = (list, data, x) => !used(data, x.id) && !x.archived && !x.icon && !x.color
  && names[list].has(plain(x.name)) && (list === 'accounts' ? !x.start : x.limit === null);

// Готовит обе стороны к обычному объединению. joining — подключаемся к серверу: спорное решает он
export function introduce(mine, theirs, joining) {
  const [a, b] = [mine, theirs].map(({ data, changes }) => ({ data: { ...data }, changes: { ...changes } }));
  const find = (side, list, id) => side.data[list].find((x) => x.id === id);
  const last = (key) => Math.max(Math.abs(a.changes[key] ?? 0), Math.abs(b.changes[key] ?? 0));
  const later = (key, x, y) => {
    const [tx, ty] = [a.changes[key] ?? 0, b.changes[key] ?? 0];
    return tx === ty ? canonical(x) >= canonical(y) : tx > ty;
  };
  function settle(list, item) {
    const key = `${list}/${item.id}`;
    const at = last(key) + 1;
    for (const side of [a, b]) {
      if (find(side, list, item.id)) side.data[list] = side.data[list].map((x) => (x.id === item.id ? item : x));
      else side.data[list] = [...side.data[list], item];
      side.changes[key] = at;
    }
  }

  for (const list of STANDARD) {
    for (const { id } of emptyData()[list]) {
      const key = `${list}/${id}`;
      const [x, y] = [find(a, list, id), find(b, list, id)];
      if (x && y) {
        if (same(x, y)) continue;
        const [bx, by] = [blank(list, a.data, x), blank(list, b.data, y)];
        const xFirst = joining ? false : later(key, x, y);
        const [first, second] = xFirst ? [x, y] : [y, x];
        if (plain(x.name) === plain(y.name) && x.currency === y.currency && x.type === y.type) {
          settle(list, list === 'accounts' ? { ...first, start: first.start || second.start } : { ...first, limit: first.limit ?? second.limit });
        } else if (bx !== by) settle(list, bx ? y : x);
        else if (bx) settle(list, first);
        else move(list, xFirst ? b : a, xFirst ? a : b, id, last(key) + 1);
      } else if (x || y) {
        // Удалили у себя ненужное стартовое — это не про чужой счёт с деньгами
        const [side, item] = x ? [a, x] : [b, y];
        if (!blank(list, side.data, item)) settle(list, item);
      }
    }
  }
  // Стартовый набор функций не должен ничего выключить там, где приложением уже пользуются
  const starts = (side) => Boolean(find(side, 'settings', 'features')?.value.start);
  const lived = (side) => !starts(side) && (Boolean(find(side, 'settings', 'features')) || ['operations', 'goals', 'payments', 'debts'].some((list) => side.data[list].length));
  for (const [side, other] of [[a, b], [b, a]]) {
    if (!starts(side) || !lived(other)) continue;
    settle('settings', find(other, 'settings', 'features') ?? { id: 'features', value: { off: [] } });
    // Основной счёт из первой настройки — тоже лишь начальный выбор
    if (!find(other, 'settings', 'main')) {
      side.data.settings = side.data.settings.filter((s) => s.id !== 'main');
      delete side.changes['settings/main'];
    }
  }
  for (const y of b.data.settings) {
    const x = find(a, 'settings', y.id);
    if (!x || same(x, y)) continue;
    const features = y.id === 'features';
    if (features && !x.value.off?.length) settle('settings', y);
    else if (features && !y.value.off?.length) settle('settings', x);
    else if (joining) settle('settings', y);
  }
  return [a, b];
}

// Даёт записи с одной стороны новый номер вместе со всем, что на неё ссылается
function move(list, side, other, id, at) {
  const item = side.data[list].find((x) => x.id === id);
  const newId = `${id}-${print(canonical(item))}`;
  const { [`${list}/${id}`]: was, ...changes } = side.changes;
  side.changes = { ...changes, [`${list}/${newId}`]: Math.abs(was ?? 0) || 1 };
  other.changes[`${list}/${id}`] = at;
  side.data[list] = side.data[list].map((x) => (x === item ? { ...x, id: newId } : x));
  const fields = list === 'accounts' ? ['accountId', 'toAccountId'] : ['categoryId', 'refund'];
  const refers = (x) => fields.some((f) => x[f] === id);
  const point = (x) => ({ ...x, ...Object.fromEntries(fields.filter((f) => x[f] === id).map((f) => [f, newId])) });
  const touch = (key) => { side.changes[key] = Math.abs(side.changes[key] ?? 0) + 1; };
  for (const name of ['operations', 'goals', 'payments']) {
    const theirs = new Set(other.data[name].map((x) => x.id));
    side.data[name] = side.data[name].flatMap((x) => {
      if (!refers(x)) return [x];
      const key = `${name}/${x.id}`;
      if (theirs.has(x.id)) { delete side.changes[key]; return []; } // та же операция банка уже есть там
      touch(key);
      return [point(x)];
    });
  }
  if (list === 'accounts') {
    side.data.categories = side.data.categories.map((c) => {
      if (c.intoId !== id) return c;
      touch(`categories/${c.id}`);
      return { ...c, intoId: newId };
    });
  }
  side.data.settings = side.data.settings.map((s) => {
    if (list === 'accounts' && s.id === 'cushion' && s.value.accounts.includes(id)) {
      touch(`settings/${s.id}`);
      return { ...s, value: { ...s.value, accounts: s.value.accounts.map((x) => (x === id ? newId : x)) } };
    }
    if (!(s.id.startsWith(TEMPLATE) || [SAVE, 'main'].includes(s.id)) || !refers(s.value)) return s;
    touch(`settings/${s.id}`);
    return { ...s, value: point(s.value) };
  });
}

// Валюту счёта сменили, а на другом устройстве по нему уже есть записи: возвращаем подходящую,
// иначе объединённые данные не пройдут проверку и обмен остановится целиком
export function repairCurrencies(data, changes, sides) {
  data.accounts = data.accounts.map((account) => {
    const suits = (a) => data.operations.every((o) => (o.accountId !== a.id || fits(a, o.currency))
        && (o.toAccountId !== a.id || a.currency === 'UAH' || a.currency === o.currency || o.toAmount !== undefined))
      && data.payments.every((p) => p.accountId !== a.id || fits(a, p.currency));
    if (suits(account)) return account;
    const old = sides.map((s) => s.data.accounts.find((x) => x.id === account.id)).find((x) => x && suits(x));
    const key = `accounts/${account.id}`;
    changes[key] = Math.abs(changes[key] ?? 0) + 1;
    return old ?? { ...account, currency: 'UAH' };
  });
}
