// Что и когда напомнить. Считается заранее на два месяца: столько напоминания
// будут приходить, даже если приложение не открывать.
import { NEAR } from './budget.js';
import { MONTHS, addDays, monthOf, previousMonth, toDate } from './dates.js';
import { formatMoney } from './money.js';
import { debtLeft, terms } from './plans.js';
import { quietDay } from './pause.js';
import { savingReminders } from './saving.js';
import { categoryOf, inMonth, isKind, totals, worth } from './stats.js';
import { budgetLimits, limitTotal, periodOf, within } from './period.js';

const AHEAD = 60; // дней
const LIMIT = 300; // сервер принимает не больше 600 за раз

export const BEFORE = [['0', 'В день срока'], ['1', 'И за день'], ['3', 'И за 3 дня']];
export const DAILY = [['off', 'Нет'], ['on', 'Да']];
export const MONTHLY = [['off', 'Нет'], ['on', 'Без сумм'], ['sums', 'С суммами']];
export const LIMITS = [['off', 'Нет'], ['short', 'Без категории'], ['full', 'С категорией']];
export const NAMES = [['full', 'С названием'], ['short', 'Без названия']];
export const REPEATS = [['0', 'Не повторять'], ['2', '2 раза'], ['5', '5 раз']];
export const REMIND = { before: '1', time: '09:00', daily: 'off', dailyTime: '21:00', names: 'full', repeat: '0', monthly: 'on', limits: 'short' };
const REPEAT_EVERY = 10; // минут

export const isTime = (text) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

// Время — по часам устройства
const moment = (date, time) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, ...time.split(':').map(Number)).getTime();
};

// Все сроки с сегодняшнего дня: Map дата → [{ kind, name }]
function deadlines(data, today, last) {
  const days = new Map();
  const add = (date, kind, name) => {
    if (date >= today && date <= last) days.set(date, [...(days.get(date) ?? []), { kind, name }]);
  };
  for (const p of data.payments.filter((x) => !x.archived)) {
    for (const date of terms(p, last)) {
      add(date, p.type === 'income' ? 'поступление' : 'платёж', p.name);
    }
  }
  for (const d of data.debts.filter((x) => x.date && debtLeft(x) > 0)) {
    add(d.date, d.direction === 'owe' ? 'вернуть долг' : 'вам должны вернуть долг', d.name);
  }
  for (const { date, name } of savingReminders(data, today, last)) add(date, 'отложить деньги', name);
  return days;
}

const WHEN = { 0: 'Сегодня', 1: 'Завтра', 3: 'Через 3 дня' };

// Несколько сроков в один день — одно уведомление, а не пачка
function words(items, before, named) {
  const [{ kind, name }] = items;
  if (items.length === 1) {
    return { title: `${WHEN[before]} ${kind}${named ? `: ${name}` : ''}`, body: 'Нажмите, чтобы открыть Iron Budget.' };
  }
  return { title: `${WHEN[before]} по плану: ${items.length}`, body: named ? items.map((x) => x.name).join(', ') : 'Платежи, долги и накопления — в Iron Budget.' };
}

// Когда лимит подошёл к концу: Map день → [{ name, over }]. День берём из самих трат,
// поэтому об одном и том же не напоминаем каждый раз заново
function limitDays(data, period) {
  const days = new Map();
  const ops = within(data, period).filter((o) => isKind(o, 'expense')).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const total = limitTotal(data, period);
  const list = budgetLimits(data, period).filter((x) => !x.category.archived)
    .map((x) => ({ name: x.category.name, limit: x.limit, fits: (o) => categoryOf(o) === x.category.id }));
  if (total?.whole) list.push({ name: 'Всего на месяц', limit: total.limit, fits: () => true });
  for (const { name, limit, fits } of list) {
    let spent = 0;
    let near;
    let over;
    for (const o of ops) {
      if (!fits(o)) continue;
      spent += worth(o);
      if (spent >= limit * NEAR) near ??= o.date;
      if (spent > limit) over ??= o.date;
    }
    for (const date of new Set([near, over].filter(Boolean))) days.set(date, [...(days.get(date) ?? []), { name, over: date === over }]);
  }
  return days;
}

function limitWords(items, named) {
  const over = items.every((x) => x.over);
  const title = items.length > 1 ? `Лимиты на исходе: ${items.length}` : over ? 'Лимит превышен' : 'Лимит почти исчерпан';
  if (!named) return { title, body: 'Какой — видно в Iron Budget, в «Бюджете».' };
  return items.length > 1 ? { title, body: items.map((x) => x.name).join(', ') } : { title: `${title}: ${items[0].name}`, body: 'Подробности — в «Бюджете».' };
}

// 1-го числа — о прошедшем месяце. Суммы — какими были, когда приложение открывали последний раз
function monthWords(data, month, sums) {
  const name = MONTHS[month.slice(5) - 1].toLowerCase();
  const ops = inMonth(data, month);
  const { income, expense } = totals(ops);
  return { title: `Итоги месяца: ${name}`, body: sums && (income || expense) ? `Доход ${formatMoney(income)}, расход ${formatMoney(expense)}.` : 'Посмотрите в Iron Budget, куда ушли деньги.' };
}

export function reminders(data, settings, now) {
  const today = toDate(now);
  const last = addDays(today, AHEAD);
  const repeat = Number(settings.repeat);
  const rep = repeat ? { rep: { every: REPEAT_EVERY, times: repeat } } : {};
  const list = [];
  for (const [date, items] of deadlines(data, today, last)) {
    for (const before of new Set([0, Number(settings.before)])) {
      const { title, body } = words(items, before, settings.names === 'full');
      list.push({ id: `plan@${date}-${before}`, at: moment(addDays(date, -before), settings.time), title: title.slice(0, 200), body: body.slice(0, 300), ...rep });
    }
  }
  if (settings.daily === 'on') {
    // Сегодня уже что-то записано — напоминать незачем
    for (let date = data.operations.some((o) => o.date === today) || quietDay(data, today) === 'done' ? addDays(today, 1) : today; date <= last; date = addDays(date, 1)) {
      list.push({ id: `daily@${date}`, at: moment(date, settings.dailyTime), title: 'Запишите траты за сегодня', body: 'Если что-то потратили, добавьте, пока помните.' });
    }
  }
  if (settings.monthly !== 'off' && data.operations.length) {
    for (let date = today; date <= last; date = addDays(date, 1)) {
      if (!date.endsWith('-01')) continue;
      list.push({ id: `month@${date}`, at: moment(date, settings.time), ...monthWords(data, previousMonth(monthOf(date)), settings.monthly === 'sums') });
    }
  }
  if (settings.limits !== 'off') {
    const period = periodOf(data, today);
    // Утром следующего дня: в самом приложении предупреждение видно сразу
    for (const [day, items] of limitDays(data, period)) {
      const date = addDays(day, 1);
      if (date > period.to) continue;
      const { title, body } = limitWords(items, settings.limits === 'full');
      list.push({ id: `limit@${date}`, at: moment(date, settings.time), title: title.slice(0, 200), body: body.slice(0, 300) });
    }
  }
  return list.filter((r) => r.at > now.getTime()).sort((a, b) => a.at - b.at).slice(0, LIMIT);
}
