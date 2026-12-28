// Месяц бюджета: с какого числа он начинается, общий лимит и перенос остатка.
// Пока человек ничего не выбрал, это обычный календарный месяц и сумма лимитов категорий.
import { addDays, daysIn, monthOf, previousMonth, shortDay } from './dates.js';
import { moneyInput, parseMoney } from './money.js';
import { FormError, currencyOf } from './edit.js';
import { baseOf } from './plans.js';
import { unknownDays } from './pause.js';
import { setting } from './settings.js';
import { byCategory, inMonth, limits, rateOf, totals } from './stats.js';
import { savePlan, saveTarget } from './saving.js';

const STEP = 5000; // подсказка — ровная сумма, кратная 50 ₴
const pad = (n) => String(n).padStart(2, '0');
const nextMonth = (month) => monthOf(addDays(`${month}-${daysIn(month)}`, 1));

// Период, который начинается в этом месяце. 31-е в коротком месяце — его последний день
function periodAt(day, key) {
  const start = (m) => `${m}-${pad(Math.min(day, daysIn(m)))}`;
  return { key, from: start(key), to: addDays(start(nextMonth(key)), -1) };
}
const startDay = (data) => setting(data, 'budget').day;

export function periodOf(data, date) {
  const month = periodAt(startDay(data), monthOf(date));
  return date >= month.from ? month : periodAt(startDay(data), previousMonth(month.key));
}

// Какой период показать, когда в приложении выбран месяц: у идущего — тот, где сегодня
export function periodFor(data, month, today) {
  const now = periodOf(data, today);
  return periodAt(startDay(data), now.key === monthOf(today) ? month : previousMonth(month));
}

export const isOwnMonth = (data) => startDay(data) !== 1;
export const periodWords = ({ from, to }) => `${shortDay(from)} – ${shortDay(to)}`;
export const within = (data, { from, to }) => data.operations.filter((o) => o.date >= from && o.date <= to);

// Остаток прошлого периода. Считаем только с того, в котором перенос включили
function before(data, period) {
  const { carry } = setting(data, 'budget');
  const key = previousMonth(period.key);
  return carry && key >= carry ? periodAt(startDay(data), key) : null;
}
const add = (x, carried) => ({ ...x, limit: x.limit + carried, carried, left: x.limit + carried - x.spent });

export function budgetLimits(data, period, ops = within(data, period)) {
  const past = before(data, period);
  const rest = new Map(past ? limits(data, within(data, past)).map((x) => [x.category.id, Math.max(0, x.left)]) : []);
  return limits(data, ops).map((x) => add({ ...x, limit: x.category.limit }, rest.get(x.category.id) ?? 0));
}

// Всего: общий лимит на все траты, а без него — сумма лимитов категорий
export function limitTotal(data, period) {
  const { total } = setting(data, 'budget');
  if (total) {
    const past = before(data, period);
    const rest = past ? Math.max(0, total - totals(within(data, past)).expense) : 0;
    return { whole: true, ...add({ limit: total, spent: totals(within(data, period)).expense }, rest) };
  }
  const list = budgetLimits(data, period);
  if (!list.length) return null;
  const sum = (key) => list.reduce((s, x) => s + x[key], 0);
  return { whole: false, limit: sum('limit'), spent: sum('spent'), carried: sum('carried'), left: sum('left') };
}

// Дни этого периода, про которые ничего не известно
export function lost(data, today) {
  const unknown = unknownDays(data, today);
  let count = 0;
  for (let d = periodOf(data, today).from; d <= today; d = addDays(d, 1)) if (unknown(d)) count += 1;
  return count;
}

// --- Форма ---

export function planDraft(data) {
  const { total, day, carry } = setting(data, 'budget');
  return { total: total ? moneyInput(total) : '', day: String(day), carry: carry ? 'on' : 'off' };
}

// null — ничего не поменялось и записывать нечего
export function buildPlan(data, draft, today) {
  const text = (draft.total ?? '').trim();
  const total = text ? parseMoney(text) : 0;
  if (total === null || total < 0) throw new FormError('«Всего на месяц» — это число, например 20000. Можно оставить пустым.');
  const old = setting(data, 'budget');
  const day = Number(draft.day);
  const { key } = periodOf({ ...data, settings: [{ id: 'budget', value: { ...old, day } }] }, today);
  const next = { total: total || null, day, carry: draft.carry === 'on' ? old.carry ?? key : null };
  return Object.keys(next).every((k) => next[k] === old[k]) ? null : next;
}

// --- Подсказка от дохода ---

const PER_MONTH = { week: 52 / 12, month: 1, year: 1 / 12 };

// Сколько приходит в месяц: по регулярным поступлениям, иначе в среднем за прошлые месяцы
export function incomeOf(data, today) {
  const regular = data.payments.filter((p) => p.type === 'income' && !p.archived && PER_MONTH[p.every] && (currencyOf(p) === 'UAH' || rateOf(data, currencyOf(p))));
  if (regular.length) return Math.round(regular.reduce((s, p) => s + baseOf(data, p.amount, currencyOf(p)) * PER_MONTH[p.every], 0));
  const past = [];
  for (let m = previousMonth(monthOf(today)); past.length < 3; m = previousMonth(m)) past.push(totals(inMonth(data, m)).income);
  const used = past.filter(Boolean);
  return used.length ? Math.round(used.reduce((a, b) => a + b, 0) / used.length) : null;
}

const even = (sum) => Math.floor(sum / STEP) * STEP;

// Средний расход по категориям за три прошлых месяца, в которых были траты
export function averages(data, today) {
  const past = [];
  for (let m = previousMonth(monthOf(today)); past.length < 3; m = previousMonth(m)) past.push(m);
  const used = past.map((m) => byCategory(data, inMonth(data, m), 'expense')).filter((x) => x.length);
  const sums = new Map();
  for (const { category, total } of used.flat()) sums.set(category.id, (sums.get(category.id) ?? 0) + total);
  return { months: used.length, byId: new Map([...sums].map(([id, sum]) => [id, Math.round(sum / used.length)])) };
}

// Доход минус то, что решили откладывать (без плана — десятая часть).
// Категории — по обычным тратам; если их сумма больше общей, все уменьшаем в одинаковой доле
export function suggestFromIncome(data, income, today, { byId: usual } = averages(data, today)) {
  const plan = savePlan(data);
  const currency = plan ? saveTarget(data, plan).currency : 'UAH';
  const byPlan = Boolean(plan) && (currency === 'UAH' || Boolean(rateOf(data, currency)));
  const aside = byPlan ? baseOf(data, plan.amount, currency) : Math.round(income / 10);
  const total = even(income - aside);
  if (total <= 0) return null;
  const sum = [...usual.values()].reduce((a, b) => a + b, 0);
  const share = sum > total ? total / sum : 1;
  return { total, aside, byPlan, cut: share < 1, byId: new Map([...usual].map(([id, x]) => [id, even(x * share)]).filter(([, x]) => x)) };
}

export const daysLeft = (today, { to }) => Math.round((new Date(to) - new Date(today)) / 86400000) + 1;
export const daysOf = ({ from, to }) => daysLeft(from, { to });
