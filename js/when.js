// Даты словами, которых не понимает обычная запись: будущие («через неделю», «до июня») и отрезки («с 1 по 15 декабря»).
import { addDays, dayLabel, dayOf, daysIn, isDate, monthOf, nextDate, previousMonth, shortDay } from './dates.js';

export const NAMED = [/^(январ|січ)/, /^(феврал|лют)/, /^(март|марта|берез)/, /^(апрел|квіт)/, /^(май|мая|мае|маю|трав)/, /^(июн|черв)/, /^(июл|лип)/, /^(август|серп)/, /^(сентябр|верес)/, /^(октябр|жовт)/, /^(ноябр|листопад)/, /^(декабр|груд)/];
export const WEEK = [/^(воскресенье|неділю|вс)$/, /^(понедельник|понеділок|пн)$/, /^(вторник|вівторок|вт)$/, /^(среду|среда|середу|ср)$/, /^(четверг|четвер|чт)$/, /^(пятницу|пятница|п['’]?ятницю|пт)$/, /^(субботу|суббота|суботу|сб)$/];
const pad = (n) => String(n).padStart(2, '0');
const monthAt = (word) => NAMED.findIndex((m) => m.test(word ?? '')) + 1;
const dayOfWeek = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
const COUNT = /^(числа|число|числу)$/;
const NTH = /^(\d{1,2})(-?(го|е))?$/;
const DOTS = /^(\d{1,2})\.(\d{2})(?:\.(\d{4}|\d{2}))?$/;

// Число и месяц со слова at: { day, month, year, count }. month 0 — не назван
function readDay(words, at) {
  const low = words[at]?.low ?? '';
  const dots = DOTS.exec(low);
  if (dots && Number(dots[2]) <= 12 && Number(dots[2])) return { day: Number(dots[1]), month: Number(dots[2]), year: dots[3] ? Number(dots[3].length === 2 ? `20${dots[3]}` : dots[3]) : 0, count: 1, exact: true };
  const nth = NTH.exec(low);
  if (!nth || !Number(nth[1]) || Number(nth[1]) > 31) return null;
  const month = monthAt(words[at + 1]?.low);
  if (month) {
    const year = /^20\d{2}$/.test(words[at + 2]?.low ?? '') ? Number(words[at + 2].low) : 0;
    return { day: Number(nth[1]), month, year, count: 2, exact: true };
  }
  const named = COUNT.test(words[at + 1]?.low ?? '');
  return { day: Number(nth[1]), month: 0, year: 0, count: named ? 2 : 1, exact: named || Boolean(nth[2]) };
}

// --- Будущее ---

const PREP = /^(до|к|ко|в|во|на|через|за|о|об)$/;
const AHEAD = new Map(Object.entries({ сегодня: 0, сьогодні: 0, завтра: 1, послезавтра: 2, післязавтра: 2 }));
const YEARS = 30;
const NUMBER = /\d/;

function later(date, unit, n) {
  if (/^(день|дня|дней|дні|днів)$/.test(unit)) return addDays(date, n);
  if (/^(недел|тижд|тижн)/.test(unit)) return addDays(date, n * 7);
  const months = /^(месяц|місяц)/.test(unit) ? n : /^(полгода|півроку)$/.test(unit) ? 6 : /^(год|года|лет|рік|роки|років)$/.test(unit) ? n * 12 : 0;
  if (!months || months > YEARS * 12) return null;
  let next = date;
  for (let i = 0; i < months; i += 1) next = nextDate(next, 'month', dayOf(date));
  return next;
}
// Ближайший такой день, который ещё не прошёл
function coming({ day, month, year }, today) {
  if (year) { const d = `${year}-${pad(month)}-${pad(day)}`; return isDate(d) && d >= today ? d : null; }
  if (month) {
    const y = Number(today.slice(0, 4));
    return [0, 1, 2, 3, 4].map((n) => `${y + n}-${pad(month)}-${pad(day)}`).find((d) => isDate(d) && d >= today) ?? null;
  }
  for (let m = monthOf(today); ; m = monthOf(nextDate(`${m}-01`, 'month', 1))) {
    const d = `${m}-${pad(Math.min(day, daysIn(m)))}`;
    if (d >= today) return d;
  }
}

// Возвращает будущую дату и убирает её слова из строки. null — дата не названа
export function takeComing(words, today) {
  const numbers = words.filter((w) => NUMBER.test(w.low)).length;
  const take = (at, count, date) => {
    const from = PREP.test(words[at - 1]?.low ?? '') ? at - 1 : at;
    words.splice(from, at + count - from);
    return date;
  };
  for (let i = 0; i < words.length; i += 1) {
    const { low } = words[i];
    const before = words[i - 1]?.low ?? '';
    const next = words[i + 1]?.low ?? '';
    const until = /^(до|к|ко)$/.test(before);
    if (AHEAD.has(low)) return take(i, 1, addDays(today, AHEAD.get(low)));
    if (/^(через|за)$/.test(before)) {
      const many = /^\d{1,3}$/.test(low);
      const date = later(today, many ? next : low, many ? Number(low) : 1);
      if (date) return take(i, many ? 2 : 1, date);
    }
    if (until && /^(конца|концу|кінця)$/.test(low)) {
      if (/^(года|року)$/.test(next)) return take(i, 2, `${today.slice(0, 4)}-12-31`);
      if (/^(месяца|місяця)$/.test(next)) return take(i, 2, `${monthOf(today)}-${daysIn(monthOf(today))}`);
    }
    if (until && /^(нового|новому)$/.test(low) && /^(года|году|року)$/.test(next)) return take(i, 2, `${today.slice(0, 4)}-12-31`);
    const season = until ? [/^(весн)/, /^(лет[ау]|літ[ау])/, /^(осен|осін)/, /^(зим)/].findIndex((r) => r.test(low)) : -1;
    if (season >= 0) return take(i, 1, coming({ day: 1, month: 3 * season + 3 }, today));
    const day = readDay(words, i);
    if (day && (day.exact || until && !NUMBER.test(next)) && (!DOTS.test(low) || PREP.test(before) || numbers > 1)) {
      // «5 января 2000» — это сумма, а не год
      const now = Number(today.slice(0, 4));
      const dated = day.year && (DOTS.test(low) || (day.year >= now && day.year < now + YEARS && numbers > 2));
      const date = coming(dated ? day : { ...day, year: 0 }, today);
      if (date) return take(i, day.count + (dated && !DOTS.test(low) ? 1 : 0), date);
    }
    const month = until ? monthAt(low) : 0;
    if (month) {
      const year = /^20\d{2}$/.test(next) && numbers > 1 ? Number(next) : 0;
      const date = coming({ day: 1, month, year }, today);
      if (date) return take(i, year ? 2 : 1, date);
    }
    const week = WEEK.findIndex((d) => d.test(low));
    if (week >= 0) return take(i, 1, addDays(today, ((week - dayOfWeek(today) + 6) % 7) + 1));
  }
  return null;
}

// --- Прошлое: [подпись, подходит ли дата] ---

const FROM = /^(с|со|з|із|от|від)$/;
const TILL = /^(по|до)$/;
function named(a, b, today) {
  const short = (d) => (d.slice(0, 4) === today.slice(0, 4) ? shortDay(d) : dayLabel(d));
  return a === b ? short(a) : monthOf(a) === monthOf(b) ? `${dayOf(a)} – ${short(b)}` : `${short(a)} – ${short(b)}`;
}
const range = (a, b, today) => [named(a, b, today), (d) => d >= a && d <= b];

// «с ноября», «по декабрь» — целые месяцы
const edge = (words, at) => readDay(words, at) ?? (monthAt(words[at]?.low) ? { day: 0, month: monthAt(words[at].low), year: 0, count: 1, exact: true } : null);

export function takeRange(words, today) {
  const year = Number(today.slice(0, 4));
  const make = (y, month, day, last) => { const m = `${y}-${pad(month)}`; return `${m}-${pad(day || (last ? daysIn(m) : 1))}`; };
  for (let i = 0; i < words.length; i += 1) {
    if (!FROM.test(words[i].low)) continue;
    const a = edge(words, i + 1);
    if (!a) continue;
    const at = i + 1 + a.count + (a.year && a.count === 2 ? 1 : 0);
    const b = TILL.test(words[at]?.low ?? '') ? edge(words, at + 1) : null;
    if (!b && !a.exact) continue;
    // Месяц назван один раз — он общий; не назван совсем — нынешний, а если ещё не наступил, прошлый
    let month = a.month || b?.month || Number(today.slice(5, 7));
    let from = a.year || b?.year || year;
    if (!a.year && b?.year && b.month < month) from -= 1;
    if (!a.year && !b?.year && make(from, month, a.day) > today) {
      if (a.month || b?.month) from -= 1;
      else [from, month] = previousMonth(monthOf(today)).split('-').map(Number);
    }
    // «с 25 по 5»: началось в прошлом месяце
    if (!a.month && b && !b.month && b.day < a.day) [from, month] = previousMonth(monthOf(today)).split('-').map(Number);
    const start = make(from, month, a.day);
    if (!isDate(start)) continue;
    const count = b ? at + 1 + b.count + (b.year && b.count === 2 ? 1 : 0) - i : at - i;
    if (!b) {
      words.splice(i, count);
      return [`С ${named(start, start, today)}`, (d) => d >= start];
    }
    const over = !a.month && !b.month && b.day < a.day;
    const to = b.month || (over ? month % 12 + 1 : month);
    const end = make(b.year || (to < month ? from + 1 : from), to, b.day, true);
    if (!isDate(end) || end < start) continue;
    words.splice(i, count);
    return range(start, end, today);
  }
  // Один день: «15 декабря», «5 числа», «в пятницу»
  for (let i = 0; i < words.length; i += 1) {
    const week = WEEK.findIndex((d) => d.test(words[i].low));
    if (week >= 0) {
      const date = addDays(today, -((dayOfWeek(today) - week + 7) % 7));
      words.splice(i, 1);
      return range(date, date, today);
    }
    const day = readDay(words, i);
    if (!day?.exact) continue;
    let [y, m] = [day.year || year, day.month || Number(today.slice(5, 7))];
    if (!day.year && make(y, m, day.day) > today) {
      if (day.month) y -= 1;
      else [y, m] = previousMonth(monthOf(today)).split('-').map(Number);
    }
    const date = make(y, m, day.day);
    if (!isDate(date)) continue;
    words.splice(i, day.count + (day.year && day.count === 2 ? 1 : 0));
    return range(date, date, today);
  }
  return null;
}

// Выходные: идущие или последние прошедшие. «Прошлые» отличаются, только если выходные идут сейчас
export function weekend(today, last) {
  const now = dayOfWeek(today);
  const saturday = addDays(today, -((now + 1) % 7) - (last && (now === 6 || now === 0) ? 7 : 0));
  return range(saturday, addDays(saturday, 1), today);
}
