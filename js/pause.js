// Перерыв в записях: несколько дней подряд, про которые ничего не известно.
// Пока человек не допишет траты или не скажет, что их не было, это не «дни без трат».
import { addDays, dayOf, shortDay } from './dates.js';
import { CALM, putSetting, setting } from './settings.js';

const LONG = 3; // дней подряд, считая сегодняшний
const between = (from, to) => Math.round((new Date(to) - new Date(from)) / 86400000) + 1;

export function daysWord(n) {
  const [ten, last] = [n % 100, n % 10];
  return `${n} ${ten > 10 && ten < 15 ? 'дней' : last === 1 ? 'день' : last > 1 && last < 5 ? 'дня' : 'дней'}`;
}
export const pauseDates = ({ from, to }) => (from === to ? shortDay(to) : `${from.slice(0, 7) === to.slice(0, 7) ? dayOf(from) : `${shortDay(from)} `}–${from.slice(0, 7) === to.slice(0, 7) ? '' : ' '}${shortDay(to)}`);

// Все перерывы от первой записи до сегодня
export function gaps(data, today) {
  const dates = [...new Set(data.operations.map((o) => o.date).filter((d) => d <= today))].sort();
  if (!dates.length) return [];
  const known = [...dates.map((d) => ({ from: d, to: d })), ...data.settings.filter((s) => s.id.startsWith(CALM)).map((s) => s.value)]
    .sort((a, b) => (a.from < b.from ? -1 : 1));
  const list = [];
  let last = dates[0];
  const note = (next) => {
    const days = between(last, next) - 2;
    if (days >= LONG) list.push({ from: addDays(last, 1), to: addDays(next, -1), days });
  };
  for (const { from, to } of known) {
    if (from > today || to <= last) continue;
    if (from > last) note(from);
    last = to;
  }
  if (last < today) note(addDays(today, 1));
  return list;
}

// Дни перерывов — для проверки «этот день известен?»
export function unknownDays(data, today) {
  const list = gaps(data, today);
  return (date) => list.some((g) => g.from <= date && date <= g.to);
}

// Сегодня без трат: null — траты есть, 'ask' — можно отметить, 'done' — уже отмечено
export function quietDay(data, today) {
  if (!data.operations.length || data.operations.some((o) => o.date === today && o.type === 'expense' && !o.debt)) return null;
  return data.settings.some((s) => s.id.startsWith(CALM) && s.value.from <= today && today <= s.value.to) ? 'done' : 'ask';
}
export const markQuiet = (today) => putSetting(`${CALM}${today}`, { from: today, to: today });

// О чём спросить сейчас. Сегодняшняя запись пропуск не объясняет, поэтому в тот же день ещё спрашиваем
export function pauseNow(data, today) {
  const last = gaps(data, today).at(-1);
  const { seen } = setting(data, 'pause');
  return last && last.to >= addDays(today, -1) && !(seen && last.from <= seen) ? last : null;
}

// Больше не спрашивать об этом перерыве. Вчерашним днём: завтра может начаться новый
export const sawPause = (today) => putSetting('pause', { seen: addDays(today, -1) });

// Трат не было. Сегодняшний день ещё не закончился
export function calm({ from, to }, today) {
  const yesterday = addDays(today, -1);
  return putSetting(`${CALM}${from}`, { from, to: to < yesterday ? to : yesterday });
}
