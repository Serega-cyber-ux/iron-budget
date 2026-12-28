// Несколько долгов с одним человеком — это один счёт: видно, кто кому должен в итоге, и всё закрывается сразу.
import { accountChoices, currencyOf, need } from './edit.js';
import { fits } from './data.js';
import { formatMoney, moneyInput } from './money.js';
import { CHOOSE, buildRepay, debtLeft, isLent, loanOf } from './plans.js';

const keyOf = (debt) => `${debt.name.trim().toLowerCase().replaceAll('ё', 'е')}|${currencyOf(debt)}`;

// Открытые долги по людям. net больше нуля — должны мне. Разные валюты не складываются
export function peopleOf(data) {
  const people = new Map();
  for (const d of data.debts) {
    const left = debtLeft(d);
    if (!left) continue;
    const key = keyOf(d);
    const p = people.get(key) ?? { key, name: d.name, currency: currencyOf(d), net: 0, debts: [] };
    p.debts.push(d);
    p.net += d.direction === 'owed' ? left : -left;
    people.set(key, p);
  }
  return [...people.values()];
}

export const netText = (p) => (p.net ? `${p.net > 0 ? 'вам должны' : 'вы должны'} ${formatMoney(Math.abs(p.net), p.currency)}` : 'никто никому не должен');
export const settleAccounts = (data, p) => accountChoices(data).filter((a) => fits(a, p.currency));

export function personDraft(data, person, today) {
  const from = new Set((person?.debts ?? []).map((d) => loanOf(data, d)?.accountId));
  const [one] = from;
  const known = from.size === 1 && person && settleAccounts(data, person).some((a) => a.id === one);
  return { submit: 'Рассчитались', accountId: known ? one : CHOOSE, date: today, expenseId: '', incomeId: '' };
}

// Деньги по этим долгам раньше не записывали: возврат станет обычным расходом или доходом
export const asks = (data, person) => ({
  expense: person.debts.some((d) => d.direction === 'owe' && !isLent(data, d)),
  income: person.debts.some((d) => d.direction === 'owed' && !isLent(data, d)),
});

export function settle(data, person, draft, newId) {
  need(draft.accountId !== CHOOSE, 'Выберите счёт или «Не записывать».');
  const edits = person.debts.map((d) => buildRepay(data, {
    amount: moneyInput(debtLeft(d)), date: draft.date, accountId: draft.accountId, categoryId: d.direction === 'owe' ? draft.expenseId : draft.incomeId,
  }, d, newId(), newId()).edit);
  return { label: `${person.name}: рассчитались, ${person.net ? formatMoney(Math.abs(person.net), person.currency) : 'долгов больше нет'}`, edit: (current) => edits.reduce((next, edit) => edit(next), current) };
}
