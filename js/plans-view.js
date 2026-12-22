// Раздел «Цели»: накопления, регулярные платежи, долги.
import { el } from './shell.js';
import { link } from './sections.js';
import { button, card, linkButton, scale, text } from './ui.js';
import { chips, field, form, missing, pairs, select } from './forms.js';
import { accountChoices, categoryChoices } from './edit.js';
import { PERIODS } from './data.js';
import { formatMoney } from './money.js';
import { dayLabel } from './dates.js';
import { debtLeft, debtTotals, duePayments, goalState, soonPayments } from './plans.js';

const signed = (p) => formatMoney(p.type === 'expense' ? -p.amount : p.amount, 'UAH', { plus: true });

const line = (doc, href, title, note, value, kind = '') => el(doc, 'li', {}, el(doc, 'a', { class: 'op', href },
  el(doc, 'div', {}, el(doc, 'span', {}, title), el(doc, 'small', {}, note)),
  el(doc, 'div', { class: 'amount' }, el(doc, 'b', { class: kind }, value))));

// Сроки, которые наступили, и ближайшие семь дней. Сами собой операции не создаются.
export function dueCard(doc, { data, today }, actions) {
  const due = duePayments(data, today);
  const soon = soonPayments(data, today);
  if (!due.length && !soon.length) return null;
  const row = (p, note) => line(doc, link('payment', p.id), p.name, note, signed(p), p.type);
  return el(doc, 'section', { class: 'card', id: 'due' },
    el(doc, 'h2', {}, due.length ? 'Пора записать' : 'Скоро'),
    el(doc, 'ul', { class: 'list' },
      due.map((p) => [
        row(p, p.next === today ? 'сегодня' : dayLabel(p.next)),
        el(doc, 'li', { class: 'pair' },
          button(doc, 'Записать', () => actions.onRecordPayment(p)),
          button(doc, 'Пропустить', () => actions.onSkipPayment(p), 'plain')),
      ]).flat(),
      soon.map((p) => row(p, `скоро, ${dayLabel(p.next)}`))));
}

function goalNote(goal, s) {
  if (!s.left) return '✓ Накоплено';
  if (s.late) return `⚠ Срок прошёл, осталось ${formatMoney(s.left)}`;
  return `Осталось ${formatMoney(s.left)}${s.perMonth ? ` · по ${formatMoney(s.perMonth)} в месяц до ${dayLabel(goal.date)}` : ''}`;
}

function debtNote(debt, today) {
  const who = debt.direction === 'owe' ? 'я должен' : 'мне должны';
  if (!debtLeft(debt)) return `${who} · ✓ закрыт`;
  const due = debt.date ? ` · ${debt.date < today ? '⚠ срок был' : 'до'} ${dayLabel(debt.date)}` : '';
  return `${who}${due}${debt.note ? ` · ${debt.note}` : ''}`;
}

export function plans(doc, state, actions) {
  const { data, today } = state;
  const list = (items) => (items.length ? el(doc, 'ul', { class: 'list' }, items) : null);
  const debts = debtTotals(data);
  return [
    dueCard(doc, state, actions),
    card(doc, 'Накопления',
      data.goals.length ? null : text(doc, 'Задайте цель и сумму, приложение посчитает, сколько откладывать в месяц.'),
      list(data.goals.map((g) => {
        const s = goalState(data, g, today);
        return el(doc, 'li', {}, el(doc, 'a', { class: 'row', href: link('goal', g.id) },
          scale(doc, g.name, `${formatMoney(s.saved)} из ${formatMoney(g.target)}`, s.saved / g.target, goalNote(g, s))));
      })),
      linkButton(doc, 'Добавить цель', link('goal', 'new'), 'plain')),
    card(doc, 'Регулярные платежи',
      data.payments.length ? null : text(doc, 'Подписки, связь, кружки. В срок приложение предложит записать платёж.'),
      list([...data.payments].sort((a, b) => a.archived - b.archived || (a.next < b.next ? -1 : 1))
        .map((p) => line(doc, link('payment', p.id), p.name, p.archived ? 'приостановлен' : `${PERIODS[p.every]} · ${dayLabel(p.next)}`, signed(p), p.type))),
      linkButton(doc, 'Добавить платёж', link('payment', 'new'), 'plain')),
    card(doc, 'Долги',
      data.debts.length
        ? text(doc, `Я должен ${formatMoney(debts.owe)} · мне должны ${formatMoney(debts.owed)}`)
        : text(doc, 'Кто кому должен и сколько осталось вернуть.'),
      list([...data.debts].sort((a, b) => !debtLeft(a) - !debtLeft(b))
        .map((d) => line(doc, link('debt', d.id), d.name, debtNote(d, today), formatMoney(debtLeft(d) || d.amount)))),
      linkButton(doc, 'Добавить долг', link('debt', 'new'), 'plain')),
  ];
}

const money = { inputmode: 'decimal', placeholder: '0' };
const removal = (doc, actions, list, item) => card(doc, null, button(doc, 'Удалить', () => actions.onRemovePlan(list, item), 'plain'));
const problem = (doc, draft) => (draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null);

