// Правила форм: черновик (то, что введено) → проверенная запись.
import { isDate } from './dates.js';
import { moneyInput, parseMoney } from './money.js';

export class FormError extends Error {}

export const need = (ok, message) => {
  if (!ok) throw new FormError(message);
};
const usable = (list, keep) => list.filter((x) => !x.archived || x.id === keep);

// Что можно выбрать: скрытое — только если уже выбрано в этой записи
// Сумма больше нуля
export function positive(text, what = 'сумму') {
  const value = parseMoney(text);
  need(value !== undefined, `Укажите ${what}.`);
  need(value !== null && value > 0, 'Сумма должна быть больше нуля, например 125 или 125,50.');
  return value;
}

export const accountChoices = (data, keep) => usable(data.accounts, keep);
export const categoryChoices = (data, type, keep) => usable(data.categories, keep).filter((c) => c.type === type);

export function operationDraft(data, operation, today) {
  if (operation) {
    return {
      ...operation,
      amount: operation.amount ? moneyInput(operation.amount) : '',
      base: operation.base ? moneyInput(operation.base) : '',
      toAccountId: operation.toAccountId ?? '',
      categoryId: operation.categoryId ?? '',
    };
  }
  // Счёт — как в последней записи
  const open = accountChoices(data);
  const last = open.find((a) => a.id === data.operations.at(-1)?.accountId) ?? open[0];
  return { type: 'expense', date: today, amount: '', base: '', currency: 'UAH', accountId: last?.id ?? '', toAccountId: '', categoryId: '', note: '' };
}

export function buildOperation(data, draft, original, id) {
  // У записи «без суммы» сумму можно пока не указывать
  const amountOf = (text, was, what) => (original && was === 0 && !text.trim() ? 0 : positive(text, what));
  const amount = amountOf(draft.amount, original?.amount, 'сумму');
  const base = draft.currency === 'UAH' ? amount : amountOf(draft.base, original?.base, 'сумму в гривне');
  need(isDate(draft.date), 'Укажите дату.');
  need(accountChoices(data, original?.accountId).some((a) => a.id === draft.accountId), 'Выберите счёт.');
  const transfer = draft.type === 'transfer';
  if (transfer) {
    need(data.accounts.some((a) => a.id === draft.toAccountId), 'Выберите, на какой счёт перевести.');
    need(draft.toAccountId !== draft.accountId, 'Выберите два разных счёта.');
  } else {
    need(data.categories.some((c) => c.id === draft.categoryId && c.type === draft.type), 'Выберите категорию.');
  }
  return {
    ...original,
    id: original?.id ?? id,
    type: draft.type,
    date: draft.date,
    amount,
    currency: draft.currency,
    base,
    accountId: draft.accountId,
    toAccountId: transfer ? draft.toAccountId : null,
    categoryId: transfer ? null : draft.categoryId,
    note: draft.note.trim(),
  };
}

function nameOf(draft, others) {
  const name = draft.name.trim();
  need(name, 'Укажите название.');
  need(!others.some((x) => x.name.toLowerCase() === name.toLowerCase()), 'Такое название уже есть.');
  return name;
}

export const accountDraft = (account) => ({
  name: account?.name ?? '',
  start: account?.start ? moneyInput(account.start) : '',
});

export function buildAccount(data, draft, original, id) {
  const start = parseMoney(draft.start) ?? (draft.start.trim() ? null : 0);
  need(start !== null, 'Остаток — это число, например 1500 или 1500,50.');
  return {
    currency: 'UAH',
    archived: false,
    ...original,
    id: original?.id ?? id,
    name: nameOf(draft, data.accounts.filter((a) => a.id !== original?.id)),
    start,
  };
}

export const categoryDraft = (category, type) => ({
  type: category?.type ?? type,
  name: category?.name ?? '',
  limit: category?.limit ? moneyInput(category.limit) : '',
});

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
  return {
    archived: false,
    ...original,
    id: original?.id ?? id,
    type: draft.type,
    name: nameOf(draft, data.categories.filter((c) => c.type === draft.type && c.id !== original?.id)),
    limit: limitOf(draft.limit),
  };
}

export const usedBy = (data, id) => data.operations
  .filter((o) => o.accountId === id || o.toAccountId === id || o.categoryId === id).length;

// Цели и регулярные платежи, которые ссылаются на счёт или категорию
export const plansWith = (data, id) => [...data.goals, ...data.payments]
  .filter((x) => x.accountId === id || x.categoryId === id).length;

export const put = (list, item) => (data) => ({
  ...data,
  [list]: data[list].some((x) => x.id === item.id)
    ? data[list].map((x) => (x.id === item.id ? item : x))
    : [...data[list], item],
});

export const remove = (list, id) => (data) => ({ ...data, [list]: data[list].filter((x) => x.id !== id) });
