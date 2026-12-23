// Карточки раздела «Цели»: откладывать каждый месяц, подушка безопасности, список покупок,
// дни без трат и сколько остаётся. Всё хранится в настройках, поэтому формат данных прежний.
import { addDays, dayOf, daysIn, monthOf, previousMonth } from './dates.js';
import { moneyInput, toBase } from './money.js';
import { accountBalances, inMonth, rateOf, totals } from './stats.js';
import { accountChoices, accountOf, currencyOf, need, positive, put } from './edit.js';
import { MARK, SAVE, WISH, putSetting } from './settings.js';
import { baseOf } from './plans.js';
import { investedIn } from './invest.js';

const raw = (data, id) => data.settings.find((s) => s.id === id)?.value ?? null;
const records = (data, prefix) => data.settings.filter((s) => s.id.startsWith(prefix)).map(({ id, value }) => ({ id, ...value }));
const pad = (n) => String(n).padStart(2, '0');

// --- Откладывать каждый месяц ---

export const savePlan = (data) => raw(data, SAVE);

// Куда откладываем. Счёт или цель могли удалить на другом устройстве — тогда просто отмечаем
export function saveTarget(data, plan) {
  const account = plan.toAccountId && accountOf(data, plan.toAccountId);
  if (account) return { account, name: account.name, currency: account.currency };
  const goal = plan.goalId && data.goals.find((g) => g.id === plan.goalId && !g.accountId);
  return goal ? { goal, name: goal.name, currency: currencyOf(goal) } : { name: 'накопления', currency: 'UAH' };
}