export function goalForm(doc, state, actions, page) {
  const { data, draft } = state;
  const goal = data.goals.find((g) => g.id === state.item);
  if (!goal && state.item !== 'new') return missing(doc);
  return [
    form(doc, draft, actions.onSaveGoal, page.back,
      field(doc, draft, 'name', 'На что копите'),
      field(doc, draft, 'target', 'Сколько нужно, ₴', money),
      select(doc, draft, 'accountId', 'Где копите', [['', 'Отмечаю вручную'], ...pairs(accountChoices(data, goal?.accountId)).map(([id, name]) => [id, `На счёте «${name}»`])],
        () => actions.onDraftChange('accountId')),
      draft.accountId ? null : field(doc, draft, 'saved', 'Уже отложено, ₴', money),
      field(doc, draft, 'date', 'К какому числу (можно не указывать)', { type: 'date' })),
    goal && !goal.accountId ? card(doc, 'Отложить или взять',
      field(doc, draft.add, 'amount', 'Сумма, ₴', money),
      problem(doc, draft.add),
      el(doc, 'div', { class: 'pair' },
        button(doc, 'Отложить', () => actions.onAddToGoal(1)),
        button(doc, 'Взять', () => actions.onAddToGoal(-1), 'plain')),
      text(doc, 'Это только отметка: остаток на счетах не меняется.')) : null,
    goal ? removal(doc, actions, 'goals', goal) : null,
  ];
}

export function paymentForm(doc, state, actions, page) {
  const { data, draft } = state;
  const payment = data.payments.find((p) => p.id === state.item);
  if (!payment && state.item !== 'new') return missing(doc);
  return [
    form(doc, draft, actions.onSavePayment, page.back,
      chips(doc, draft, 'type', 'Вид', [['expense', 'Расход'], ['income', 'Доход']], actions.onDraftType),
      field(doc, draft, 'name', 'Название'),
      field(doc, draft, 'amount', 'Сумма, ₴', money),
      chips(doc, draft, 'categoryId', 'Категория', pairs(categoryChoices(data, draft.type, payment?.categoryId))),
      select(doc, draft, 'accountId', 'Счёт', pairs(accountChoices(data, payment?.accountId))),
      select(doc, draft, 'every', 'Как часто', Object.entries(PERIODS)),
      field(doc, draft, 'next', 'Следующий срок', { type: 'date' })),
    payment ? card(doc, null,
      button(doc, payment.archived ? 'Включить снова' : 'Приостановить', () => actions.onPause(payment), 'plain'),
      button(doc, 'Удалить', () => actions.onRemovePlan('payments', payment), 'plain'),
      text(doc, 'Уже записанные операции останутся.')) : null,
  ];
}

export function debtForm(doc, state, actions, page) {
  const { data, draft } = state;
  const debt = data.debts.find((d) => d.id === state.item);
  if (!debt && state.item !== 'new') return missing(doc);
  const { repay } = draft;
  const left = debt ? debtLeft(debt) : 0;
  const type = debt?.direction === 'owe' ? 'expense' : 'income';
  // Свои id, чтобы не совпали с полями основной формы
  const part = (name) => ({ ...money, id: `repay-${name}` });
  return [
    left ? card(doc, `Осталось вернуть ${formatMoney(left)}`,
      field(doc, repay, 'amount', 'Возврат, ₴', part('amount')),
      field(doc, repay, 'date', 'Дата возврата', { id: 'repay-date', type: 'date' }),
      select(doc, repay, 'accountId', 'Записать в операции', [['', 'Не записывать'], ...pairs(accountChoices(data))], () => actions.onDraftChange('accountId')),
      repay.accountId ? chips(doc, repay, 'categoryId', type === 'expense' ? 'Категория расхода' : 'Источник дохода', pairs(categoryChoices(data, type))) : null,
      problem(doc, repay),
      button(doc, 'Записать возврат', actions.onRepay)) : null,
    debt?.repaid.length ? card(doc, 'Возвраты', el(doc, 'ul', { class: 'list' }, debt.repaid.map((r) => el(doc, 'li', { class: 'back-row' },
      el(doc, 'span', {}, `${dayLabel(r.date)}: ${formatMoney(r.amount)}`),
      button(doc, 'Удалить', () => actions.onRemoveRepay(debt, r), 'plain'))))) : null,
    form(doc, draft, actions.onSaveDebt, page.back,
      chips(doc, draft, 'direction', 'Кто должен', [['owe', 'Я должен'], ['owed', 'Мне должны']]),
      field(doc, draft, 'name', 'Кому или кто'),
      field(doc, draft, 'amount', 'Сумма долга, ₴', money),
      field(doc, draft, 'date', 'Вернуть до (можно не указывать)', { type: 'date' }),
      field(doc, draft, 'note', 'Комментарий')),
    debt ? removal(doc, actions, 'debts', debt) : null,
  ];
}
