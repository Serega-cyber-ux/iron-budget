// Правила форм: черновик (то, что введено) → проверенная запись.
import { addDays, isDate } from './dates.js';
import { CURRENCIES, calc, fromBase, moneyInput, parseMoney, parseRate, rateInput, scaled, toBase } from './money.js';
import { fits } from './data.js';
import { rateOf } from './stats.js';
import { SAVE, TEMPLATE, mainAccount, putSetting, setting } from './settings.js';
import { isOn } from './features.js';
import { intoInvest } from './invest.js';

// at — поле, возле которого показать ошибку
export class FormError extends Error {
  constructor(message, at = '') { super(message); this.at = at; }
}

export const need = (ok, message, at) => {
  if (!ok) throw new FormError(message, at);
};
const usable = (list, keep) => list.filter((x) => !x.archived || x.id === keep);

// Сумма больше нуля
export function positive(text, what = 'сумму', at = '') {
  const value = calc(text);
  need(value !== undefined, `Укажите ${what}.`, at);
  need(value !== null && value > 0, 'Сумма должна быть больше нуля, например 125 или 125,50.', at);
  return value;
}

// Что можно выбрать: скрытое — только если уже выбрано в этой записи
export const accountChoices = (data, keep) => usable(data.accounts, keep);
export const categoryChoices = (data, type, keep) => usable(data.categories, keep).filter((c) => c.type === type);

// Чем пользуются чаще — первым. Кто расставил категории сам, видит свой порядок
const RECENT = 90;
const HABIT = 10; // пока записей меньше, привычки ещё нет
export function frequentFirst(data, list, type, today) {
  if (setting(data, 'order')[type]?.length) return list;
  const from = addDays(today, -RECENT);
  const used = new Map();
  for (const o of data.operations) if (o.type === type && !o.debt && o.date >= from && o.date <= today) used.set(o.categoryId, (used.get(o.categoryId) ?? 0) + 1);
  if ([...used.values()].reduce((a, b) => a + b, 0) < HABIT) return list;
  return [...list].sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0));
}

export function operationDraft(data, operation, today) {
  if (operation) {
    const { refund, ...rest } = operation;
    return {
      ...rest,
      amount: operation.amount ? moneyInput(operation.amount) : '',
      base: operation.base ? moneyInput(operation.base) : '',
      toAccountId: operation.toAccountId ?? '',
      // Возврат в форме — отдельный вид с категорией расхода
      ...(refund ? { type: 'refund' } : {}),
      categoryId: refund ?? operation.categoryId ?? '',
      toAmount: operation.toAmount ? moneyInput(operation.toAmount) : '',
      baseAuto: true,
      toAuto: true,
    };
  }
  // Счёт — основной, а если он не выбран — как в последней записи
  const open = accountChoices(data);
  const last = mainAccount(data) ?? open.find((a) => a.id === data.operations.at(-1)?.accountId) ?? open[0];
  return { type: 'expense', date: today, amount: '', base: '', currency: last?.currency ?? 'UAH', accountId: last?.id ?? '', toAccountId: '', categoryId: '', note: '',
    toAmount: '', baseAuto: true, toAuto: true };
}

export const accountOf = (data, id) => data.accounts.find((a) => a.id === id);
export const currencyOf = (item) => item?.currency ?? 'UAH';

// Предлагать ли выбор валюты: только тем, кто ею пользуется
export const usesCurrency = (data, item) => currencyOf(item) !== 'UAH' || (isOn(data, 'currency')
  && (data.accounts.some((a) => a.currency !== 'UAH') || Boolean(rateOf(data, 'USD') || rateOf(data, 'EUR'))));

// Валюта счёта зачисления, если сумму прихода нужно указать отдельно
export function arrivesIn(data, draft) {
  const currency = draft.type === 'transfer' ? accountOf(data, draft.toAccountId)?.currency : undefined;
  return currency && currency !== 'UAH' && currency !== draft.currency ? currency : null;
}

