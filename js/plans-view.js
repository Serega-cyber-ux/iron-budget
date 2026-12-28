// Раздел «Планы»: накопления, платежи, долги.
import { el } from './shell.js';
import { PLANS, link } from './sections.js';
import { arrange, setting } from './settings.js';
import { investCard } from './invest-view.js';
import { cushionCard, quietCard, restCard, saveCard, steelCard, wishCard } from './saving-view.js';
import { goalPace, inMonthWords } from './pace.js';
import { peopleOf } from './person.js';
import { findRegular, perMonth } from './regular.js';
import { beside, button, card, fact, linkButton, scale, text, tile, uiTile } from './ui.js';
import { chips, currencyChips, dateField, field, form, missing, pairs, select, withTiles } from './forms.js';
import { accountChoices, accountOf, categoryChoices, currencyOf } from './edit.js';
import { PERIODS, fits } from './data.js';
import { CURRENCIES, formatMoney } from './money.js';
import { dayLabel, shortDay } from './dates.js';
import { savePlan } from './saving.js';
import { isOn } from './features.js';
import { ahead } from './ahead.js';
import { CHOOSE, askAccount, askBack, debtLeft, partsLeft, debtOperations, isLent, repayOperation, debtTotals, duePayments, goalCurrency, goalState, soonPayments } from './plans.js';

const signed = (p) => formatMoney(p.type === 'expense' ? -p.amount : p.amount, currencyOf(p), { plus: true });

const line = (doc, href, picture, title, note, value, kind = '') => el(doc, 'li', {}, el(doc, 'a', { class: 'op', href },
  picture,
  el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, title), el(doc, 'small', {}, note)),
  el(doc, 'div', { class: 'amount' }, el(doc, 'b', { class: kind }, value))));

const sign = (doc, data, payment) => tile(doc, data.categories.find((c) => c.id === payment.categoryId));

export const paymentLine = (doc, data, p, note) => line(doc, link('payment', p.id), sign(doc, data, p), p.name, note, signed(p), p.type);

