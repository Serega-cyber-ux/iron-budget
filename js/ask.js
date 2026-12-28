// Вопрос в строке быстрого ввода: «сколько потратил на кофе» — ответ сразу, без отчётов и фильтров.
import { MONTHS, addDays, monthOf, previousMonth, shortDay } from './dates.js';
import { allowance } from './budget.js';
import { formatMoney } from './money.js';
import { isOn } from './features.js';
import { debtTotals } from './plans.js';
import { same, split, wordsOf } from './quick.js';
import { balance, categoryOf, isKind, worth } from './stats.js';

const HOW = /^(сколько|скільки)$/;
const SPENT = /^(потрат|витрат|трачу|тратим|ушло|ушел|уходит|пішло|расход|витрач|стоил)/;
const EARNED = /^(заработ|получил|пришло|доход|зароб|отрима)/;
const LEFT = /^(осталось|остаток|залишилось|денег|грошей|баланс)$/;
const CAN = /^(можно|можна)$/;
const DEBT = /^(должен|должна|должны|винен|винна|винні)$/;
const STOP = /^(а|ну|я|ми|мы|мне|мені|у|меня|мене|на|за|в|во|с|со|из|з|по|и|та|і|всего|вообще|уже|вже|денег|грошей|гривен|гривень|мой|моя|был|было|рублей|это|этот|этом|эту|этой|цей|цьому|цього|год|году|года|рік|році|року|месяц|месяце|месяца|місяць|місяці|місяця|время|час|весь|всё|все)$/;
const NAMED = [/^(январ|січ)/, /^(феврал|лют)/, /^(март|марта|берез)/, /^(апрел|квіт)/, /^(май|мая|мае|трав)/, /^(июн|черв)/, /^(июл|лип)/, /^(август|серп)/, /^(сентябр|верес)/, /^(октябр|жовт)/, /^(ноябр|листопад)/, /^(декабр|груд)/];
const LAST = /^(прошл|минул)/;

const nameOf = (month, today) => `${MONTHS[month.slice(5) - 1]}${month.slice(0, 4) === today.slice(0, 4) ? '' : ` ${month.slice(0, 4)}`}`;
const inMonth = (month, today) => [nameOf(month, today), (d) => monthOf(d) === month];
const inYear = (year) => [`${year} год`, (d) => d.slice(0, 4) === year];

// Названный срок убираем из слов. Не назван — месяц и год сразу
function periods(words, today) {
  const cut = (rule) => { const i = words.findIndex((w) => rule.test(w.low)); return i < 0 ? null : words.splice(i, 1)[0]; };
  const has = (rule) => words.some((w) => rule.test(w.low));
  if (cut(/^(сегодня|сьогодні)$/)) return [['Сегодня', (d) => d === today]];
  if (cut(/^(вчера|вчора)$/)) return [['Вчера', (d) => d === addDays(today, -1)]];
  const last = cut(LAST);
  if (cut(/^(недел|тижд|тижн)/)) {
    const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7) - (last ? 7 : 0));
    const sunday = addDays(monday, 6);
    return [[`${shortDay(monday)} – ${shortDay(sunday)}`, (d) => d >= monday && d <= sunday]];
  }
  const named = words.findIndex((w) => NAMED.some((m) => m.test(w.low)));
  if (named >= 0) {
    const n = String(NAMED.findIndex((m) => m.test(words[named].low)) + 1).padStart(2, '0');
    const given = words.findIndex((w) => /^20\d{2}$/.test(w.low));
    const year = given >= 0 ? words[given].low : null;
    words.splice(named, 1);
    if (year) words.splice(words.findIndex((w) => w.low === year), 1);
    // Без года — ближайший такой месяц, который уже был
    const month = `${year ?? (`${today.slice(0, 4)}-${n}` <= monthOf(today) ? today.slice(0, 4) : Number(today.slice(0, 4)) - 1)}-${n}`;
    return [inMonth(month, today)];
  }
  if (has(/^(год|году|года|рік|році|року)$/)) return [inYear(String(Number(today.slice(0, 4)) - (last ? 1 : 0)))];
  const year = cut(/^20\d{2}$/);
  if (year) return [inYear(year.low)];
  if (has(/^(месяц|месяце|месяца|місяць|місяці|місяця)$/)) return [inMonth(last ? previousMonth(monthOf(today)) : monthOf(today), today)];
  if (has(/^(время|час)$/)) return [['За всё время', () => true]];
  return [inMonth(monthOf(today), today), inYear(today.slice(0, 4))];
}

// null — это не вопрос. Иначе { title, facts: [[что, сколько]], note, filter }
export function parseAsk(data, text, today) {
  const words = split(text);
  const at = words.findIndex((w) => HOW.test(w.low));
  if (at < 0 || at > 1) return null;
  words.splice(at, 1);
  const has = (rule) => words.some((w) => rule.test(w.low));
  const kind = 'answer';
  if (has(CAN)) {
    const a = isOn(data, 'budget') && allowance(data, today);
    return a ? { kind, title: 'Можно потратить', facts: [['Сегодня', formatMoney(a.today)], ...(a.next === null ? [] : [['Дальше в день', formatMoney(a.next)]])], note: '' } : null;
  }
  if (has(DEBT) && isOn(data, 'debts')) {
    const { owe, owed } = debtTotals(data);
    return { kind, title: 'Долги', facts: [['Вам должны', formatMoney(owed)], ['Вы должны', formatMoney(owe)]], note: '' };
  }
  const type = has(EARNED) ? 'income' : 'expense';
  if (!has(EARNED) && !has(SPENT)) return has(LEFT) ? { kind, title: 'Остаток', facts: [['Сейчас', formatMoney(balance({ ...data, operations: data.operations.filter((o) => o.date <= today) }))]], note: '' } : null;

  const about = words.filter((w) => !SPENT.test(w.low) && !EARNED.test(w.low));
  const when = periods(about, today);
  const what = about.filter((w) => !STOP.test(w.low));
  const lows = what.flatMap((w) => wordsOf(w.low));
  const category = lows.length ? data.categories.find((c) => c.type === type && lows.every((x) => wordsOf(c.name).some((w) => same(w, x)))) : null;
  const fits = (o) => !lows.length || (category ? categoryOf(o) === category.id : lows.every((x) => wordsOf(o.note).some((w) => same(w, x))));
  const ops = data.operations.filter((o) => isKind(o, type) && o.date <= today && fits(o));
  const named = what.map((w) => w.raw).join(' ');
  const within = ops.filter((o) => when.some(([, inside]) => inside(o.date)));
  return {
    kind,
    title: [type === 'income' ? 'Доход' : 'Расход', category?.name ?? named].filter(Boolean).join(': '),
    facts: when.map(([label, inside]) => [label, formatMoney(ops.filter((o) => inside(o.date)).reduce((s, o) => s + worth(o), 0))]),
    note: !within.length ? (named && !category ? `Записей со словом «${named}» нет.` : 'Записей нет.') : `Записей: ${within.length}.${lows.length && !category ? ' Искал по комментариям.' : ''}`,
    ...(within.length ? { filter: { type, period: 'all', ...(category ? { categoryId: category.id } : { text: named }) } } : {}),
  };
}
