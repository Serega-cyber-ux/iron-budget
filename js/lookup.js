// Поиск словами: «покажи атб», «что купил вчера». И привычки: «когда последний раз», «сколько раз», «как часто», «средний чек».
import { dayLabel, shortDay } from './dates.js';
import { formatMoney } from './money.js';
import { takeAmount } from './quick.js';
import { categoryOf, isKind, isSpent, worth } from './stats.js';

const kind = 'answer';
const SHOW = /^(покажи|покажите|показать|покажіть|найди|найти|знайди|знайти|поищи|ищи)$/;
const WHAT = /^(что|що)$/;
const DID = /^(купил[аи]?|покупал[аи]?|покупаю|купляв|купляла|купив|купила|купували|купував|купувала|был[аои]?|був|була|були|бываю|ходил[аи]?|хожу|ходив|ходжу|ездил[аи]?|езжу|їздив|їжджу|платил[аи]?|плачу|платив|заказывал[аи]?|заказываю|замовляв|замовляла|замовляю|брал[аи]?|беру|брав)$/;
const WORDS = /^(траты|трату|трат|расход|расходы|расходов|витрати|витрат|доход|доходы|доходов|доходи|доходів|запись|записи|записей|записів|операции|операцій|операції|покупки|покупок|все|всі|мне|мені|я|мы|ми|последние|последний|останні|останній|раз|раза|разів|рази|чек|чека|средний|середній|когда|коли|сколько|скільки|как|як|часто|давно)$/;
const LIST = 8;
const DAY = 86400000;
const upper = (s) => s[0].toUpperCase() + s.slice(1);
const many = (n, one, few, lots) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : lots}`;
const days = (n) => many(n, 'день', 'дня', 'дней');
const between = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);

export function lookAnswer(data, words, today, { periods, topic, SPENT, EARNED, STOP, same, wordsOf }) {
  const has = (rule) => words.some((w) => rule.test(w.low));
  const first = words[0]?.low ?? '';
  const show = SHOW.test(first);
  const what = WHAT.test(first) && words.slice(1, 4).some((w) => DID.test(w.low));
  const last = has(/^(когда|коли)$/) && has(/^(последний|останній)$/) && has(/^раз$/);
  const times = has(/^(сколько|скільки)$/) && has(/^(раз|разів)$/);
  const often = /^(как|як)$/.test(first) && words[1]?.low === 'часто';
  const cheque = has(/^(средний|середній)$/) && has(/^чека?$/);
  if (!(show || what || last || times || often || cheque)) return null;

  const list = words.filter((w) => !SHOW.test(w.low) && !WHAT.test(w.low));
  const income = has(/^(доход|доходы|доходов|доходи|доходів)$/) || list.some((w) => EARNED.test(w.low));
  const outcome = !income && (what || has(/^(трат|расход|витрат|покуп)/));
  const when = periods(list, today);
  const dated = when.length === 1;
  const sum = show ? takeAmount(list) : null;
  if (list.some((w) => /\d/.test(w.low)) || sum?.several) return null;
  const about = list.filter((w) => ![WORDS, DID, STOP, SPENT, EARNED].some((r) => r.test(w.low)));
  const name = about.map((w) => w.raw).join(' ');
  // О чём: категория расхода, слова в комментарии или категория дохода
  const { lows, chosen } = topic(data, about, 'expense');
  const noted = (o) => lows.every((x) => wordsOf(o.note).some((w) => same(w, x)));
  const past = data.operations.filter((o) => o.date <= today && (show || (!o.debt && o.type !== 'transfer')));
  const by = (cats) => past.filter((o) => cats.some((c) => c.id === categoryOf(o)));
  let ops = past;
  if (lows.length) {
    ops = chosen.length ? by(chosen) : past.filter(noted);
    if (!ops.length) ops = by(topic(data, about, 'income').chosen);
  }
  if (income) ops = ops.filter((o) => isKind(o, 'income'));
  if (outcome) ops = ops.filter(isSpent);
  if (sum) ops = ops.filter((o) => o.amount === sum.minor);
  const nothing = (title) => ({ kind, title, facts: [], note: name || sum ? `Не нашёл записей «${[name, sum && formatMoney(sum.minor)].filter(Boolean).join(' ')}».` : 'Записей нет.' });
  const shown = (some, label) => ({ filter: { period: 'dates', dates: { label, inside: (d, o) => ids.has(o.id) } }, ids: new Set(some.map((o) => o.id)) });
  let ids = new Set();
  const filterTo = (some, label) => { const x = shown(some, label); ids = x.ids; return some.length ? { filter: x.filter } : {}; };
  const byDate = (some) => [...some].map((o, i) => [o, i]).sort((a, b) => (a[0].date < b[0].date ? 1 : a[0].date > b[0].date ? -1 : b[1] - a[1])).map(([o]) => o);
  const title = (o) => upper(o.note.trim() || data.categories.find((c) => c.id === categoryOf(o))?.name || (o.type === 'transfer' ? 'Перевод' : 'Запись'));
  const day = (date) => (date.slice(0, 4) === today.slice(0, 4) ? shortDay(date) : dayLabel(date));

  if (show || what) {
    const found = byDate(dated ? ops.filter((o) => when[0][1](o.date)) : ops);
    if (!found.length) return dated ? { ...nothing('Записей нет'), note: `${when[0][0]}: ${name ? `«${name}» не нашёл.` : 'записей нет.'}` } : nothing('Записей нет');
    const spent = found.filter((o) => isKind(o, 'expense')).reduce((s, o) => s + worth(o), 0);
    const label = [name && `«${name}»`, sum && formatMoney(sum.minor), dated && when[0][0]].filter(Boolean).join(', ') || 'Все записи';
    return {
      kind, title: `Найдено записей: ${found.length}`,
      facts: found.slice(0, LIST).map((o) => [`${title(o)}, ${day(o.date)}`, `${o.type === 'income' ? '+' : o.type === 'expense' ? '−' : ''}${formatMoney(o.amount, o.currency)}`]),
      note: [found.length > LIST ? `Показаны последние ${LIST}.` : '', found.length > 1 && spent > 0 ? `Расход вместе: ${formatMoney(spent)}.` : ''].filter(Boolean).join(' '),
      ...filterTo(found, label),
    };
  }

  // Привычки — о покупках; возвраты и доходы не считаем, если спросили не о доходе
  const earned = income || (ops.length > 0 && ops.every((o) => isKind(o, 'income')));
  const own = byDate(ops.filter((o) => (earned ? isKind(o, 'income') : isSpent(o))));
  const suffix = name ? `: ${name}` : '';
  if (last) {
    const heading = `Последний раз${suffix}`;
    const [now, before] = own;
    if (!now) return nothing(heading);
    const ago = between(now.date, today);
    return {
      kind, title: heading,
      facts: [['Последний раз', `${day(now.date)}, ${ago === 0 ? 'сегодня' : ago === 1 ? 'вчера' : `${days(ago)} назад`}`], ['Сумма', formatMoney(now.amount, now.currency)], ...(before ? [['До этого', `${day(before.date)}, ${formatMoney(before.amount, before.currency)}`]] : [])],
      note: '', ...filterTo(own, name ? `«${name}»` : 'Все записи'),
    };
  }
  if (times) {
    if (!own.length) return nothing(`Сколько раз${suffix}`);
    return { kind, title: `Сколько раз${suffix}`, facts: when.map(([label, inside]) => [label, many(own.filter((o) => inside(o.date)).length, 'раз', 'раза', 'раз')]), note: 'Считаю по записям.', ...filterTo(own.filter((o) => when.some(([, inside]) => inside(o.date))), [name && `«${name}»`, dated && when[0][0]].filter(Boolean).join(', ') || 'Все записи') };
  }
  if (often) {
    const dates = [...new Set(own.map((o) => o.date))];
    if (dates.length < 3) return { kind, title: `Как часто${suffix}`, facts: [], note: own.length ? 'Пока мало записей: нужно хотя бы три разных дня.' : nothing('').note };
    const gap = Math.max(1, Math.round(between(dates.at(-1), dates[0]) / (dates.length - 1)));
    return { kind, title: `Как часто${suffix}`, facts: [['В среднем', gap === 1 ? 'каждый день' : `раз в ${days(gap)}`], ['Последний раз', day(dates[0])]], note: `Разных дней с записями: ${dates.length}.`, ...filterTo(own, name ? `«${name}»` : 'Все записи') };
  }
  const some = dated ? own.filter((o) => when[0][1](o.date)) : own;
  if (!some.length) return nothing(`Средний чек${suffix}`);
  return { kind, title: `Средний чек${suffix}`, facts: [['Средний чек', formatMoney(Math.round(some.reduce((s, o) => s + worth(o), 0) / some.length))], ['Покупок', String(some.length)]], note: dated ? `${when[0][0]}.` : 'За всё время.', ...filterTo(some, [name && `«${name}»`, dated && when[0][0]].filter(Boolean).join(', ') || 'Все записи') };
}