// Сроки, которые наступили, и ближайшие семь дней. Сами собой операции не создаются.
export function dueCard(doc, { data, today }, actions) {
  if (!isOn(data, 'payments')) return null;
  const due = duePayments(data, today);
  const soon = soonPayments(data, today);
  if (!due.length && !soon.length) return null;
  const row = (p, note) => paymentLine(doc, data, p, note);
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

function goalNote(data, goal, s, today) {
  if (!s.left) return '✓ Накоплено';
  if (s.late) return `⚠ Срок прошёл, осталось ${formatMoney(s.left, s.currency)}`;
  const pace = goalPace(data, goal, today);
  const soon = pace ? ` · такими темпами накопите ${inMonthWords(pace.month)}${pace.late ? ', позже срока' : ''}` : '';
  return `Осталось ${formatMoney(s.left, s.currency)}${s.perMonth ? ` · по ${formatMoney(s.perMonth, s.currency)} в месяц до ${dayLabel(goal.date)}` : ''}${soon}`;
}

function paceCard(doc, data, goal, today) {
  const s = goalState(data, goal, today);
  if (!s.left) return null;
  const pace = goalPace(data, goal, today);
  const sum = (n) => formatMoney(n, s.currency);
  return card(doc, 'Когда накопите',
    pace ? el(doc, 'p', { class: 'sum', id: 'pace' }, `${pace.late ? '⚠ ' : ''}${upper(inMonthWords(pace.month))}`) : null,
    text(doc, pace ? `Осталось ${sum(s.left)}. В среднем вы откладываете ${sum(pace.perMonth)} в месяц.` : `Осталось ${sum(s.left)}. Отложите хотя бы раз, и здесь будет, когда накопится вся сумма.`),
    s.perMonth ? text(doc, `Чтобы успеть до ${dayLabel(goal.date)}, откладывайте по ${sum(s.perMonth)} в месяц.`) : null);
}
const upper = (s) => s[0].toUpperCase() + s.slice(1);

function debtNote(debt, today) {
  const who = debt.direction === 'owe' ? 'я должен' : 'мне должны';
  if (!debtLeft(debt)) return `${who} · ✓ закрыт`;
  const due = debt.date ? ` · ${debt.date < today ? '⚠ срок был' : 'до'} ${dayLabel(debt.date)}` : '';
  return `${who}${due}${debt.note ? ` · ${debt.note}` : ''}`;
}

const goalRows = (doc, data, today) => data.goals.map((g) => {
  const s = goalState(data, g, today);
  return el(doc, 'li', {}, el(doc, 'a', { class: 'row', href: link('goal', g.id) },
    beside(doc, uiTile(doc, 'target'), scale(doc, g.name, `${formatMoney(s.saved, s.currency)} из ${formatMoney(g.target, s.currency)}`, s.saved / g.target, goalNote(data, g, s, today), s.left ? s.late ? 'near' : '' : 'done'))));
});

// Блок для «Обзора»
export const goalsCard = (doc, data, today) => (data.goals.length
  ? card(doc, 'Накопления', el(doc, 'ul', { class: 'list', id: 'goals' }, goalRows(doc, data, today))) : null);

// Долги в разных валютах не складываются: «100 ₴ и 20 $»
function debtSum(data, direction) {
  const sums = Object.keys(CURRENCIES).map((c) => [debtTotals(data, c)[direction], c]).filter(([sum]) => sum);
  return sums.length ? sums.map(([sum, c]) => formatMoney(sum, c)).join(' и ') : formatMoney(0);
}

// Одна «Копилка» вместо карточек про одно и то же, если они стоят рядом
const PIGGY = ['save', 'goals', 'cushion'];
const EMPTY = {
  save: ['save', '#saving', 'Откладывать каждый месяц', 'Задать сумму и записывать одним нажатием'],
  goals: ['target', link('goal', 'new'), 'Накопления', 'Добавить цель: приложение скажет, сколько откладывать'],
  cushion: ['shield', '#cushion', 'Подушка безопасности', 'Рассчитать, на сколько месяцев хватит запаса'],
};
const isEmpty = (data, id) => ({ save: () => !savePlan(data), goals: () => !data.goals.length, cushion: () => !data.settings.some((s) => s.id === 'cushion') })[id]();
function piggy(doc, data, ids, cards) {
  const empty = ids.filter((id) => isEmpty(data, id));
  return el(doc, 'section', { class: 'card joined', id: 'piggy' }, el(doc, 'h2', {}, 'Копилка'),
    ids.filter((id) => !empty.includes(id)).map((id) => cards[id]()),
    empty.length ? el(doc, 'ul', { class: 'list menu' }, empty.map((id) => {
      const [sign, href, title, about] = EMPTY[id];
      return el(doc, 'li', {}, el(doc, 'a', { class: 'op', href }, uiTile(doc, sign),
        el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, title), el(doc, 'small', {}, about))));
    })) : null);
}
// Соседние карточки копилки — вместе, порядок человека не меняется
const joined = (ids) => ids.reduce((list, id) => {
  const last = list.at(-1);
  if (PIGGY.includes(id) && last && PIGGY.includes(last[0])) last.push(id);
  else list.push([id]);
  return list;
}, []);

// Одно и то же число не повторяем: итоги нужны, когда платежей несколько
function paymentFacts(doc, data, today) {
  const now = data.payments.filter((p) => !p.archived);
  const regular = now.filter((p) => p.every !== 'once' && p.type === 'expense');
  const total = perMonth(data);
  const [month] = ahead(data, today).months;
  const rows = [
    month.items.filter((x) => x.payment.type === 'expense').length > 1 ? fact(doc, `До ${shortDay(month.end)} ещё уйдёт`, formatMoney(month.expense), 'ahead-month') : null,
    total && (regular.length > 1 || regular[0].every !== 'month') ? fact(doc, 'Регулярные, в месяц', formatMoney(total), 'per-month') : null,
  ].filter(Boolean);
  return rows.length ? el(doc, 'dl', { class: 'facts' }, rows) : null;
}