// Пересчёт по курсу, пока человек не вписал свою сумму. У старой записи —
// по её собственному курсу, а не по сегодняшнему.
export function autofill(data, draft, original) {
  const amount = calc(draft.amount);
  const known = original?.amount && original.currency === draft.currency ? original : null;
  const show = (value) => (value ? moneyInput(value) : '');
  if (draft.currency !== 'UAH' && draft.baseAuto) {
    const rate = rateOf(data, draft.currency);
    if (!(amount > 0)) draft.base = '';
    else if (known) draft.base = show(scaled(amount, known.base, known.amount));
    else draft.base = show(rate && toBase(amount, rate));
  }
  const target = arrivesIn(data, draft);
  if (target && draft.toAuto) {
    const base = draft.currency === 'UAH' ? amount : parseMoney(draft.base);
    const rate = rateOf(data, target);
    if (known?.toAmount && known.toAccountId === draft.toAccountId) draft.toAmount = amount > 0 ? show(scaled(amount, known.toAmount, known.amount)) : '';
    else draft.toAmount = base > 0 && rate ? show(fromBase(base, rate)) : '';
  }
}

export const noRate = (currency) => `Курс ${CURRENCIES[currency]} не задан, поэтому впишите сумму в гривне сами.`;

// Возврат хранится как поступление, поэтому источник дохода ему тоже нужен — на экране его не видно
export function refundSource(data, original) {
  const list = data.categories.filter((c) => c.type === 'income');
  const income = (original?.refund && list.find((c) => c.id === original.categoryId)) || list.find((c) => /^(друг|проч|разн|інш)/i.test(c.name)) || list[0];
  need(income, 'Сначала добавьте источник дохода в «Категориях»: без него возврат записать нельзя.', 'categoryId');
  return income;
}

export function buildOperation(data, draft, original, id) {
  // У записи «без суммы» сумму можно пока не указывать
  const amountOf = (text, was, what, at) => (original && was === 0 && !text.trim() ? 0 : positive(text, what, at));
  const amount = amountOf(draft.amount, original?.amount, 'сумму', 'amount');
  need(draft.currency === 'UAH' || draft.base.trim() || original?.base === 0 || rateOf(data, draft.currency), noRate(draft.currency), 'base');
  const base = draft.currency === 'UAH' ? amount : amountOf(draft.base, original?.base, 'сумму в гривне', 'base');
  need(isDate(draft.date), 'Укажите дату.', 'date');
  need(accountChoices(data, original?.accountId).some((a) => a.id === draft.accountId), 'Выберите счёт.', 'accountId');
  need(fits(accountOf(data, draft.accountId), draft.currency), 'Валюта операции не совпадает с валютой счёта.', 'accountId');
  const transfer = draft.type === 'transfer';
  const back = draft.type === 'refund';
  if (transfer) {
    need(data.accounts.some((a) => a.id === draft.toAccountId), 'Выберите, на какой счёт перевести.', 'toAccountId');
    need(draft.toAccountId !== draft.accountId, 'Выберите два разных счёта.', 'toAccountId');
  } else {
    need(data.categories.some((c) => c.id === draft.categoryId && c.type === (back ? 'expense' : draft.type)), 'Выберите категорию.', 'categoryId');
  }
  const income = back ? refundSource(data, original) : null;
  const { toAmount: was, refund, ...rest } = original ?? {};
  const arrived = arrivesIn(data, draft) ? { toAmount: amountOf(draft.toAmount, was, 'сколько пришло на счёт', 'toAmount') } : {};
  return intoInvest(data, {
    ...rest,
    ...arrived,
    id: original?.id ?? id,
    type: back ? 'income' : draft.type,
    date: draft.date,
    amount,
    currency: draft.currency,
    base,
    accountId: draft.accountId,
    toAccountId: transfer ? draft.toAccountId : null,
    categoryId: transfer ? null : back ? income.id : draft.categoryId,
    note: draft.note.trim(),
    ...(back ? { refund: draft.categoryId } : {}),
  });
}

function nameOf(draft, others) {
  const name = draft.name.trim();
  need(name, 'Укажите название.');
  need(!others.some((x) => x.name.toLowerCase() === name.toLowerCase()), 'Такое название уже есть.');
  return name;
}

// Значок и цвет: пусто — подбирается по названию
const signDraft = (item) => ({ icon: item?.icon ?? '', color: item?.color ?? '' });
// В записи, где их не было и не выбрали, ничего не добавляем
const signOf = (draft, original) => Object.fromEntries(['icon', 'color']
  .filter((k) => draft[k] || original?.[k] !== undefined).map((k) => [k, draft[k] ?? '']));

export const accountDraft = (account) => ({
  name: account?.name ?? '',
  start: account?.start ? moneyInput(account.start) : '',
  ...signDraft(account),
  kind: account?.kind ?? '',
  currency: currencyOf(account),
  rate: '',
});

