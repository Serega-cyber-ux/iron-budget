// Формат данных и резервной копии.
//
// data = {
//   accounts:   [{ id, name, currency }],
//   categories: [{ id, type, name, limit }],   limit — копейки в месяц или null
//   operations: [{ id, type, date, amount, currency, base, accountId, categoryId, note }],
// }
// type — 'expense' | 'income'; amount — в валюте операции;
// base — та же сумма в гривне на момент записи, все отчёты считаются по ней.
// Сумма 0 — «без суммы»: запись есть, а сколько — ещё не указано.
//
// При изменении формата: увеличить SCHEMA и добавить шаг в MIGRATIONS,
// чтобы старые копии продолжали открываться.
import { CURRENCIES } from './money.js';
import { isDate } from './dates.js';

export const SCHEMA = 1;
const MIGRATIONS = {}; // { 1: (data) => данные в формате 2 }
const TYPES = ['expense', 'income'];

const DEFAULT_EXPENSES = ['Еда', 'Транспорт', 'Дом', 'Связь', 'Здоровье', 'Одежда', 'Учёба', 'Спорт', 'Развлечения', 'Подписки', 'Подарки', 'Другое'];
const DEFAULT_INCOMES = ['Зарплата', 'Подработка', 'Родные', 'Подарки', 'Продажа', 'Другое'];

export class DataError extends Error {}

export function emptyData() {
  const make = (type, prefix) => (name, i) => ({ id: `${prefix}${i + 1}`, type, name, limit: null });
  return {
    accounts: ['Наличные', 'Карта', 'Накопления'].map((name, i) => ({ id: `a${i + 1}`, name, currency: 'UAH' })),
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

function index(list, what) {
  check(Array.isArray(list), `нет списка «${what}»`);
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
  check(data && typeof data === 'object', 'нет данных');
  const accounts = index(data.accounts, 'Счета');
  const categories = index(data.categories, 'Категории');
  const operations = index(data.operations, 'Операции');
  for (const a of accounts.values()) {
    check(isText(a.name) && a.name && Object.hasOwn(CURRENCIES, a.currency), `Счета: ошибка в записи ${a.id}`);
  }
  for (const c of categories.values()) {
    check(isText(c.name) && c.name && TYPES.includes(c.type) && (c.limit === null || isAmount(c.limit)), `Категории: ошибка в записи ${c.id}`);
  }
  for (const o of operations.values()) {
    const where = `Операции, запись ${o.id}`;
    check(TYPES.includes(o.type), `${where}: неизвестный вид`);
    check(isText(o.date) && isDate(o.date), `${where}: неверная дата`);
    check(isAmount(o.amount) && isAmount(o.base) && Object.hasOwn(CURRENCIES, o.currency), `${where}: неверная сумма`);
    check(o.currency !== 'UAH' || o.amount === o.base, `${where}: суммы не совпадают`);
    check(accounts.has(o.accountId), `${where}: нет такого счёта`);
    check(categories.get(o.categoryId)?.type === o.type, `${where}: нет такой категории`);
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
