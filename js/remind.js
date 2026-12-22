// Что и когда напомнить. Считается заранее на два месяца: столько напоминания
// будут приходить, даже если приложение не открывать.
import { addDays, nextDate, toDate } from './dates.js';
import { debtLeft } from './plans.js';

const AHEAD = 60; // дней
const LIMIT = 300; // сервер принимает не больше 600 за раз

export const BEFORE = [['0', 'В день срока'], ['1', 'И за день'], ['3', 'И за 3 дня']];
export const DAILY = [['off', 'Нет'], ['on', 'Да']];
export const NAMES = [['full', 'С названием'], ['short', 'Без названия']];
export const REPEATS = [['0', 'Не повторять'], ['2', '2 раза'], ['5', '5 раз']];
export const REMIND = { before: '1', time: '09:00', daily: 'off', dailyTime: '21:00', names: 'full', repeat: '0' };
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
    for (let date = p.next; date <= last; date = nextDate(date, p.every, p.day)) {
      add(date, p.type === 'income' ? 'поступление' : 'платёж', p.name);
    }
  }
  for (const d of data.debts.filter((x) => x.date && debtLeft(x) > 0)) {
    add(d.date, d.direction === 'owe' ? 'вернуть долг' : 'вам должны вернуть долг', d.name);
  }
  return days;
}

const WHEN = { 0: 'Сегодня', 1: 'Завтра', 3: 'Через 3 дня' };

// Несколько сроков в один день — одно уведомление, а не пачка
function words(items, before, named) {
  const [{ kind, name }] = items;
  if (items.length === 1) {
    return { title: `${WHEN[before]} ${kind}${named ? `: ${name}` : ''}`, body: 'Нажмите, чтобы открыть Iron Budget.' };
  }
  return { title: `${WHEN[before]} по плану: ${items.length}`, body: named ? items.map((x) => x.name).join(', ') : 'Платежи и долги — в Iron Budget.' };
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
    for (let date = data.operations.some((o) => o.date === today) ? addDays(today, 1) : today; date <= last; date = addDays(date, 1)) {
      list.push({ id: `daily@${date}`, at: moment(date, settings.dailyTime), title: 'Запишите траты за сегодня', body: 'Если что-то потратили, добавьте, пока помните.' });
    }
  }
  return list.filter((r) => r.at > now.getTime()).sort((a, b) => a.at - b.at).slice(0, LIMIT);
}
