// Формат данных и резервной копии.
//
// data = {
//   accounts:   [{ id, name, currency, start, archived }],  start — остаток до первой операции
//   categories: [{ id, type, name, limit, archived }],      limit — копейки в месяц или null
//   operations: [{ id, type, date, amount, currency, base, accountId, categoryId, toAccountId, note }],
//   goals:      [{ id, name, target, saved, accountId, date }],  accountId — копим на счёте, тогда saved не нужен
//   payments:   [{ id, type, name, amount, accountId, categoryId, every, next, day, archived, times? }], times — сколько раз осталось,
//   debts:      [{ id, direction, name, amount, date, note, repaid: [{ id, date, amount }] }],
//   settings:   [{ id, value }],  см. settings.js
// }
// У счёта и категории могут быть icon (номер из icons.js) и color; без них значок подбирается по названию.
// every — 'once' | 'week' | 'month' | 'year'; once — разовая трата, после записи уходит из списка; next — следующий срок; day — число месяца;
// direction — 'owe' (я должен) | 'owed' (мне должны); date у цели и долга может быть null.
// type — 'expense' | 'income' | 'transfer'; amount — в валюте операции;
// у перевода нет categoryId, у дохода и расхода — toAccountId (там null).
// archived — скрыто из выбора, но старые операции остаются.
// Счёт в валюте: остаток в этой валюте, и операции по нему — тоже в ней.
// По гривневому счёту операция может быть в валюте, тогда со счёта уходит base.
// toAmount — только у перевода на счёт в другой валюте: сколько пришло в его валюте.
// debt у операции — номер долга: деньги дали, взяли или вернули; в доходы и расходы не входит.
// operationId у долга — запись о том, как деньги ушли со счёта или пришли. Оба поля могут отсутствовать.
// split у операции — общий номер частей одного чека, разделённого по категориям.
// plan: true у операции — записана из платежа, поэтому в сумму на день уже была заложена.
// currency у цели, платежа и долга может не быть, тогда это гривна;
// цель, привязанная к счёту, считается в валюте счёта.
// kind: 'invest' у счёта — вложения; gain — насколько они подорожали. intoId у категории —
// счёт вложений, на который её траты записываются переводом (см. invest.js).
// base — та же сумма в гривне на момент записи, все отчёты считаются по ней.
// Сумма 0 — «без суммы»: запись есть, а сколько — ещё не указано.
//
// При изменении формата: увеличить SCHEMA и добавить шаг в MIGRATIONS,
// чтобы старые копии продолжали открываться.
import { CURRENCIES } from './money.js';
import { isDate } from './dates.js';
import { isSetting } from './settings.js';

export const SCHEMA = 5;
const FIRST_LISTS = ['accounts', 'categories', 'operations'];
export const LISTS = [...FIRST_LISTS, 'goals', 'payments', 'debts', 'settings'];
export const PERIODS = { once: 'один раз', week: 'каждую неделю', month: 'каждый месяц', year: 'каждый год' };
const MIGRATIONS = {
  // 2: переводы между счетами, начальный остаток, скрытые счета и категории
  1: (data) => {
    validateLists(data, FIRST_LISTS);
    return {
      ...data,
      accounts: data.accounts.map((a) => ({ ...a, start: 0, archived: false })),
      categories: data.categories.map((c) => ({ ...c, archived: false })),
      operations: data.operations.map((o) => ({ ...o, toAccountId: null })),
    };
  },
  // 3: цели, регулярные платежи, долги
  2: (data) => ({ ...data, goals: [], payments: [], debts: [] }),
  // 4: настройки и счета в валюте. Раньше все счета считались в гривне, так и остаётся
  3: (data) => {
    validateLists(data, ['accounts']);
    return { ...data, settings: [], accounts: data.accounts.map((a) => (a?.currency === 'UAH' ? a : { ...a, currency: 'UAH' })) };
  },
  // 5: разовые платежи; прежние записи не меняются
  4: (data) => data,
};
// Пятый формат нужен только разовым платежам. Без них пишем прежний: копию откроет
// и старая версия, а записи на сервере не придётся отправлять заново
export const schemaOf = (payments) => (payments.some((p) => p.every === 'once') ? SCHEMA : 4);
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
    goals: [],
    payments: [],
    debts: [],
    settings: [],
  };
}

