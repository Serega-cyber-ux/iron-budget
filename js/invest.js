// Вложения: деньги не потрачены, а лежат на отдельном счёте, часто в другой валюте.
// Счёт с пометкой kind: 'invest' не входит в «Остаток», но виден рядом. gain — на сколько
// вложенное подорожало или подешевело: стоимость = вложено + gain, сами операции не меняются.
import { fromBase, moneyInput, scaled, toBase } from './money.js';
import { accountBalances, isInvest, rateOf, totals } from './stats.js';
import { accountOf, buildAccount, buildAccountRate, need, positive, put } from './edit.js';

const LOOKS = /инвест|акци[ийяю]|крипт|вклад|депозит|валют|доллар|евро|облигац|\betf\b|usdt|биткоин/i;
export const investAccounts = (data) => data.accounts.filter(isInvest);

export function investState(data) {
  const left = accountBalances(data);
  const list = investAccounts(data).map((account) => {
    const paid = left.get(account.id);
    const gain = account.gain ?? 0;
    const rate = account.currency === 'UAH' ? null : rateOf(data, account.currency);
    const worth = paid + gain;
    return { account, paid, gain, worth, base: account.currency === 'UAH' ? worth : rate ? toBase(worth, rate) : null };
  });
  return { list, total: list.reduce((sum, x) => sum + (x.base ?? 0), 0), unknown: list.some((x) => x.base === null) };
}

// Сколько за эти операции вложено, за вычетом выведенного обратно
export function investedIn(data, ops) {
  const ids = new Set(investAccounts(data).map((a) => a.id));
  return ops.filter((o) => o.type === 'transfer').reduce((sum, o) => sum + (ids.has(o.toAccountId) - ids.has(o.accountId)) * o.base, 0);
}

// Категория, про которую сказано «это не трата»: такая запись становится переводом на счёт вложений
export function intoInvest(data, o) {
  const category = o.type === 'expense' && !o.debt && data?.categories.find((c) => c.id === o.categoryId);
  const target = category && category.intoId && accountOf(data, category.intoId);
  if (!target || target.id === o.accountId) return o;
  const moved = { ...o, type: 'transfer', toAccountId: target.id, categoryId: null, note: o.note || category.name };
  if (target.currency === 'UAH' || target.currency === o.currency) return moved;
  const rate = rateOf(data, target.currency);
  return rate ? { ...moved, toAmount: fromBase(o.base, rate) } : o;
}

export function putWorth(account, text) {
  const worth = text.trim() === '0' ? 0 : positive(text, 'сколько это стоит сейчас');
  return (data) => put('accounts', { ...accountOf(data, account.id), gain: worth - accountBalances(data).get(account.id) })(data);
}

// --- Перенос прошлых трат ---

const candidates = (data, categoryId, to) => data.operations.filter((o) => o.type === 'expense' && !o.debt && o.categoryId === categoryId && o.accountId !== to)
  .sort((a, b) => (a.date < b.date ? 1 : -1));
export const investCategories = (data) => data.categories.filter((c) => c.type === 'expense' && data.operations.some((o) => !o.debt && o.categoryId === c.id));

// Похожую на вложения категорию отмечаем целиком, в остальных человек выбирает сам
export function pickCategory(data, draft) {
  const category = data.categories.find((c) => c.id === draft.categoryId);
  draft.take = candidates(data, draft.categoryId, draft.to).filter((o) => LOOKS.test(category?.name ?? '') || LOOKS.test(o.note)).map((o) => o.id);
  draft.keep = LOOKS.test(category?.name ?? '');
}

export function investDraft(data) {
  const draft = {
    categoryId: investCategories(data).find((c) => LOOKS.test(c.name))?.id ?? '',
    to: investAccounts(data)[0]?.id ?? '', name: 'Инвестиции', currency: 'USD', rate: '', units: '', take: [], keep: false,
    worth: Object.fromEntries(investState(data).list.map((x) => [x.account.id, moneyInput(Math.max(0, x.worth))])),
  };
  pickCategory(data, draft);
  return draft;
}

export function investPreview(data, draft) {
  const ops = candidates(data, draft.categoryId, draft.to);
  const chosen = ops.filter((o) => draft.take.includes(o.id));
  const currency = draft.to ? accountOf(data, draft.to).currency : draft.currency;
  const exchanged = currency === 'UAH' ? [] : chosen.filter((o) => o.currency !== currency);
  const base = exchanged.reduce((sum, o) => sum + o.base, 0);
  const rate = currency === 'UAH' ? null : rateOf(data, currency);
  return { ops, chosen, currency, exchanged, base, total: totals(chosen).expense, guess: base && rate ? fromBase(base, rate) : null };
}

export function buildInvest(data, draft, accountId, today) {
  need(draft.categoryId, 'Выберите, в какой категории записаны вложения.');
  const { chosen, exchanged, base, currency } = investPreview(data, draft);
  need(chosen.length, 'Отметьте хотя бы одну операцию.');
  const account = draft.to ? accountOf(data, draft.to)
    : { ...buildAccount(data, { name: draft.name, start: '', currency: draft.currency, icon: '', color: '' }, null, accountId), kind: 'invest' };
  const setRate = buildAccountRate(data, account, draft, today);
  const withAccount = setRate(put('accounts', account)(data));
  const units = !exchanged.length ? 0 : draft.units.trim() ? positive(draft.units, 'сколько куплено') : fromBase(base, rateOf(withAccount, currency));
  need(!exchanged.length || !base || units > 0, 'Укажите, сколько куплено.');
  // Делим купленное по операциям так, чтобы сумма сошлась до копейки
  const arrived = new Map();
  let passed = 0;
  let given = 0;
  for (const o of exchanged) {
    passed += o.base;
    const upTo = base ? scaled(units, passed, base) : 0;
    arrived.set(o.id, upTo - given);
    given = upTo;
  }
  const category = data.categories.find((c) => c.id === draft.categoryId);
  const ids = new Set(chosen.map((o) => o.id));
  return {
    count: chosen.length, account,
    edit: (current) => {
      const next = setRate(put('accounts', account)(current));
      return {
        ...next,
        categories: next.categories.map((c) => (c.id === category.id && draft.keep ? { ...c, intoId: account.id } : c)),
        operations: next.operations.map((o) => (ids.has(o.id) ? {
          ...o, type: 'transfer', toAccountId: account.id, categoryId: null, note: o.note || category.name,
          ...(arrived.has(o.id) ? { toAmount: arrived.get(o.id) } : {}),
        } : o)),
      };
    },
  };
}
