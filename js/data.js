// Формат данных и резервной копии.
//
// data = {
//   accounts:   [{ id, name, currency, start, archived }],  start — остаток до первой операции
//   categories: [{ id, type, name, limit, archived }],      limit — копейки в месяц или null
//   operations: [{ id, type, date, amount, currency, base, accountId, categoryId, toAccountId, note }],
// }
// type — 'expense' | 'income' | 'transfer'; amount — в валюте операции;
// у перевода нет categoryId, у дохода и расхода — toAccountId (там null).
// archived — скрыто из выбора, но старые операции остаются.
// base — та же сумма в гривне на момент записи, все отчёты считаются по ней.
// Сумма 0 — «без суммы»: запись есть, а сколько — ещё не указано.
//
// При изменении формата: увеличить SCHEMA и добавить шаг в MIGRATIONS,
// чтобы старые копии продолжали открываться.
import { CURRENCIES } from './money.js';
import { isDate } from './dates.js';

export const SCHEMA = 2;
const MIGRATIONS = {
  // 2: переводы между счетами, начальный остаток, скрытые счета и категории
  1: (data) => {
    validateLists(data);
    return {
      ...data,
      accounts: data.accounts.map((a) => ({ ...a, start: 0, archived: false })),
      categories: data.categories.map((c) => ({ ...c, archived: false })),
      operations: data.operations.map((o) => ({ ...o, toAccountId: null })),
    };
  },
};
export const LISTS = ['accounts', 'categories', 'operations'];
const TYPES = ['expense', 'income'];

const DEFAULT_EXPENSES = ['Еда', 'Транспорт', 'Дом', 'Связь', 'Здоровье', 'Одежда', 'Учёба', 'Спорт', 'Развлечения', 'Подписки', 'Подарки', 'Другое'];
const DEFAULT_INCOMES = ['Зарплата', 'Подработка', 'Родные', 'Подарки', 'Продажа', 'Другое'];

export class DataError extends Error {}

export function emptyData() {
  const make = (type, prefix) => (name, i) => ({ id: `${prefix}${i + 1}`, type, name, limit: null, archived: false });
  return {
    accounts: ['Наличные', 'Карта', 'Накопления'].map((name, i) => ({ id: `a${i + 1}`, name, currency: 'UAH', start: 0, archived: false })),
    categories: [
      ...DEFAULT_EXPENSES.map(make('expense', 'e')),
      ...DEFAULT_INCOMES.map(make('income', 'i')),
    ],
    operations: [],
  };
}

const isAmount = (n) => Number.isSafeInteger(n) && n >= 0;
const isText = (s) => typeof s === 'string';

function check(ok, message) {
  if (!ok) throw new DataError(message);
}

function validateLists(data) {
  check(data && typeof data === 'object', 'нет данных');
  for (const list of LISTS) check(Array.isArray(data[list]), `нет списка «${list}»`);
}

function index(list, what) {
  const byId = new Map();
  for (const item of list) {
    check(item && isText(item.id) && item.id, `${what}: запись без номера`);
    check(!byId.has(item.id), `${what}: номер ${item.id} повторяется`);
    byId.set(item.id, item);
  }
  return byId;
}

// Проверяет всё целиком: частично испорченные данные не принимаются.
export function validateData(data) {
  validateLists(data);
  const accounts = index(data.accounts, 'Счета');
  const categories = index(data.categories, 'Категории');
  const operations = index(data.operations, 'Операции');
  for (const a of accounts.values()) {
    check(isText(a.name) && a.name && Object.hasOwn(CURRENCIES, a.currency)
      && Number.isSafeInteger(a.start) && typeof a.archived === 'boolean', `Счета: ошибка в записи ${a.id}`);
  }
  for (const c of categories.values()) {
    check(isText(c.name) && c.name && TYPES.includes(c.type) && (c.limit === null || isAmount(c.limit))
      && typeof c.archived === 'boolean', `Категории: ошибка в записи ${c.id}`);
  }
  for (const o of operations.values()) {
    const where = `Операции, запись ${o.id}`;
    check(o.type === 'transfer' || TYPES.includes(o.type), `${where}: неизвестный вид`);
    check(isText(o.date) && isDate(o.date), `${where}: неверная дата`);
    check(isAmount(o.amount) && isAmount(o.base) && Object.hasOwn(CURRENCIES, o.currency), `${where}: неверная сумма`);
    check(o.currency !== 'UAH' || o.amount === o.base, `${where}: суммы не совпадают`);
    check(accounts.has(o.accountId), `${where}: нет такого счёта`);
    if (o.type === 'transfer') {
      check(accounts.has(o.toAccountId) && o.toAccountId !== o.accountId, `${where}: неверный счёт зачисления`);
      check(o.categoryId === null, `${where}: у перевода не бывает категории`);
    } else {
      check(categories.get(o.categoryId)?.type === o.type, `${where}: нет такой категории`);
      check(o.toAccountId === null, `${where}: счёт зачисления бывает только у перевода`);
    }
    check(isText(o.note), `${where}: неверный комментарий`);
  }
  return data;
}

export function upgrade(schema, data) {
  check(Number.isInteger(schema) && schema >= 1, 'неизвестный формат');
  check(schema <= SCHEMA, 'файл сохранён в более новой версии приложения — сначала обновите приложение');
  let current = data;
  for (let v = schema; v < SCHEMA; v += 1) current = MIGRATIONS[v](current);
  return validateData(current);
}

export function toBackup(data, now) {
  return JSON.stringify({ app: 'iron-budget', kind: 'backup', schema: SCHEMA, savedAt: now.toISOString(), data }, null, 1);
}

export function fromBackup(text) {
  let file;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new DataError('это не файл резервной копии');
  }
  check(file?.app === 'iron-budget' && file.kind === 'backup', 'это не копия Iron Budget');
  return upgrade(file.schema, file.data);
}
