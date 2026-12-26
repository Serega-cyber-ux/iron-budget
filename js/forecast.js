// Прогноз: сколько останется к концу идущего месяца, если жить как обычно.
import { addDays, dayOf, daysIn, monthOf, nextDate } from './dates.js';
import { toBase } from './money.js';
import { balance, isInvest, rateOf } from './stats.js';
import { currencyOf } from './edit.js';
import { isOn } from './features.js';
import { unknownDays } from './pause.js';

const WINDOW = 30; // по скольким последним дням судим о тратах
const ENOUGH = 7; // меньше недели записей — ещё не привычка
const HRYVNIA = 100;

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

// Дни, по которым судим о тратах: последние 30, но не раньше первой траты и без перерывов в записях
function window(data, today) {
  const from = addDays(today, 1 - WINDOW);
  const first = data.operations.filter((o) => o.type === 'expense' && o.base && o.date <= today).map((o) => o.date).sort()[0];
  if (!first) return { start: today, known: 0, unknown: 0 };
  const start = first > from ? first : from;
  const lost = unknownDays(data, today);
  const days = Math.round((new Date(today) - new Date(start)) / 86400000) + 1;
  const unknown = Array.from({ length: days }, (_, i) => addDays(start, i)).filter(lost).length;
  return { start, known: days - unknown, unknown };
}

// Обычные траты в день: без регулярных платежей и без крупных разовых
export function usualPerDay(data, today) {
  const spent = data.operations.filter((o) => o.type === 'expense' && o.base && o.date <= today);
  const { start, known: days } = window(data, today);
  if (days < ENOUGH) return null;
  const regular = (o) => data.payments.some((p) => p.categoryId === o.categoryId && (p.name === o.note || (p.amount === o.amount && currencyOf(p) === o.currency)));
  const recent = spent.filter((o) => o.date >= start && !regular(o));
  const total = recent.reduce((s, o) => s + o.base, 0);
  const usual = middle(recent.map((o) => o.base));
  const everyday = recent.filter((o) => !(o.base > total / 10 && o.base > usual * 5));
  return Math.round(everyday.reduce((s, o) => s + o.base, 0) / days / HRYVNIA) * HRYVNIA;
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
  let skipped = false;
  for (const p of isOn(data, 'payments') ? data.payments : []) {
    if (p.archived || isInvest(data.accounts.find((a) => a.id === p.accountId))) continue;
    const rate = currencyOf(p) === 'UAH' ? null : rateOf(data, currencyOf(p));
    // Просроченные тоже ждут записи, поэтому считаем с ближайшего срока
    for (let date = p.next; date <= end; date = nextDate(date, p.every, p.day)) {
      if (currencyOf(p) === 'UAH') plan[p.type] += p.amount;
      else if (rate) plan[p.type] += toBase(p.amount, rate);
      else skipped = true;
    }
  }
  const days = dayOf(end) - dayOf(today);
  const future = until(end) - now;
  return { unknown, end, now, future, days, perDay, usual: perDay * days, income: plan.income, expense: plan.expense, skipped, left: now + future + plan.income - plan.expense - perDay * days };
}
