// Расчёты бюджета. Считаются только категории с лимитом.
import { dayOf, daysIn, monthOf, previousMonth } from './dates.js';
import { balance, byCategory, inMonth, isInvest, limits } from './stats.js';
import { monthRest, savePlan } from './saving.js';
import { planned } from './plans.js';

export const NEAR = 0.8; // с какой доли лимит «почти исчерпан»
const STEP = 5000; // подсказка лимита — вверх до 50 ₴
const HRYVNIA = 100;
const CALM_DAYS = 2; // к концу месяца норма не больше обычной

export function limitState({ category, spent, left }) {
  if (left < 0) return 'over';
  return spent / category.limit >= NEAR ? 'near' : 'ok';
}

// Сколько можно тратить в день до конца идущего месяца.
// Норма на сегодня не меняется от сегодняшних трат: они вычитаются отдельно.
export function allowance(data, today) {
  const ops = inMonth(data, monthOf(today));
  const list = limits(data, ops);
  if (!list.length) return null;
  // Платежи до конца месяца уже заняты: и в деньгах, и в лимите своей категории.
  // Трата на вложения записывается переводом и лимит не расходует
  const plan = planned(data, `${monthOf(today)}-${daysIn(monthOf(today))}`).filter((x) => x.payment.type === 'expense' && x.base);
  const sum = (items) => items.reduce((s, x) => s + x.base, 0);
  const counted = (x) => list.some(({ category: c }) => c.id === x.payment.categoryId && (!c.intoId || c.intoId === x.payment.accountId));
  const held = sum(plan);
  const left = list.reduce((s, x) => s + x.left, 0) - sum(plan.filter(counted));
  const spentToday = limits(data, ops.filter((o) => o.date === today && !o.plan)).reduce((s, x) => s + x.spent, 0);
  // Отложенное в этом месяце тратить не предлагаем; со счёта вложений оно уже вычтено
  const box = data.accounts.find((a) => a.id === savePlan(data)?.toAccountId);
  const saved = box && isInvest(box) ? 0 : monthRest(data, monthOf(today)).saved;
  const money = balance(data) - saved - held;
  const available = Math.min(left, money);
  const days = daysIn(monthOf(today)) - dayOf(today) + 1;
  // Вниз до целой гривны, чтобы сумма по дням не превысила остаток
  const perDay = (sum, n) => Math.floor(Math.max(0, sum) / n / HRYVNIA) * HRYVNIA;
  // Неистраченные за месяц лимиты — не повод потратить всё в последний день
  const month = daysIn(monthOf(today));
  const usual = perDay(list.reduce((s, x) => s + x.category.limit, 0), month);
  // Почему сегодня ноль: человек должен понять, что с этим делать
  function whyZero() {
    if (available + spentToday > 0) return { id: 'little' };
    if (money < left) return money + held > 0 ? { id: 'payments', planned: held } : { id: 'money' };
    const byLimit = list.reduce((s, x) => s + x.left, 0);
    if (byLimit > 0) return { id: 'payments', planned: held };
    const worst = [...list].sort((a, b) => a.left - b.left)[0];
    return { id: 'limits', spent: list.reduce((s, x) => s + x.spent, 0), limit: list.reduce((s, x) => s + x.category.limit, 0), worst: worst.left < 0 ? worst : null };
  }
  const calm = (sum, n) => Math.min(perDay(sum, n), Math.floor(usual * Math.max(1, n / CALM_DAYS) / HRYVNIA) * HRYVNIA);
  const norm = calm(available + spentToday, days);
  return {
    ...(norm ? {} : { why: whyZero() }),
    days,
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

// Средний расход по категориям за три прошлых месяца, в которых были траты
export function averages(data, today) {
  const past = [];
  for (let m = previousMonth(monthOf(today)); past.length < 3; m = previousMonth(m)) past.push(m);
  const used = past.map((m) => byCategory(data, inMonth(data, m), 'expense')).filter((x) => x.length);
  const sums = new Map();
  for (const { category, total } of used.flat()) sums.set(category.id, (sums.get(category.id) ?? 0) + total);
  return { months: used.length, byId: new Map([...sums].map(([id, sum]) => [id, Math.round(sum / used.length)])) };
}

export const suggestLimit = (average) => Math.ceil(average / STEP) * STEP;
