// Цели, регулярные платежи и долги: расчёты и проверка форм.
import { addDays, dayOf, isDate, nextDate } from './dates.js';
import { CURRENCIES, moneyInput, parseMoney, toBase } from './money.js';
import { accountBalances, isInvest, rateOf } from './stats.js';
import { intoInvest } from './invest.js';
import { DataError, fits } from './data.js';
import { accountChoices, accountOf, currencyOf, need, positive, put, remove } from './edit.js';
import { isOn } from './features.js';

const SOON = 7; // за сколько дней показывать платёж заранее

const nameOf = (draft, what = 'название') => {
  const name = draft.name.trim();
  need(name, `Укажите ${what}.`);
  return name;
};
// Гривну в записи не указываем, если её там не было
const inCurrency = (draft, original) => (draft.currency === 'UAH' && !original?.currency ? {} : { currency: draft.currency });
const optionalDate = (text) => {
  need(!text || isDate(text), 'Проверьте дату.');
  return text || null;
};

// Сумма в гривне по текущему курсу
export function baseOf(data, amount, currency) {
  if (currency === 'UAH') return amount;
  const rate = rateOf(data, currency);
  if (!rate) throw new DataError(`сначала задайте курс ${CURRENCIES[currency]} в «Ещё» → «Курсы валют»`);
  return toBase(amount, rate);
}

// --- Цели ---

// Цель на счёте считается в валюте счёта
export const goalCurrency = (data, goal) => currencyOf(goal.accountId ? accountOf(data, goal.accountId) : goal);

export function goalState(data, goal, today) {
  const saved = goal.accountId ? Math.max(0, accountBalances(data).get(goal.accountId)) : goal.saved;
  const left = Math.max(0, goal.target - saved);
  const [y, m] = today.split('-').map(Number);
  const [y2, m2] = (goal.date ?? today).split('-').map(Number);
  const months = Math.max(1, (y2 - y) * 12 + m2 - m);
  return {
    saved,
    left,
    currency: goalCurrency(data, goal),
    late: Boolean(goal.date) && goal.date < today && left > 0,
    perMonth: goal.date && goal.date >= today && left ? Math.ceil(left / months / 100) * 100 : null,
  };
}

export const goalDraft = (goal) => ({
  name: goal?.name ?? '',
  target: goal ? moneyInput(goal.target) : '',
  saved: goal?.saved ? moneyInput(goal.saved) : '',
  accountId: goal?.accountId ?? '',
  date: goal?.date ?? '',
  currency: currencyOf(goal),
  add: { amount: '' },
});

export function buildGoal(data, draft, original, id) {
  const saved = parseMoney(draft.saved) ?? (draft.saved.trim() ? null : 0);
  need(saved !== null && saved >= 0, '«Уже отложено» — это число, например 1500.');
  need(!draft.accountId || accountChoices(data, original?.accountId).some((a) => a.id === draft.accountId), 'Выберите счёт.');
  return {
    ...original,
    id: original?.id ?? id,
    name: nameOf(draft),
    target: positive(draft.target, 'сколько нужно накопить'),
    saved,
    accountId: draft.accountId || null,
    date: optionalDate(draft.date),
    ...inCurrency(draft, original),
  };
}

// date — запоминаем взнос, чтобы сказать, когда накопится вся сумма
const HISTORY = 60;
export function addToGoal(goal, amount, date) {
  need(goal.saved + amount >= 0, 'Нельзя взять больше, чем отложено.');
  return { ...goal, saved: goal.saved + amount, ...(date ? { log: [...(goal.log ?? []), { date, amount }].slice(-HISTORY) } : {}) };
}

// --- Платежи: разовые и регулярные ---

// Все сроки платежа по день end включительно; у разового он один, у рассрочки — сколько осталось
export function terms(p, end) {
  const dates = [];
  for (let date = p.next; date <= end; date = nextDate(date, p.every, p.day)) {
    dates.push(date);
    if (p.every === 'once' || dates.length === p.times) break;
  }
  return dates;
}

