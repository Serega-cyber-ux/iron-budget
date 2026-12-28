// «Могу ли я это купить?», цена в днях работы.
import { HRYVNIA, allowance, partial, room } from './budget.js';
import { need, positive } from './edit.js';
import { isOn } from './features.js';
import { forecast } from './forecast.js';
import { moneyInput } from './money.js';
import { incomeOf } from './period.js';
import { restState } from './saving.js';
import { setting } from './settings.js';
import { daysWord } from './pause.js';

export const buyDraft = (data, today) => {
  const { days, income } = setting(data, 'work');
  const usual = income ?? incomeOf(data, today);
  return { name: '', amount: '', categoryId: '', chosen: false, work: { income: usual ? moneyInput(usual) : '', days: String(days) } };
};

// verdict: 'today' — хватает из сегодняшней суммы, 'yes' — норма не меняется, 'slow' — можно, но придётся ужаться,
// 'over' — деньги есть, но это выше лимитов, 'busy' — деньги уже заняты, 'no' — денег не хватает.
// categoryId — на что покупка: с лимитом категории сравниваем, только когда она известна
export function canBuy(data, amount, today, categoryId = '') {
  const r = room(data, today);
  const has = r.money + r.saved + r.held;
  const base = { amount, left: r.money - amount, until: r.period.to, saved: r.saved, held: r.held };
  const short = (missing) => {
    const rest = restState(data, today)?.average ?? 0;
    return { missing, ...(rest > 0 ? { months: Math.ceil(missing / rest) } : {}) };
  };
  if (amount > has) return { ...base, verdict: 'no', has, ...short(amount - has) };
  if (amount > r.money) return { ...base, verdict: 'busy', ...short(amount - r.money) };
  const a = isOn(data, 'budget') ? allowance(data, today) : null;
  const limit = a && r.list.find((x) => x.category.id === categoryId);
  if (limit) {
    const free = limit.left - r.plan.filter((x) => x.payment.categoryId === categoryId).reduce((sum, x) => sum + x.base, 0);
    if (amount > free) return { ...base, verdict: 'over', over: amount - Math.max(0, free), name: limit.category.name };
  }
  // Лимиты есть, но покупка мимо них: важно, чтобы после неё хватило на то, что по лимитам
  if (a && !limit && partial(data, today)) {
    const rest = r.money - amount;
    return rest < r.left ? { ...base, verdict: 'slow', forLimits: rest, planned: r.left, picked: Boolean(categoryId) } : { ...base, verdict: 'yes', picked: Boolean(categoryId) };
  }
  if (!a) {
    const f = forecast(data, today);
    return f.left !== undefined && f.left - amount < 0 && f.left > 0
      ? { ...base, verdict: 'slow', end: amount - f.left } : { ...base, verdict: 'yes' };
  }
  if (amount <= a.today) return { ...base, verdict: 'today', rest: a.today - amount };
  if (amount > r.left) return { ...base, verdict: 'over', over: amount - Math.max(0, r.left) };
  const days = Math.max(1, r.days - 1);
  const was = a.next ?? a.norm;
  const now = Math.floor((r.available - amount) / days / HRYVNIA) * HRYVNIA;
  return now >= was ? { ...base, verdict: 'yes', perDay: was } : { ...base, verdict: 'slow', was, now };
}

// --- Цена в днях работы ---

const HOURS = 8;
export function workPrice(data, amount, today) {
  if (!isOn(data, 'work') || !(amount > 0)) return '';
  const { days, income } = setting(data, 'work');
  const month = income ?? incomeOf(data, today);
  if (!month) return '';
  const exact = amount * days / month;
  const hours = Math.round(exact * HOURS);
  if (hours < 1) return 'меньше часа работы';
  if (hours < HOURS) return `${hours} ч работы`;
  const tenth = Math.round(exact * 10) / 10;
  return Number.isInteger(tenth) ? `${daysWord(tenth)} работы` : `${String(tenth).replace('.', ',')} дня работы`;
}

export function buildWork(draft) {
  const days = /^\d{1,2}$/.test(draft.days.trim()) ? Number(draft.days) : 0;
  need(days >= 1 && days <= 31, 'Рабочих дней в месяце бывает от 1 до 31.');
  return { days, income: draft.income.trim() ? positive(draft.income, 'доход за месяц') : null };
}