// Всё отложенное: отметки и переводы на выбранный счёт, в том числе загруженные из банка
export function deposits(data, plan) {
  const { account, currency } = saveTarget(data, plan);
  const marks = records(data, MARK).filter((m) => m.currency === currency).map((m) => ({ ...m, mark: true }));
  const arrived = (o) => (o.currency === currency ? o.amount : currency === 'UAH' ? o.base : o.toAmount);
  const moved = account ? data.operations.filter((o) => o.type === 'transfer' && o.toAccountId === account.id)
    .map((o) => ({ id: o.id, date: o.date, amount: arrived(o) })) : [];
  return [...marks, ...moved].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export const saveDay = (plan, month) => `${month}-${pad(Math.min(plan.day, daysIn(month)))}`;
const sum = (list) => list.reduce((total, x) => total + x.amount, 0);

export function saveState(data, today) {
  const plan = savePlan(data);
  if (!plan) return null;
  const target = saveTarget(data, plan);
  const list = deposits(data, plan).filter((x) => x.date <= today);
  const month = monthOf(today);
  const saved = sum(list.filter((x) => monthOf(x.date) === month));
  const left = Math.max(0, plan.amount - saved);
  const date = saveDay(plan, month);
  // Идущий месяц ряд не прерывает: он ещё не закончился
  const months = new Set(list.filter((x) => x.amount > 0).map((x) => monthOf(x.date)));
  let streak = 0;
  for (let m = months.has(month) ? month : previousMonth(month); months.has(m); m = previousMonth(m)) streak += 1;
  return { ...target, plan, list, saved, left, date, late: left > 0 && date < today, streak, year: sum(list.filter((x) => x.date.slice(0, 4) === today.slice(0, 4))) };
}

export function saveDraft(data, today) {
  const plan = savePlan(data);
  const s = plan && saveState(data, today);
  return {
    amount: plan ? moneyInput(plan.amount) : '',
    day: String(plan?.day ?? 1),
    to: s?.account ? `a:${s.account.id}` : s?.goal ? `g:${s.goal.id}` : '',
    accountId: plan?.accountId ?? '',
    add: { amount: s?.left ? moneyInput(s.left) : '', date: today },
  };
}
export const saveCurrency = (data, draft) => (draft.to.startsWith('a:') ? accountOf(data, draft.to.slice(2))?.currency
  : draft.to ? currencyOf(data.goals.find((g) => g.id === draft.to.slice(2))) : 'UAH') ?? 'UAH';
// Откуда переводить: счета в той же валюте
export const saveSources = (data, draft) => accountChoices(data, draft.accountId)
  .filter((a) => a.id !== draft.to.slice(2) && a.currency === saveCurrency(data, draft));

export function buildSave(data, draft) {
  const account = draft.to.startsWith('a:');
  const amount = positive(draft.amount, 'сколько откладывать');
  if (account) {
    need(saveSources(data, draft).length, 'Нет второго счёта в этой валюте, чтобы переводить с него.');
    need(saveSources(data, draft).some((a) => a.id === draft.accountId), 'Выберите, с какого счёта.');
  }
  return {
    amount, day: Number(draft.day),
    accountId: account ? draft.accountId : null,
    toAccountId: account ? draft.to.slice(2) : null,
    goalId: draft.to.startsWith('g:') ? draft.to.slice(2) : null,
  };
}

// Отложить: на счёт — переводом, в остальных случаях отметкой; цель при этом растёт
export function putAside(data, amount, date, id) {
  const plan = savePlan(data);
  need(plan, 'Сначала задайте, сколько откладывать.');
  const { account, goal, currency } = saveTarget(data, plan);
  if (account) {
    const from = accountOf(data, plan.accountId);
    need(from && from.id !== account.id && from.currency === currency, 'Выберите, с какого счёта переводить.');
    return put('operations', { id, type: 'transfer', date, amount, currency, base: baseOf(data, amount, currency), accountId: from.id, categoryId: null, toAccountId: account.id, note: 'Откладываю каждый месяц' });
  }
  const mark = putSetting(`${MARK}${id}`, { date, amount, currency, goalId: goal?.id ?? null });
  return (current) => mark(goal ? put('goals', { ...goal, saved: goal.saved + amount })(current) : current);
}

export const removeMark = (mark) => (data) => ({
  ...data,
  settings: data.settings.filter((s) => s.id !== mark.id),
  goals: data.goals.map((g) => (g.id === mark.goalId ? { ...g, saved: Math.max(0, g.saved - mark.amount) } : g)),
});

// --- Подушка безопасности ---

// Обычный расход: среднее за три последних законченных месяца, где были траты
export function usualSpend(data, today) {
  const past = [];
  for (let m = previousMonth(monthOf(today)); past.length < 3; m = previousMonth(m)) past.push(totals(inMonth(data, m)).expense);
  const used = past.filter(Boolean);
  return used.length ? Math.round(used.reduce((a, b) => a + b, 0) / used.length) : null;
}

export function cushionState(data, today) {
  const plan = raw(data, 'cushion');
  if (!plan) return null;
  const left = accountBalances({ ...data, operations: data.operations.filter((o) => o.date <= today) });
  const have = data.accounts.filter((a) => plan.accounts.includes(a.id)).reduce((total, a) => {
    const value = Math.max(0, left.get(a.id) + (a.gain ?? 0));
    return total + (a.currency === 'UAH' ? value : toBase(value, rateOf(data, a.currency) ?? 0));
  }, 0);
  const spend = plan.spend ?? usualSpend(data, today);
  const target = spend ? spend * plan.months : null;
  return { ...plan, have, spend, byHand: plan.spend !== null, target, covers: spend ? Math.floor(have / spend * 10) / 10 : null, left: target === null ? null : Math.max(0, target - have) };
}

const KEEPING = /накоп|копил|сбереж|запас|резерв|подушк/i;
export function cushionDraft(data) {
  const plan = raw(data, 'cushion');
  return {
    months: String(plan?.months ?? 3),
    spend: plan?.spend ? moneyInput(plan.spend) : '',
    accounts: plan ? plan.accounts.filter((id) => accountOf(data, id)) : accountChoices(data).filter((a) => KEEPING.test(a.name)).map((a) => a.id),
  };
}
export function buildCushion(draft) {
  need(draft.accounts.length, 'Отметьте хотя бы один счёт.');
  return { months: Number(draft.months), spend: draft.spend.trim() ? positive(draft.spend, 'расход в месяц') : null, accounts: [...draft.accounts] };
}

// --- Хочу купить ---

export const WAITS = [['0', 'Не ждать'], ['7', 'Неделю'], ['30', '30 дней']];
export const wishesOf = (data) => records(data, WISH).sort((a, b) => (a.state !== 'open') - (b.state !== 'open') || (a.added < b.added ? 1 : -1));
export const wishReady = (wish) => addDays(wish.added, wish.wait);
export const wishDraft = (wish) => ({ name: wish?.name ?? '', amount: wish ? moneyInput(wish.amount) : '', wait: String(wish?.wait ?? 30) });
export function buildWish(draft, original, today) {
  const name = draft.name.trim();
  need(name, 'Укажите, что хотите купить.');
  const { id, ...kept } = original ?? {};
  return { added: today, state: 'open', ...kept, name, amount: positive(draft.amount, 'сколько это стоит'), wait: Number(draft.wait) };
}

// --- Дни без трат ---

export function quietState(data, today) {
  const dates = new Set(data.operations.filter((o) => o.type === 'expense' && o.date <= today).map((o) => o.date));
  const first = data.operations.map((o) => o.date).filter((d) => d <= today).sort()[0];
  if (!first) return null;
  // Дни до первой записи не считаем: про них ничего не известно
  const days = (month, last) => Array.from({ length: last }, (_, i) => `${month}-${pad(i + 1)}`);
  const quiet = (d) => d >= first && !dates.has(d);
  const month = monthOf(today);
  const past = previousMonth(month);
  const yesterday = addDays(today, -1);
  let streak = 0;
  for (let d = yesterday; quiet(d); d = addDays(d, -1)) streak += 1;
  return {
    days: days(month, daysIn(month)).map((d) => (d > today || d < first ? 'none' : dates.has(d) ? 'spent' : d === today ? 'now' : 'quiet')),
    count: days(month, dayOf(today) - 1).filter(quiet).length,
    today: !dates.has(today),
    streak,
    before: monthOf(first) <= past ? days(past, daysIn(past)).filter(quiet).length : null,
  };
}

// --- Сколько остаётся ---

// Законченные месяцы с доходом: доход минус расход
export function restState(data, today) {
  const list = [];
  for (let m = previousMonth(monthOf(today)), i = 0; i < 6; m = previousMonth(m), i += 1) {
    const ops = inMonth(data, m);
    const { income, expense } = totals(ops);
    if (income) list.push({ month: m, income, invested: investedIn(data, ops), rest: income - expense, share: Math.round((income - expense) / income * 100) });
  }
  if (!list.length) return null;
  const [income, rest] = ['income', 'rest'].map((k) => list.reduce((total, x) => total + x[k], 0));
  return { list, average: Math.round(rest / list.length), share: Math.round(rest / income * 100) };
}

export const savingReminders = (data, today, last) => {
  const plan = savePlan(data);
  if (!plan) return [];
  const { left, name } = saveState(data, today);
  const months = [...new Set(Array.from({ length: 4 }, (_, i) => monthOf(addDays(`${monthOf(today)}-01`, i * 31))))];
  return months.filter((m) => m !== monthOf(today) || left > 0).map((m) => saveDay(plan, m)).filter((d) => d >= today && d <= last).map((date) => ({ date, name }));
};
