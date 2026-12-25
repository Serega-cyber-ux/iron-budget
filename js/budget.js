// Расчёты бюджета. Считаются только категории с лимитом.
import { dayOf, daysIn, monthOf, previousMonth } from './dates.js';
import { balance, byCategory, inMonth, isInvest, limits } from './stats.js';
import { monthRest, savePlan } from './saving.js';

export const NEAR = 0.8; // с какой доли лимит «почти исчерпан»
const STEP = 5000; // подсказка лимита — вверх до 50 ₴
const HRYVNIA = 100;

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
  const left = list.reduce((s, x) => s + x.left, 0);
  const spentToday = limits(data, ops.filter((o) => o.date === today)).reduce((s, x) => s + x.spent, 0);
  // Отложенное в этом месяце тратить не предлагаем; со счёта вложений оно уже вычтено
  const box = data.accounts.find((a) => a.id === savePlan(data)?.toAccountId);
  const saved = box && isInvest(box) ? 0 : monthRest(data, monthOf(today)).saved;
  const money = balance(data) - saved;
  const available = Math.min(left, money);
  const days = daysIn(monthOf(today)) - dayOf(today) + 1;
  // Вниз до целой гривны, чтобы сумма по дням не превысила остаток
  const perDay = (sum, n) => Math.floor(Math.max(0, sum) / n / HRYVNIA) * HRYVNIA;
  const norm = perDay(available + spentToday, days);
  return {
    days,
    ...(saved ? { saved } : {}),
    norm,
    spentToday,
    today: norm - spentToday,
    next: days > 1 ? perDay(available, days - 1) : null,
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
