// Расчёты бюджета: общий лимит, а без него — только категории с лимитом.
import { balance, categoryOf, isInvest, limits, totals } from './stats.js';
import { monthRest, savePlan } from './saving.js';
import { planned } from './plans.js';
import { averages, budgetLimits, daysLeft, daysOf, isOwnMonth, limitTotal, periodOf, within } from './period.js';

export const NEAR = 0.8; // с какой доли лимит «почти исчерпан»
const STEP = 5000; // подсказка лимита — вверх до 50 ₴
export const HRYVNIA = 100;
const CALM_DAYS = 2; // к концу месяца норма не больше обычной

export function limitState({ category, limit = category.limit, spent, left }) {
  if (left < 0) return 'over';
  return spent / limit >= NEAR ? 'near' : 'ok';
}

// Сколько свободно до конца месяца бюджета: по лимитам и по деньгам
export function room(data, today) {
  const period = periodOf(data, today);
  const list = budgetLimits(data, period);
  const total = limitTotal(data, period);
  // Платежи до конца месяца уже заняты: и в деньгах, и в лимите своей категории.
  // Трата на вложения записывается переводом и лимит не расходует
  const plan = planned(data, period.to).filter((x) => x.payment.type === 'expense' && x.base);
  const sum = (items) => items.reduce((s, x) => s + x.base, 0);
  const counted = (x) => total?.whole || list.some(({ category: c }) => c.id === x.payment.categoryId && (!c.intoId || c.intoId === x.payment.accountId));
  const held = sum(plan);
  const left = total && total.left - sum(plan.filter(counted));
  // Отложенное в этом месяце тратить не предлагаем; со счёта вложений оно уже вычтено
  const box = data.accounts.find((a) => a.id === savePlan(data)?.toAccountId);
  const saved = box && isInvest(box) ? 0 : monthRest(data, period.key, period).saved;
  const money = balance(data) - saved - held;
  const available = total ? Math.min(left, money) : money;
  const days = daysLeft(today, period);
  return { period, list, total, plan, held, left, saved, money, available, days };
}

// Лимиты есть только у части категорий: о чём сумма на день и сколько сегодня ушло мимо неё. null — учтено всё
export function partial(data, today) {
  const { list, total } = room(data, today);
  if (!total || total.whole) return null;
  const limited = new Set(list.map((x) => x.category.id));
  if (data.categories.every((c) => c.type !== 'expense' || c.archived || limited.has(c.id))) return null;
  const ops = within(data, { from: today, to: today }).filter((o) => !o.plan && !limited.has(categoryOf(o)));
  const names = list.map((x) => x.category.name);
  return { limited, names, outside: Math.max(0, totals(ops).expense), words: names.join(', ').length <= 18 ? names.join(', ') : `по лимитам (${names.length})` };
}

// Сколько можно тратить в день до конца идущего месяца бюджета.
// Норма на сегодня не меняется от сегодняшних трат: они вычитаются отдельно.
export function allowance(data, today) {
  const { period, list, total, held, left, saved, money, available, days } = room(data, today);
  if (!total) return null;
  const ops = within(data, { from: today, to: today }).filter((o) => !o.plan);
  // Вернули больше, чем потратили сегодня: лишнее делится на все оставшиеся дни, а не достаётся одному
  const spentToday = Math.max(0, total.whole ? totals(ops).expense : limits(data, ops).reduce((s, x) => s + x.spent, 0));
  // Вниз до целой гривны, чтобы сумма по дням не превысила остаток
  const perDay = (sum, n) => Math.floor(Math.max(0, sum) / n / HRYVNIA) * HRYVNIA;
  // Неистраченные за месяц лимиты — не повод потратить всё в последний день
  const usual = perDay(total.limit, daysOf(period));
  // Почему сегодня ноль: человек должен понять, что с этим делать
  function whyZero() {
    if (available + spentToday > 0) return { id: 'little' };
    if (money < left) return money + held > 0 ? { id: 'payments', planned: held } : { id: 'money' };
    if (total.left > 0) return { id: 'payments', planned: held };
    const worst = [...list].sort((a, b) => a.left - b.left)[0];
    return { id: 'limits', spent: total.spent, limit: total.limit, worst: worst?.left < 0 ? worst : null, ...(total.whole ? { whole: true } : {}) };
  }
  const calm = (sum, n) => Math.min(perDay(sum, n), Math.floor(usual * Math.max(1, n / CALM_DAYS) / HRYVNIA) * HRYVNIA);
  const norm = calm(available + spentToday, days);
  return {
    ...(norm ? {} : { why: whyZero() }),
    days,
    ...(isOwnMonth(data) ? { until: period.to } : {}),
    ...(saved ? { saved } : {}),
    ...(held ? { planned: held } : {}),
    norm,
    spentToday,
    today: norm - spentToday,
    next: days > 1 ? calm(available, days - 1) : null,
    ...(norm < perDay(available + spentToday, days) && available > 0 ? { spare: available } : {}),
    byMoney: money < left,
  };
}

export { averages };
export const suggestLimit = (average) => Math.ceil(average / STEP) * STEP;
