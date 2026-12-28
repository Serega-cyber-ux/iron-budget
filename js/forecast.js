// Прогноз: сколько останется к концу идущего месяца, если жить как обычно.
import { addDays, dayOf, daysIn, monthOf } from './dates.js';
import { balance, isSpent } from './stats.js';
import { currencyOf } from './edit.js';
import { planned } from './plans.js';
import { unknownDays } from './pause.js';

const WINDOW = 30; // по скольким последним дням судим о тратах
const ENOUGH = 7; // меньше недели записей — ещё не привычка
const HRYVNIA = 100;

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

// Дни, по которым судим о тратах: последние 30, но не раньше первой траты и без перерывов в записях
function window(data, today) {
  const from = addDays(today, 1 - WINDOW);
  const first = data.operations.filter((o) => isSpent(o) && o.base && o.date <= today).map((o) => o.date).sort()[0];
  if (!first) return { start: today, known: 0, unknown: 0 };
  const start = first > from ? first : from;
  const lost = unknownDays(data, today);
  const days = Math.round((new Date(today) - new Date(start)) / 86400000) + 1;
  const unknown = Array.from({ length: days }, (_, i) => addDays(start, i)).filter(lost).length;
  return { start, known: days - unknown, unknown };
}

// Обычные траты в день: без платежей по плану и без крупных разовых
export function usualPerDay(data, today) {
  const spent = data.operations.filter((o) => isSpent(o) && o.base && o.date <= today);
  const { start, known: days } = window(data, today);
  if (days < ENOUGH) return null;
  const total = everyday(data, spent.filter((o) => o.date >= start));
  return Math.round(total / days / HRYVNIA) * HRYVNIA;
}

// Сколько из этих трат — обычные: без платежей по плану и без крупных разовых
function everyday(data, ops) {
  const regular = (o) => o.plan || data.payments.some((p) => p.every !== 'once' && p.categoryId === o.categoryId && (p.name === o.note || (p.amount === o.amount && currencyOf(p) === o.currency)));
  const recent = ops.filter((o) => !regular(o));
  const total = recent.reduce((s, o) => s + o.base, 0);
  const usual = middle(recent.map((o) => o.base));
  return recent.filter((o) => !(o.base > total / 10 && o.base > usual * 5)).reduce((s, o) => s + o.base, 0);
}

// Средний день месяца без аренды и крупных покупок. null — мало записей или почти то же, что просто средний
const DIFFERENT = 0.9;
export function ordinaryDay(data, month, today) {
  if (month > monthOf(today)) return null;
  const ops = data.operations.filter((o) => isSpent(o) && o.base && monthOf(o.date) === month && o.date <= today);
  if (ops.length < ENOUGH) return null;
  const sum = everyday(data, ops);
  const all = ops.reduce((s, o) => s + o.base, 0);
  return sum < all * DIFFERENT ? Math.round(sum / (month === monthOf(today) ? dayOf(today) : daysIn(month)) / HRYVNIA) * HRYVNIA : null;
}

export function forecast(data, today) {
  const perDay = usualPerDay(data, today);
  const { known, unknown } = window(data, today);
  if (perDay === null) return { missing: { known, need: ENOUGH, unknown } };
  const month = monthOf(today);
  const end = `${month}-${String(daysIn(month)).padStart(2, '0')}`;
  const until = (date) => balance({ ...data, operations: data.operations.filter((o) => o.date <= date) });
  const now = until(today);
  const plan = { income: 0, expense: 0 };
  const list = planned(data, end);
  for (const { payment, base } of list) plan[payment.type] += base ?? 0;
  const skipped = list.some((x) => x.base === null);
  const days = dayOf(end) - dayOf(today);
  const future = until(end) - now;
  return { unknown, end, now, future, days, perDay, usual: perDay * days, income: plan.income, expense: plan.expense, skipped, left: now + future + plan.income - plan.expense - perDay * days };
}