const isAmount = (n) => Number.isSafeInteger(n) && n >= 0;
const isText = (s) => typeof s === 'string';
const isLook = ({ icon, color }) => (icon === undefined || isText(icon)) && (color === undefined || /^(#[0-9a-f]{6})?$/i.test(color));
const isCurrency = (c) => c === undefined || Object.hasOwn(CURRENCIES, c);
// Можно ли платить в этой валюте с этого счёта
export const fits = (account, currency = 'UAH') => account.currency === 'UAH' || account.currency === currency;
const isOptionalDate = (d) => d === null || (isText(d) && isDate(d));

function check(ok, message) {
  if (!ok) throw new DataError(message);
}

function validateLists(data, lists = LISTS) {
  check(data && typeof data === 'object', 'нет данных');
  for (const list of lists) check(Array.isArray(data[list]), `нет списка «${list}»`);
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
      && Number.isSafeInteger(a.start) && typeof a.archived === 'boolean' && isLook(a)
      && [undefined, 'invest'].includes(a.kind) && (a.gain === undefined || Number.isSafeInteger(a.gain)), `Счета: ошибка в записи ${a.id}`);
  }
  for (const c of categories.values()) {
    check(isText(c.name) && c.name && TYPES.includes(c.type) && (c.limit === null || isAmount(c.limit))
      && typeof c.archived === 'boolean' && isLook(c) && (c.intoId === undefined || isText(c.intoId)), `Категории: ошибка в записи ${c.id}`);
  }
  for (const o of operations.values()) {
    const where = `Операции, запись ${o.id}`;
    check(o.type === 'transfer' || TYPES.includes(o.type), `${where}: неизвестный вид`);
    check(isText(o.date) && isDate(o.date), `${where}: неверная дата`);
    check(isAmount(o.amount) && isAmount(o.base) && Object.hasOwn(CURRENCIES, o.currency), `${where}: неверная сумма`);
    check(o.currency !== 'UAH' || o.amount === o.base, `${where}: суммы не совпадают`);
    check(accounts.has(o.accountId), `${where}: нет такого счёта`);
    check(fits(accounts.get(o.accountId), o.currency), `${where}: валюта не совпадает с валютой счёта`);
    if (o.type === 'transfer') {
      check(accounts.has(o.toAccountId) && o.toAccountId !== o.accountId, `${where}: неверный счёт зачисления`);
      const target = accounts.get(o.toAccountId).currency;
      check(target === 'UAH' || target === o.currency || isAmount(o.toAmount), `${where}: не указано, сколько пришло на счёт`);
      check(o.categoryId === null, `${where}: у перевода не бывает категории`);
    } else {
      check(categories.get(o.categoryId)?.type === o.type, `${where}: нет такой категории`);
      check(o.toAccountId === null, `${where}: счёт зачисления бывает только у перевода`);
    }
    check(isText(o.note), `${where}: неверный комментарий`);
    check(o.refund === undefined || (o.type === 'income' && categories.get(o.refund)?.type === 'expense'), `${where}: неверный возврат`);
    check(o.split === undefined || isText(o.split), `${where}: неверный номер чека`);
  }
  for (const g of index(data.goals, 'Цели').values()) {
    check(isText(g.name) && g.name && isAmount(g.target) && g.target && isAmount(g.saved)
      && (g.accountId === null || accounts.has(g.accountId)) && isOptionalDate(g.date) && isCurrency(g.currency)
      && (g.log === undefined || (Array.isArray(g.log) && g.log.every((x) => x && isText(x.date) && isDate(x.date) && Number.isSafeInteger(x.amount)))), `Цели: ошибка в записи ${g.id}`);
  }
  for (const p of index(data.payments, 'Платежи').values()) {
    check(isText(p.name) && p.name && isAmount(p.amount) && p.amount && accounts.has(p.accountId)
      && TYPES.includes(p.type) && categories.get(p.categoryId)?.type === p.type
      && Object.hasOwn(PERIODS, p.every) && isText(p.next) && isDate(p.next)
      && (p.times === undefined || (Number.isInteger(p.times) && p.times >= 1 && p.times <= 600))
      && Number.isInteger(p.day) && p.day >= 1 && p.day <= 31 && typeof p.archived === 'boolean'
      && isCurrency(p.currency) && fits(accounts.get(p.accountId), p.currency), `Платежи: ошибка в записи ${p.id}`);
  }
  for (const d of index(data.debts, 'Долги').values()) {
    const where = `Долги: ошибка в записи ${d.id}`;
    check(isText(d.name) && d.name && isAmount(d.amount) && d.amount && isText(d.note)
      && ['owe', 'owed'].includes(d.direction) && isOptionalDate(d.date) && isCurrency(d.currency) && Array.isArray(d.repaid)
      && (d.operationId === undefined || isText(d.operationId)), where);
    const parts = [...index(d.repaid, 'Возвраты').values()];
    check(parts.every((r) => isAmount(r.amount) && isText(r.date) && isDate(r.date)), where);
    check(parts.reduce((s, r) => s + r.amount, 0) <= d.amount, where);
  }
  for (const s of index(data.settings, 'Настройки').values()) check(isSetting(s), `Настройки: ошибка в записи ${s.id}`);
  return data;
}

// Отметки о правках для объединения устройств; испорченные просто пропускаем
export const readChanges = (changes) => Object.fromEntries(Object.entries(changes ?? {}).filter(([, at]) => Number.isSafeInteger(at) && at));

export function upgrade(schema, data) {
  check(Number.isInteger(schema) && schema >= 1, 'неизвестный формат');
  check(schema <= SCHEMA, 'файл сохранён в более новой версии приложения — сначала обновите приложение');
  let current = data;
  for (let v = schema; v < SCHEMA; v += 1) current = MIGRATIONS[v](current);
  return validateData(current);
}

export function toBackup(data, now, changes = {}) {
  return JSON.stringify({ app: 'iron-budget', kind: 'backup', schema: schemaOf(data.payments), savedAt: now.toISOString(), data, changes }, null, 1);
}

export const fromBackup = (text) => readBackup(text).data;

export function readBackup(text) {
  let file;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new DataError('это не файл резервной копии');
  }
  check(file?.app !== 'iron-budget' || file.kind !== 'sync', 'это зашифрованный файл, его открывают в «Ещё» → «Синхронизация»');
  check(file?.app === 'iron-budget' && file.kind === 'backup', 'это не копия Iron Budget');
  return { data: upgrade(file.schema, file.data), changes: readChanges(file.changes) };
}