// Похоже на регулярные: предлагаем, записывает человек
export function offerList(doc, data, offers, actions, title = 'Похоже на регулярные') {
  return offers.length ? el(doc, 'div', { id: 'offers' }, el(doc, 'h2', {}, title),
    el(doc, 'ul', { class: 'list' }, offers.flatMap((x) => [
      el(doc, 'li', {}, el(doc, 'div', { class: 'op' }, sign(doc, data, x.payment),
        el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, x.payment.name), el(doc, 'small', {}, `подряд месяцев: ${x.times}, дальше ${dayLabel(x.payment.next)}`)),
        el(doc, 'div', { class: 'amount' }, el(doc, 'b', { class: x.payment.type }, signed(x.payment))))),
      el(doc, 'li', { class: 'pair' },
        button(doc, 'Добавить', () => actions.onAddRegular(x)),
        button(doc, 'Не предлагать', () => actions.onNotRegular(x), 'plain')),
    ]))) : null;
}

export const debtRow = (doc, d, today) => line(doc, link('debt', d.id), uiTile(doc, d.direction === 'owe' ? 'up' : 'down'), d.name, debtNote(d, today), formatMoney(debtLeft(d) || d.amount, currencyOf(d)));
const personRow = (doc, p, today) => (p.debts.length > 1
  ? line(doc, link('person', p.key), uiTile(doc, p.net < 0 ? 'up' : p.net ? 'down' : 'debt'), p.name, `${p.net > 0 ? 'вам должны' : p.net ? 'вы должны' : 'в расчёте'} · долгов: ${p.debts.length}`, formatMoney(Math.abs(p.net), p.currency))
  : debtRow(doc, p.debts[0], today));

export function plans(doc, state, actions) {
  const { data, today } = state;
  const list = (items) => (items.length ? el(doc, 'ul', { class: 'list' }, items) : null);
  const offers = isOn(data, 'payments') ? findRegular(data, today) : [];
  const people = peopleOf(data);
  const closed = data.debts.filter((d) => !debtLeft(d));
  const cards = {
    save: () => saveCard(doc, state, actions),
    invest: () => investCard(doc, state),
    cushion: () => cushionCard(doc, state),
    wishes: () => wishCard(doc, state),
    quiet: () => quietCard(doc, state, actions),
    rest: () => restCard(doc, state),
    steel: () => steelCard(doc, state),
    goals: () => card(doc, 'Накопления',
      data.goals.length ? null : text(doc, 'Задайте цель и сумму, приложение посчитает, сколько откладывать в месяц.'),
      list(goalRows(doc, data, today)),
      linkButton(doc, 'Добавить цель', link('goal', 'new'), 'plain')),
    payments: () => card(doc, 'Будущие платежи',
      data.payments.length ? null : text(doc, 'Страховка, поездка, подписки. Приложение учтёт их в сумме на день и посчитает, сколько останется.'),
      list([...data.payments].sort((a, b) => a.archived - b.archived || (a.next < b.next ? -1 : 1))
        .map((p) => paymentLine(doc, data, p, p.archived ? 'приостановлен' : `${PERIODS[p.every]} · ${dayLabel(p.next)}${p.times ? ` · осталось ${p.times}, это ${formatMoney(partsLeft(p).sum, currencyOf(p))}` : ''}`))),
      paymentFacts(doc, data, today),
      data.payments.some((p) => !p.archived) ? linkButton(doc, 'Сколько останется', '#ahead') : null,
      linkButton(doc, 'Запланировать трату', link('payment', 'new-once'), 'plain'),
      linkButton(doc, 'Добавить регулярный платёж', link('payment', 'new'), 'plain'),
      offerList(doc, data, offers, actions)),
    debts: () => card(doc, 'Долги',
      data.debts.length
        ? text(doc, `Я должен ${debtSum(data, 'owe')} · мне должны ${debtSum(data, 'owed')}`)
        : text(doc, 'Кто кому должен и сколько осталось вернуть.'),
      list(people.map((p) => personRow(doc, p, today))),
      closed.length ? el(doc, 'details', { class: 'filters', id: 'closed-debts' }, el(doc, 'summary', {}, `Закрытые: ${closed.length}`), list(closed.map((d) => debtRow(doc, d, today)))) : null,
      linkButton(doc, 'Добавить долг', link('debt', 'new'), 'plain')),
  };
  return [
    dueCard(doc, state, actions),
    joined(arrange(PLANS.map((id) => ({ id })), setting(data, 'order').plans).filter((x) => isOn(data, x.id)).map((x) => x.id))
      .map((ids) => (ids.length > 1 ? piggy(doc, data, ids, cards) : cards[ids[0]]())),
    linkButton(doc, 'Добавить или убрать карточки', '#order-plans', 'plain'),
  ].flat();
}

