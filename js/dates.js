// Дата операции — строка ГГГГ-ММ-ДД без времени и часового пояса.
export const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const OF_MONTH = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const pad = (n) => String(n).padStart(2, '0');

export function isDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

// «Сегодня» — по часам устройства
export const toDate = (now) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
export const monthOf = (date) => date.slice(0, 7);
export const monthLabel = (month) => `${MONTHS[month.slice(5) - 1]} ${month.slice(0, 4)}`;
export const dayLabel = (date) => `${Number(date.slice(8))} ${OF_MONTH[date.slice(5, 7) - 1]} ${date.slice(0, 4)}`;
export const dayOf = (date) => Number(date.slice(8));
export const shortDay = (date) => `${dayOf(date)} ${OF_MONTH[date.slice(5, 7) - 1]}`;
const WEEK = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
export const weekday = (date) => WEEK[new Date(`${date}T00:00:00Z`).getUTCDay()];
export const greeting = (hour) => (hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер');
export const daysIn = (month) => new Date(Date.UTC(month.slice(0, 4), month.slice(5), 0)).getUTCDate();

export function previousMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
}

// Следующий срок. day — число, на которое назначен платёж: 31-е в коротком
// месяце станет последним днём, но потом снова вернётся на 31-е.
export function nextDate(date, every, day) {
  if (every === 'week') return addDays(date, 7);
  const [y, m] = date.split('-').map(Number);
  const month = every === 'year' ? `${y + 1}-${pad(m)}` : m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
  return `${month}-${pad(Math.min(day, daysIn(month)))}`;
}

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Заголовок дня в списке: «Сегодня», «Вчера», «19 декабря, суббота»
export function dayHead(date, today) {
  const near = { [today]: 'Сегодня', [addDays(today, -1)]: 'Вчера', [addDays(today, 1)]: 'Завтра' };
  return near[date] ?? `${date.slice(0, 4) === today.slice(0, 4) ? shortDay(date) : dayLabel(date)}, ${weekday(date)}`;
}

// Для поля формы: «21 декабря, сегодня»; чужой год пишем
export function dateWords(date, today) {
  if (!date) return 'Не указана';
  const near = { [today]: 'сегодня', [addDays(today, -1)]: 'вчера', [addDays(today, 1)]: 'завтра' };
  return `${date.slice(0, 4) === today.slice(0, 4) ? shortDay(date) : dayLabel(date)}, ${near[date] ?? weekday(date)}`;
}