// Что по плану до дня end: просроченное тоже ждёт записи. base: null — нет курса валюты
export function planned(data, end) {
  if (!isOn(data, 'payments')) return [];
  return data.payments.filter((p) => !p.archived && !isInvest(accountOf(data, p.accountId))).flatMap((payment) => {
    const currency = currencyOf(payment);
    const base = currency === 'UAH' || rateOf(data, currency) ? baseOf(data, payment.amount, currency) : null;
    return terms(payment, end).map((date) => ({ payment, date, base }));
  }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export const active = (data) => data.payments.filter((p) => !p.archived).sort((a, b) => (a.next < b.next ? -1 : 1));
export const duePayments = (data, today) => active(data).filter((p) => p.next <= today);
export const soonPayments = (data, today) => active(data).filter((p) => p.next > today && p.next <= addDays(today, SOON));

export const paymentDraft = (data, payment, today, every = 'month') => ({
  type: payment?.type ?? 'expense',
  name: payment?.name ?? '',
  amount: payment ? moneyInput(payment.amount) : '',
  accountId: payment?.accountId ?? accountChoices(data)[0]?.id ?? '',
  categoryId: payment?.categoryId ?? '',
  currency: payment ? currencyOf(payment) : accountChoices(data)[0]?.currency ?? 'UAH',
  every: payment?.every ?? every,
  next: payment?.next ?? (every === 'once' ? '' : today),
  times: payment?.times ? String(payment.times) : '',
});

export function buildPayment(data, draft, original, id) {
  need(isDate(draft.next), 'Укажите дату.');
  need(accountChoices(data, original?.accountId).some((a) => a.id === draft.accountId), 'Выберите счёт.');
  need(fits(accountOf(data, draft.accountId), draft.currency), 'Валюта платежа не совпадает с валютой счёта.');
  need(data.categories.some((c) => c.id === draft.categoryId && c.type === draft.type), 'Выберите категорию.');
  const { times: was, ...old } = original ?? {};
  const times = draft.every === 'once' ? '' : (draft.times ?? '').trim();
  need(!times || (/^\d{1,3}$/.test(times) && Number(times) >= 1 && Number(times) <= 600), 'Сколько раз платить: целое число от 1 до 600. Если без конца — оставьте пустым.');
  return {
    archived: false,
    ...old,
    id: original?.id ?? id,
    type: draft.type,
    name: nameOf(draft),
    amount: positive(draft.amount),
    accountId: draft.accountId,
    categoryId: draft.categoryId,
    every: draft.every,
    next: draft.next,
    // Дату не трогали — помним исходное число (31-е), даже если сейчас стоит 28-е
    day: original && original.next === draft.next ? original.day : dayOf(draft.next),
    ...(times ? { times: Number(times) } : {}),
    ...inCurrency(draft, original),
  };
}

// Разовый платёж после записи не нужен, регулярный ждёт следующего срока
export const skipPayment = (p) => (p.every === 'once' ? remove('payments', p.id) : put('payments', { ...p, next: nextDate(p.next, p.every, p.day) }));

// Записали — одним платежом меньше. Последний платёж рассрочки больше не нужен
const paid = (p) => (p.times === 1 ? remove('payments', p.id) : skipPayment(p.times ? { ...p, times: p.times - 1 } : p));

// Сколько ещё платить по рассрочке и когда последний раз; у бесконечного платежа — null
export function partsLeft(p) {
  if (!p.times || p.every === 'once') return null;
  let last = p.next;
  for (let i = 1; i < p.times; i += 1) last = nextDate(last, p.every, p.day);
  return { sum: p.amount * p.times, last };
}

// Закрыть раньше срока: весь остаток — одной записью сегодня
export function closeEarly(p, today, id, data) {
  const { operation } = recordPayment({ ...p, amount: partsLeft(p).sum, next: today }, today, id, data);
  return { operation, edit: (current) => remove('payments', p.id)(put('operations', operation)(current)) };
}

// Операция — на день срока, а если платят заранее — на сегодня
export function recordPayment(p, today, id, data) {
  const currency = currencyOf(p);
  const operation = intoInvest(data, {
    id,
    type: p.type,
    date: p.next < today ? p.next : today,
    amount: p.amount,
    currency,
    base: baseOf(data, p.amount, currency),
    accountId: p.accountId,
    toAccountId: null,
    categoryId: p.categoryId,
    note: p.name,
    plan: true,
  });
  return { operation, edit: (current) => paid(p)(put('operations', operation)(current)) };
}

// --- Долги ---

export const debtLeft = (debt) => debt.repaid.reduce((left, r) => left - r.amount, debt.amount);

export function debtTotals(data, currency = 'UAH') {
  const sum = (direction) => data.debts.filter((d) => d.direction === direction && currencyOf(d) === currency).reduce((s, d) => s + debtLeft(d), 0);
  return { owe: sum('owe'), owed: sum('owed') };
}

// Возврат предлагаем туда же, откуда деньги ушли; если это не записано — спрашиваем
function backTo(data, debt) {
  if (!data) return '';
  const id = loanOf(data, debt)?.accountId;
  return accountChoices(data).some((a) => a.id === id) ? id : CHOOSE;
}

export const debtDraft = (debt, today, data = null) => ({
  accountId: data && !debt ? CHOOSE : '',
  direction: debt?.direction ?? 'owe',
  name: debt?.name ?? '',
  amount: debt ? moneyInput(debt.amount) : '',
  date: debt?.date ?? '',
  note: debt?.note ?? '',
  currency: currencyOf(debt),
  repay: { amount: debt ? moneyInput(debtLeft(debt)) : '', date: today, accountId: backTo(data, debt), categoryId: '' },
});

export function buildDebt(draft, original, id) {
  const amount = positive(draft.amount);
  const repaid = original?.repaid ?? [];
  need(amount >= repaid.reduce((s, r) => s + r.amount, 0), 'Сумма меньше, чем уже возвращено.');
  return {
    ...original,
    id: original?.id ?? id,
    direction: draft.direction,
    name: nameOf(draft, 'имя'),
    amount,
    date: optionalDate(draft.date),
    note: draft.note.trim(),
    repaid,
    ...inCurrency(draft, original),
  };
}

const repayNote = (debt) => `Возврат долга: ${debt.name}`;
// Операция, записанная вместе с возвратом. У прежних возвратов номера нет — ищем по описанию
export function repayOperation(data, debt, part) {
  if (part.operationId) return data.operations.find((o) => o.id === part.operationId) ?? null;
  const type = debt.direction === 'owe' ? 'expense' : 'income';
  const like = data.operations.filter((o) => o.type === type && o.date === part.date && o.amount === part.amount && o.currency === currencyOf(debt) && o.note === repayNote(debt));
  return like.length === 1 ? like[0] : null;
}

// Возврат; если выбран счёт — ещё и операция: свой возврат — расход, чужой — доход
// Деньги по долгу. Остаток меняется, доходы и расходы — нет
const loanType = (debt) => (debt.direction === 'owe' ? 'income' : 'expense');
const back = { income: 'expense', expense: 'income' };
const loanNote = (debt) => `${debt.direction === 'owe' ? 'Взято в долг' : 'В долг'}: ${debt.name}`;
function debtOperation(data, debt, type, { id, date, amount, accountId, note }) {
  const currency = currencyOf(debt);
  need(accountChoices(data).some((a) => a.id === accountId && fits(a, currency)), 'Выберите счёт.');
  // Категорию требует формат данных, в отчёты такая запись не входит
  const list = data.categories.filter((c) => c.type === type);
  const category = list.find((c) => /^(друг|проч|разн|інш)/i.test(c.name)) ?? list[0];
  need(category, `Сначала добавьте ${type === 'expense' ? 'категорию расхода' : 'источник дохода'}.`);
  return { id, type, date, amount, currency, base: baseOf(data, amount, currency), accountId, toAccountId: null, categoryId: category.id, note, debt: debt.id };
}

export const loanOf = (data, debt) => (debt?.operationId && data.operations.find((o) => o.id === debt.operationId && o.debt)) || null;
// Записано ли, как деньги ушли со счёта или пришли
export const isLent = (data, debt) => Boolean(loanOf(data, debt));
export const debtOperations = (data, debt) => data.operations.filter((o) => o.debt === debt.id);

export const CHOOSE = '?'; // счёт ещё не выбран
export const askAccount = { owe: 'На какой счёт пришли деньги', owed: 'С какого счёта дали' };
export const askBack = { owe: 'С какого счёта вернули', owed: 'На какой счёт вернули' };
const chosen = (draft, words) => need(draft.accountId !== CHOOSE, `Выберите, ${words[0].toLowerCase()}${words.slice(1)}, или «Не записывать».`);

// Сохранение долга вместе с деньгами. debt — готовая запись из buildDebt
export function buildLoan(data, draft, debt, operationId, today) {
  const old = data.debts.find((d) => d.id === debt.id);
  const was = loanOf(data, old);
  if (was) {
    // Сумму операции могли поправить отдельно, тогда её не трогаем
    const amount = was.amount === old.amount ? debt.amount : was.amount;
    const base = amount === was.amount ? was.base : baseOf(data, amount, was.currency);
    const note = was.note === loanNote(old) ? loanNote(debt) : was.note;
    return { debt, edit: (current) => put('debts', debt)(put('operations', { ...was, amount, base, note })(current)) };
  }
  if (old || !draft.accountId) return { debt, edit: put('debts', debt) };
  chosen(draft, askAccount[debt.direction]);
  const operation = debtOperation(data, debt, loanType(debt), { id: operationId, date: today, amount: debt.amount, accountId: draft.accountId, note: loanNote(debt) });
  return { debt, edit: (current) => put('debts', { ...debt, operationId })(put('operations', operation)(current)) };
}

export const removeDebt = (debt, whole) => (data) => remove('debts', debt.id)(whole ? { ...data, operations: data.operations.filter((o) => o.debt !== debt.id) } : data);

export function buildRepay(data, draft, debt, id, operationId) {
  const sum = positive(draft.amount);
  need(sum <= debtLeft(debt), 'Это больше, чем осталось вернуть.');
  need(isDate(draft.date), 'Укажите дату.');
  chosen(draft, askBack[debt.direction]);
  const next = { ...debt, repaid: [...debt.repaid, { id, date: draft.date, amount: sum, ...(draft.accountId ? { operationId } : {}) }] };
  if (!draft.accountId) return { sum, debt, edit: put('debts', next) };
  const { accountId, date } = draft;
  const type = back[loanType(debt)];
  if (isLent(data, debt)) {
    const operation = debtOperation(data, debt, type, { id: operationId, date, amount: sum, accountId, note: repayNote(debt) });
    return { sum, debt, edit: (current) => put('debts', next)(put('operations', operation)(current)) };
  }
  const currency = currencyOf(debt);
  need(accountChoices(data).some((a) => a.id === accountId && fits(a, currency)), 'Выберите счёт.');
  need(data.categories.some((c) => c.id === draft.categoryId && c.type === type), 'Выберите категорию.');
  const operation = {
    id: operationId, type, date, amount: sum, currency, base: baseOf(data, sum, currency),
    accountId, toAccountId: null, categoryId: draft.categoryId, note: repayNote(debt),
  };
  return { sum, debt, edit: (current) => put('debts', next)(put('operations', operation)(current)) };
}