export function buildAccount(data, draft, original, id) {
  const start = parseMoney(draft.start) ?? (draft.start.trim() ? null : 0);
  need(start !== null, 'Остаток — это число, например 1500 или 1500,50.');
  const { kind, gain, ...rest } = original ?? {};
  return {
    archived: false,
    ...rest,
    ...(draft.kind ? { kind: draft.kind, ...(gain === undefined ? {} : { gain }) } : {}),
    currency: original && currencyFixed(data, original.id) ? original.currency : draft.currency,
    id: original?.id ?? id,
    name: nameOf(draft, data.accounts.filter((a) => a.id !== original?.id)),
    start,
    ...signOf(draft, original),
  };
}

export const categoryDraft = (category, type) => ({
  type: category?.type ?? type,
  name: category?.name ?? '',
  limit: category?.limit ? moneyInput(category.limit) : '',
  intoId: category?.intoId ?? '',
  ...signDraft(category),
});

// Валюту счёта нельзя сменить, когда по нему уже что-то записано
export const currencyFixed = (data, id) => usedBy(data, id) + plansWith(data, id) > 0;

// Курс, введённый прямо в форме счёта
export function buildAccountRate(data, account, draft, today) {
  if (account.currency === 'UAH' || rateOf(data, account.currency)) return (x) => x;
  return putSetting('rates', { ...setting(data, 'rates'), [account.currency]: rateFrom(draft.rate, account.currency), at: today });
}

function rateFrom(text, currency, optional = false) {
  const rate = parseRate(text);
  need(rate !== null && (optional || rate), `Укажите курс ${CURRENCIES[currency]} в гривне, например 43,25.`);
  return rate ?? null;
}

const FOREIGN = Object.keys(CURRENCIES).filter((c) => c !== 'UAH');
export const ratesDraft = (data) => ({
  ...Object.fromEntries(FOREIGN.map((c) => [c, rateOf(data, c) ? rateInput(rateOf(data, c)) : ''])),
  daily: setting(data, 'rates').auto !== false,
});
export function buildRates(data, draft, today) {
  const used = new Set(data.accounts.map((a) => a.currency));
  return { ...Object.fromEntries(FOREIGN.map((c) => [c, rateFrom(draft[c], c, !used.has(c))])), at: today, ...(draft.daily === false ? { auto: false } : {}) };
}

function limitOf(text, name) {
  const limit = parseMoney(text) ?? (text.trim() ? null : 0);
  need(limit !== null && limit >= 0, `${name ? `«${name}»: лимит` : 'Лимит'} — это число, например 1500. Пустое поле — без лимита.`);
  return limit || null;
}

// Все лимиты сразу
export const limitCategories = (data) => data.categories.filter((c) => c.type === 'expense' && (!c.archived || c.limit));
export const limitsDraft = (data) => ({
  values: Object.fromEntries(limitCategories(data).map((c) => [c.id, c.limit ? moneyInput(c.limit) : ''])),
});
export function buildLimits(data, draft) {
  return new Map(limitCategories(data).map((c) => [c.id, limitOf(draft.values[c.id] ?? '', c.name)]));
}
export const putLimits = (byId) => (data) => ({
  ...data,
  categories: data.categories.map((c) => (byId.has(c.id) && byId.get(c.id) !== c.limit ? { ...c, limit: byId.get(c.id) } : c)),
});

export function buildCategory(data, draft, original, id) {
  const { intoId, ...rest } = original ?? {};
  return {
    archived: false,
    ...rest,
    ...(draft.intoId ? { intoId: draft.intoId } : {}),
    id: original?.id ?? id,
    type: draft.type,
    name: nameOf(draft, data.categories.filter((c) => c.type === draft.type && c.id !== original?.id)),
    limit: limitOf(draft.limit),
    ...signOf(draft, original),
  };
}

export const usedBy = (data, id) => data.operations
  .filter((o) => o.accountId === id || o.toAccountId === id || o.categoryId === id || o.refund === id).length;

// Цели, регулярные платежи и шаблоны, которые ссылаются на счёт или категорию
export const plansWith = (data, id) => [...data.goals, ...data.payments, ...data.settings.filter((s) => s.id.startsWith(TEMPLATE) || s.id === SAVE).map((s) => s.value)]
  .filter((x) => x.accountId === id || x.toAccountId === id || x.categoryId === id).length;

export const put = (list, item) => (data) => ({
  ...data,
  [list]: data[list].some((x) => x.id === item.id)
    ? data[list].map((x) => (x.id === item.id ? item : x))
    : [...data[list], item],
});

export const remove = (list, id) => (data) => ({ ...data, [list]: data[list].filter((x) => x.id !== id) });
