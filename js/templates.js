// Шаблоны операций и «Повторить»: черновик по образцу с сегодняшней датой.
import { CURRENCIES, moneyInput } from './money.js';
import { fits } from './data.js';
import { rateOf } from './stats.js';
import { TEMPLATE, arrange, setting } from './settings.js';
import { FormError, accountChoices, accountOf, autofill, buildOperation, categoryChoices, currencyOf, need, operationDraft, positive } from './edit.js';
import { parseQuick } from './quick.js';

export const EXAMPLES = ['Кофе', 'Проезд', 'Обед'];

// Без своего порядка — как создавали
export const templatesOf = (data) => arrange(data.settings.filter((s) => s.id.startsWith(TEMPLATE))
  .map(({ id, value }) => ({ ...value, id })).sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), setting(data, 'order').templates);

// Счёт или категорию образца могли скрыть или удалить — тогда их выберут в форме
export function draftLike(data, source, today) {
  const empty = operationDraft(data, null, today);
  const { id, name, at, ...like } = operationDraft(data, source);
  const open = accountChoices(data);
  const account = open.find((a) => a.id === like.accountId) ?? accountOf(data, empty.accountId);
  const transfer = like.type === 'transfer';
  const draft = {
    ...empty,
    ...like,
    date: today,
    accountId: account.id,
    currency: fits(account, like.currency) ? like.currency : account.currency,
    toAccountId: transfer && open.some((a) => a.id === like.toAccountId && a.id !== account.id) ? like.toAccountId : '',
    categoryId: !transfer && categoryChoices(data, like.type).some((c) => c.id === like.categoryId) ? like.categoryId : '',
  };
  // Курс сегодняшний; если его нет, остаётся пересчёт из образца
  const target = accountOf(data, draft.toAccountId)?.currency;
  if (like.base && draft.currency !== 'UAH' && !rateOf(data, draft.currency)) draft.baseAuto = false;
  if (like.toAmount && target && target !== 'UAH' && !rateOf(data, target)) draft.toAuto = false;
  autofill(data, draft);
  return draft;
}

// Запись одним нажатием. Если чего-то не хватает — { draft } для формы
export function useTemplate(data, template, today, id) {
  const draft = draftLike(data, template, today);
  try {
    return { operation: buildOperation(data, draft, null, id) };
  } catch (e) {
    if (!(e instanceof FormError)) throw e;
    return { draft: { ...draft, hint: `Шаблон «${template.name}». ${e.message}` } };
  }
}

// item: номер шаблона, 'new', 'from-номер операции' или 'like-Кофе'
export function templateDraft(data, item, today) {
  const make = (source, name) => ({
    name, type: source.type === 'refund' ? 'income' : source.type, amount: source.amount, currency: source.currency, accountId: source.accountId,
    toAccountId: source.toAccountId, categoryId: source.type === 'refund' ? '' : source.categoryId, note: source.note,
  });
  if (item === 'new') return make(operationDraft(data, null, today), '');
  if (item.startsWith('like-')) {
    const name = item.slice(5);
    return make(parseQuick(data, name, today) ?? operationDraft(data, null, today), name);
  }
  const from = item.startsWith('from-') && data.operations.find((o) => o.id === item.slice(5));
  if (from) {
    const title = from.note || data.categories.find((c) => c.id === from.categoryId)?.name || 'Перевод';
    return make(draftLike(data, from, today), title.slice(0, 40));
  }
  const saved = templatesOf(data).find((t) => t.id === item);
  return saved && make({ ...saved, amount: saved.amount ? moneyInput(saved.amount) : '', toAccountId: saved.toAccountId ?? '', categoryId: saved.categoryId ?? '' }, saved.name);
}

export function buildTemplate(data, draft, original, now) {
  const name = draft.name.trim();
  need(name, 'Укажите название.');
  need(!templatesOf(data).some((t) => t.id !== original?.id && t.name.toLowerCase() === name.toLowerCase()), 'Такой шаблон уже есть.');
  const account = accountOf(data, draft.accountId);
  need(account, 'Выберите счёт.');
  need(fits(account, currencyOf(draft)) && Object.hasOwn(CURRENCIES, draft.currency), 'Валюта не совпадает с валютой счёта.');
  const transfer = draft.type === 'transfer';
  if (transfer) {
    need(accountOf(data, draft.toAccountId), 'Выберите, на какой счёт перевести.');
    need(draft.toAccountId !== draft.accountId, 'Выберите два разных счёта.');
  } else need(data.categories.some((c) => c.id === draft.categoryId && c.type === draft.type), 'Выберите категорию.');
  return {
    name,
    type: draft.type,
    amount: draft.amount.trim() ? positive(draft.amount) : 0, // 0 — спросить при записи
    currency: draft.currency,
    accountId: draft.accountId,
    toAccountId: transfer ? draft.toAccountId : null,
    categoryId: transfer ? null : draft.categoryId,
    note: draft.note.trim(),
    at: original?.at ?? now,
  };
}
