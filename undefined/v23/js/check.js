// Сверка: на счёте на самом деле не столько, сколько по записям.
import { CURRENCIES, formatMoney, parseMoney } from './money.js';
import { accountBalances } from './stats.js';
import { baseOf } from './plans.js';
import { categoryChoices, need, put } from './edit.js';

// Записи на будущее ещё не случились
export const leftNow = (data, id, today) => accountBalances({ ...data, operations: data.operations.filter((o) => o.date <= today) }).get(id);

export const checkCategories = (data, type) => categoryChoices(data, type).filter((c) => !c.intoId);

export const checkDraft = (data) => ({
  have: '',
  less: checkCategories(data, 'expense').find((c) => /^(друг|проч|разн|інш)/i.test(c.name))?.id ?? '',
  more: '',
});

export function buildCheck(data, draft, account, id, today) {
  need(account, 'Такого счёта нет.');
  const have = parseMoney(draft.have);
  need(have !== undefined && have !== null, `Укажите, сколько сейчас на счёте, в ${CURRENCIES[account.currency]}.`);
  const by = have - leftNow(data, account.id, today);
  if (!by) return { by, label: `«${account.name}»: всё сходится`, edit: null };
  const type = by < 0 ? 'expense' : 'income';
  const categoryId = by < 0 ? draft.less : draft.more;
  const label = `«${account.name}» сверен: ${formatMoney(by, account.currency, { plus: true })}`;
  if (!categoryId) return { by, label, edit: put('accounts', { ...account, start: account.start + by }) };
  need(checkCategories(data, type).some((c) => c.id === categoryId), 'Выберите категорию.');
  const amount = Math.abs(by);
  return { by, label, edit: put('operations', {
    id, type, date: today, amount, currency: account.currency, base: baseOf(data, amount, account.currency),
    accountId: account.id, toAccountId: null, categoryId, note: 'сверка остатка',
  }) };
}