const money = { inputmode: 'decimal', placeholder: '0' };
const removal = (doc, actions, list, item) => card(doc, null, button(doc, 'Удалить', () => actions.onRemovePlan(list, item), 'plain'));
const problem = (doc, draft) => (draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null);

export function goalForm(doc, state, actions, page) {
  const { data, draft } = state;
  const goal = data.goals.find((g) => g.id === state.item);
  if (!goal && state.item !== 'new') return missing(doc);
  const sign = CURRENCIES[goalCurrency(data, draft)];
  return [
    form(doc, draft, actions.onSaveGoal, page.back,
      field(doc, draft, 'name', 'На что копите'),
      field(doc, draft, 'target', `Сколько нужно, ${sign}`, money),
      draft.accountId ? null : currencyChips(doc, data, draft, actions),
      select(doc, draft, 'accountId', 'Где копите', [['', 'Отмечаю вручную'], ...pairs(accountChoices(data, goal?.accountId)).map(([id, name]) => [id, `На счёте «${name}»`])],
        () => actions.onDraftChange('accountId')),
      draft.accountId ? null : field(doc, draft, 'saved', `Уже отложено, ${sign}`, money),
      dateField(doc, draft, 'date', 'К какому числу (можно не указывать)', state.today)),
    goal ? paceCard(doc, data, goal, state.today) : null,
    goal && !goal.accountId ? card(doc, 'Отложить или взять',
      field(doc, draft.add, 'amount', `Сумма, ${CURRENCIES[goalCurrency(data, goal)]}`, money),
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
  if (!payment && !['new', 'new-once'].includes(state.item)) return missing(doc);
  const once = draft.every === 'once';
  return [
    form(doc, draft, actions.onSavePayment, page.back,
      chips(doc, draft, 'type', 'Вид', [['expense', 'Расход'], ['income', 'Доход']], actions.onDraftType, 'segments'),
      field(doc, draft, 'name', 'Название'),
      field(doc, draft, 'amount', `Сумма, ${CURRENCIES[draft.currency]}`, money),
      currencyChips(doc, data, draft, actions, accountOf(data, draft.accountId)),
      chips(doc, draft, 'categoryId', 'Категория', withTiles(doc, categoryChoices(data, draft.type, payment?.categoryId))),
      select(doc, draft, 'accountId', 'Счёт', pairs(accountChoices(data, payment?.accountId)), () => actions.onDraftAccount()),
      select(doc, draft, 'every', 'Как часто', Object.entries(PERIODS), () => actions.onDraftChange('every')),
      dateField(doc, draft, 'next', once ? 'Когда' : 'Следующий срок', state.today),
      once ? null : field(doc, draft, 'times', 'Сколько раз ещё (пусто — без конца)', { inputmode: 'numeric' })),
    payment && partsLeft(payment) && payment.type === 'expense' ? card(doc, 'Осталось заплатить',
      el(doc, 'p', { class: 'sum' }, formatMoney(partsLeft(payment).sum, currencyOf(payment))),
      text(doc, `Платежей: ${payment.times}, последний — ${dayLabel(partsLeft(payment).last)}.`),
      button(doc, 'Закрыть досрочно', () => actions.onCloseEarly(payment), 'plain'),
      text(doc, 'Весь остаток запишется в расходы сегодня, платёж исчезнет из «Планов».')) : null,
    payment ? card(doc, null,
      once && !payment.archived ? null : button(doc, payment.archived ? 'Включить снова' : 'Приостановить', () => actions.onPause(payment), 'plain'),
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
  const lent = isLent(data, debt);
  const written = debt ? debtOperations(data, debt).length : 0;
  const choices = (value, currency) => [...(value === CHOOSE ? [[CHOOSE, 'Выберите']] : []), ...pairs(accountChoices(data).filter((a) => fits(a, currency))), ['', 'Не записывать']];
  // Сменили валюту — прежний счёт может не подойти
  if (!debt && !choices(CHOOSE, draft.currency).some(([id]) => id === draft.accountId)) draft.accountId = CHOOSE;
  // Свои id, чтобы не совпали с полями основной формы
  const part = (name) => ({ ...money, id: `repay-${name}` });
  return [
    left ? card(doc, `Осталось вернуть ${formatMoney(left, currencyOf(debt))}`,
      field(doc, repay, 'amount', `Возврат, ${CURRENCIES[currencyOf(debt)]}`, part('amount')),
      dateField(doc, repay, 'date', 'Дата возврата', state.today, { id: 'repay-date' }),
      select(doc, repay, 'accountId', askBack[debt.direction], choices(repay.accountId, currencyOf(debt)), () => actions.onDraftChange('accountId')),
      repay.accountId === '' ? text(doc, 'Остаток на счетах не изменится.') : null,
      repay.accountId && repay.accountId !== CHOOSE && !lent ? chips(doc, repay, 'categoryId', type === 'expense' ? 'Категория расхода' : 'Источник дохода', withTiles(doc, categoryChoices(data, type))) : null,
      problem(doc, repay),
      button(doc, 'Записать возврат', actions.onRepay)) : null,
    debt?.repaid.length ? card(doc, 'Возвраты', el(doc, 'ul', { class: 'list' }, debt.repaid.map((r) => el(doc, 'li', { class: repay.removing === r.id ? 'back-row ask' : 'back-row' },
      el(doc, 'span', {}, `${dayLabel(r.date)}: ${formatMoney(r.amount, currencyOf(debt))}`),
      repay.removing === r.id ? el(doc, 'div', { class: 'back-ask' },
        text(doc, 'Этот возврат записан и в операции. Удалить и её?'),
        button(doc, 'Удалить и операцию', () => actions.onRemoveRepay(debt, r, true)),
        button(doc, 'Только возврат', () => actions.onRemoveRepay(debt, r, false), 'plain'),
        button(doc, 'Отмена', () => actions.onAskRepay(null), 'plain'))
        : button(doc, 'Удалить', () => (repayOperation(data, debt, r) ? actions.onAskRepay(r.id) : actions.onRemoveRepay(debt, r, false)), 'plain'))))) : null,
    form(doc, draft, actions.onSaveDebt, page.back,
      !debt && draft.hint ? el(doc, 'p', { class: 'hint', id: 'debt-hint', role: 'status' }, draft.hint) : null,
      lent ? null : chips(doc, draft, 'direction', 'Кто должен', [['owe', 'Я должен'], ['owed', 'Мне должны']], debt ? undefined : actions.onDraftChange),
      field(doc, draft, 'name', 'Кому или кто'),
      field(doc, draft, 'amount', `Сумма долга, ${CURRENCIES[draft.currency]}`, money),
      lent || debt?.repaid.length ? null : currencyChips(doc, data, draft, actions),
      debt ? null : select(doc, draft, 'accountId', askAccount[draft.direction], choices(draft.accountId, draft.currency), () => actions.onDraftChange('accountId')),
      debt ? null : text(doc, draft.accountId === '' ? 'Остаток на счетах не изменится. Подходит для старого долга.' : 'Остаток изменится, но расходом или доходом это не считается.'),
      dateField(doc, draft, 'date', 'Вернуть до (можно не указывать)', state.today),
      field(doc, draft, 'note', 'Комментарий')),
    written ? card(doc, null,
      button(doc, 'Удалить вместе с операциями', () => actions.onRemoveDebt(debt, true), 'plain'),
      button(doc, 'Удалить только долг', () => actions.onRemoveDebt(debt, false), 'plain'),
      text(doc, `Записей о деньгах: ${written}. Без них остаток на счетах вернётся к прежнему.`)) : debt ? removal(doc, actions, 'debts', debt) : null,
  ];
}
