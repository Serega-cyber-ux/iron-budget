// Дата операции — строка ГГГГ-ММ-ДД без времени и часового пояса.
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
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
