// Страницы «Счёт с человеком» и «Что умеет строка».
import { el } from './shell.js';
import { categoryChoices } from './edit.js';
import { dateField, form, missing, pairs, select } from './forms.js';
import { debtRow } from './plans-view.js';
import { CHOOSE } from './plans.js';
import { asks, netText, peopleOf, settleAccounts } from './person.js';
import { phrasesFor } from './phrases.js';
import { card, text } from './ui.js';

export function personPage(doc, state, actions, page) {
  const { data, draft, today } = state;
  const p = peopleOf(data).find((x) => x.key === state.item);
  if (!p) return missing(doc);
  const need = draft.accountId && draft.accountId !== CHOOSE ? asks(data, p) : {};
  const pick = (type) => [['', 'Выберите'], ...pairs(categoryChoices(data, type))];
  return [
    card(doc, p.name,
      el(doc, 'p', { class: 'sum', id: 'net' }, netText(p)),
      el(doc, 'ul', { class: 'list' }, p.debts.map((d) => debtRow(doc, d, today)))),
    form(doc, draft, actions.onSettle, page.back,
      select(doc, draft, 'accountId', p.net < 0 ? 'С какого счёта вернули' : 'На какой счёт вернули',
        [...(draft.accountId === CHOOSE ? [[CHOOSE, 'Выберите']] : []), ...pairs(settleAccounts(data, p)), ['', 'Не записывать']], () => actions.onDraftChange('accountId')),
      need.expense ? select(doc, draft, 'expenseId', 'Категория расхода', pick('expense'), () => {}) : null,
      need.income ? select(doc, draft, 'incomeId', 'Источник дохода', pick('income'), () => {}) : null,
      dateField(doc, draft, 'date', 'Когда рассчитались', today),
      text(doc, draft.accountId === '' ? 'Долги закроются, остаток на счетах не изменится.' : 'Закроются все долги сразу. Остаток изменится только на разницу.')),
  ];
}

export function phrasesPage(doc, { data }, actions) {
  return [
    text(doc, 'Нажмите пример: он появится в строке, его можно поправить. Без вашего нажатия ничего не запишется.'),
    ...phrasesFor(data).map((g) => card(doc, g.title, el(doc, 'ul', { class: 'list menu' }, g.items.map((x) => el(doc, 'li', {},
      el(doc, 'button', { type: 'button', class: 'op phrase', click: () => actions.onPhrase(x.line) },
        el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, x.line), el(doc, 'small', {}, x.about)))))))),
  ];
}
