// Вопрос в строке быстрого ввода: «сколько потратил на кофе» — ответ сразу, без отчётов и фильтров.
import { MONTHS, addDays, dayLabel, daysIn, monthOf, previousMonth, shortDay } from './dates.js';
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
const MEAN = /^(средн|середн)/;

const nameOf = (month, today) => `${MONTHS[month.slice(5) - 1]}${month.slice(0, 4) === today.slice(0, 4) ? '' : ` ${month.slice(0, 4)}`}`;
const inMonth = (month, today) => [nameOf(month, today), (d) => monthOf(d) === month];
const inYear = (year) => [`${year} год`, (d) => d.slice(0, 4) === year];

// Названный срок убираем из слов. Не назван — месяц и год сразу
function periods(words, today) {
  const cut = (rule) => { const i = words.findIndex((w) => rule.test(w.low)); return i < 0 ? null : words.splice(i, 1)[0]; };
  const has = (rule) => words.some((w) => rule.test(w.low));
  if (cut(/^(сегодня|сьогодні)$/)) return [['Сегодня', (d) => d === today]];
  if (cut(/^(вчера|вчора)$/)) return [['Вчера', (d) => d === addDays(today, -1)]];
  // «за последние 3 месяца», «за 30 дней»
  cut(/^(последн|останн)/);
  const many = words.findIndex((w, i) => /^\d{1,3}$/.test(w.low) && /^(месяц|місяц|дн|день|недел|тижн)/.test(words[i + 1]?.low ?? ''));
  if (many >= 0) {
    const [count, unit] = words.splice(many, 2);
    const n = Number(count.low);
    let start = addDays(today, 1 - n * (/^(недел|тижн)/.test(unit.low) ? 7 : 1));
    if (/^(месяц|місяц)/.test(unit.low)) {
      let month = monthOf(today);
      for (let i = 0; i < n; i += 1) month = previousMonth(month);
      start = addDays(`${month}-${String(Math.min(Number(today.slice(8)), daysIn(month))).padStart(2, '0')}`, 1);
    }
    return [[`С ${start.slice(0, 4) === today.slice(0, 4) ? shortDay(start) : dayLabel(start)}`, (d) => d >= start]];
  }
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
  const mean = about.findIndex((w) => MEAN.test(w.low));
  if (mean >= 0) about.splice(mean, 1);
  const when = mean >= 0 ? [] : periods(about, today);
  const what = about.filter((w) => !STOP.test(w.low));
  const lows = what.flatMap((w) => wordsOf(w.low));
  const list = data.categories.filter((c) => c.type === type);
  const whole = lows.length ? list.find((c) => lows.every((x) => wordsOf(c.name).some((w) => same(w, x)))) : null;
  // «на еду и транспорт» — несколько категорий сразу
  const each = lows.map((x) => list.find((c) => wordsOf(c.name).some((w) => same(w, x))));
  const chosen = whole ? [whole] : lows.length && each.every(Boolean) ? [...new Set(each)] : [];
  const category = chosen.length > 0;
  const fits = (o) => !lows.length || (category ? chosen.some((c) => c.id === categoryOf(o)) : lows.every((x) => wordsOf(o.note).some((w) => same(w, x))));
  const ops = data.operations.filter((o) => isKind(o, type) && o.date <= today && fits(o));
  const named = what.map((w) => w.raw).join(' ');
  const sum = (some) => some.reduce((s, o) => s + worth(o), 0);
  const title = [type === 'income' ? 'Доход' : 'Расход', chosen.map((c) => c.name).join(', ') || named].filter(Boolean).join(': ');
  if (mean >= 0) {
    // Только целые месяцы: первый мог начаться с середины, нынешний ещё идёт. Не больше года
    const first = data.operations.map((o) => o.date).sort()[0];
    const full = [];
    for (let m = previousMonth(monthOf(today)); first && full.length < 12 && (m > monthOf(first) || `${m}-01` === first); m = previousMonth(m)) full.push(m);
    return full.length ? { kind, title, facts: [['В среднем за месяц', formatMoney(Math.round(sum(ops.filter((o) => full.includes(monthOf(o.date)))) / full.length))]], note: `Целых месяцев с записями: ${full.length}.` }
      : { kind, title, facts: [], note: 'Среднее появится, когда закончится первый целый месяц с записями.' };
  }
  const within = ops.filter((o) => when.some(([, inside]) => inside(o.date)));
  return {
    kind,
    title,
    facts: when.map(([label, inside]) => [label, formatMoney(sum(ops.filter((o) => inside(o.date))))]),
    note: !within.length ? (named && !category ? `Записей со словом «${named}» нет.` : 'Записей нет.') : `Записей: ${within.length}.${lows.length && !category ? ' Искал по комментариям.' : ''}`,
    ...(within.length && chosen.length < 2 ? { filter: { type, period: 'all', ...(category ? { categoryId: chosen[0].id } : { text: named }) } } : {}),
  };
}
