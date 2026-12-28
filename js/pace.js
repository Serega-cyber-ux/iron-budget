// Темп: когда накопится цель, если откладывать как сейчас, и сколько дней до зарплаты.
import { addDays, monthOf, nextDate, previousMonth } from './dates.js';
import { currencyOf } from './edit.js';
import { active, baseOf, goalState, planned } from './plans.js';
import { SALARY, findRegular } from './regular.js';
import { room } from './budget.js';
import { MARK } from './settings.js';
import { balance, isInvest, rateOf } from './stats.js';

const WINDOW = 6; // месяцев, по которым судим о взносах
const FAR = 120; // дальше десяти лет не загадываем
const IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
const nextMonth = (month) => monthOf(nextDate(`${month}-01`, 'month', 1));
export const inMonthWords = (month) => `в ${IN[month.slice(5) - 1]} ${month.slice(0, 4)}`;

// Взносы и изъятия с датами: по счёту цели, из истории цели и из плана «Откладывать каждый месяц»
function moves(data, goal) {
  const marks = data.settings.filter((s) => s.id.startsWith(MARK) && s.value.goalId === goal.id).map((s) => s.value);
  if (!goal.accountId) return [...(goal.log ?? []), ...marks];
  const { currency } = data.accounts.find((a) => a.id === goal.accountId);
  const arrived = (o) => (o.currency === currency ? o.amount : currency === 'UAH' ? o.base : o.toAmount ?? 0);
  return data.operations.flatMap((o) => (o.toAccountId === goal.accountId ? [{ date: o.date, amount: arrived(o) }]
    : o.accountId === goal.accountId ? [{ date: o.date, amount: o.type === 'income' ? o.amount : -o.amount }] : []));
}

// { perMonth, month, late }: month — когда накопится, late — позже срока. null — взносов ещё не видели
export function goalPace(data, goal, today) {
  const { left } = goalState(data, goal, today);
  if (!left) return null;
  const now = monthOf(today);
  let from = now;
  for (let i = 1; i < WINDOW; i += 1) from = previousMonth(from);
  const list = moves(data, goal).filter((x) => x.date <= today && monthOf(x.date) >= from);
  if (!list.length) return null;
  const first = list.map((x) => monthOf(x.date)).sort()[0];
  let months = 0;
  for (let m = first; m <= now; m = nextMonth(m)) months += 1;
  // Месяц ещё идёт, взноса в нём могло не быть
  if (months > 1 && !list.some((x) => monthOf(x.date) === now)) months -= 1;
  const perMonth = Math.round(list.reduce((s, x) => s + x.amount, 0) / months);
  if (perMonth <= 0 || left / perMonth > FAR) return null;
  let month = now;
  for (let i = Math.ceil(left / perMonth); i > 0; i -= 1) month = nextMonth(month);
  return { perMonth, month, late: Boolean(goal.date) && month > monthOf(goal.date) };
}

// Ближайшая зарплата: из регулярных платежей, а если их нет — по прошлым поступлениям
export function nextSalary(data, today) {
  const like = (p) => p.type === 'income' && (SALARY.test(p.name) || SALARY.test(data.categories.find((c) => c.id === p.categoryId)?.name ?? ''));
  const saved = active(data).filter(like);
  const list = saved.length ? saved : findRegular(data, today).map((x) => x.payment).filter(like);
  const dates = list.map((p) => {
    let { next } = p;
    if (p.every !== 'once') while (next <= today) next = nextDate(next, p.every, p.day);
    return next;
  }).filter((d) => d > today);
  return dates.sort()[0] ?? null;
}

// Сколько можно потратить до зарплаты: без платежей до неё и без отложенного
export function untilSalary(data, today) {
  const date = nextSalary(data, today);
  if (!date) return null;
  const eve = addDays(date, -1);
  const have = balance({ ...data, operations: data.operations.filter((o) => o.date <= eve) });
  const bills = planned(data, eve).filter((x) => x.payment.type === 'expense').reduce((s, x) => s + (x.base ?? 0), 0);
  const onGoals = data.goals.reduce((s, g) => {
    const account = g.accountId && data.accounts.find((a) => a.id === g.accountId);
    const currency = currencyOf(account || g);
    if ((account && isInvest(account)) || (currency !== 'UAH' && !rateOf(data, currency))) return s;
    return s + baseOf(data, goalState(data, g, today).saved, currency);
  }, 0);
  const aside = Math.max(onGoals, room(data, today).saved);
  const days = Math.round((new Date(date) - new Date(today)) / 86400000);
  const free = have - bills - aside;
  return { date, days, free, bills, aside, perDay: Math.floor(Math.max(0, free) / days / 100) * 100 };
}
