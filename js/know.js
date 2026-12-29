// Вопросы о деньгах вообще: курс, хватит ли до конца месяца, сколько уходит в обычную неделю или день.
import { addDays, shortDay } from './dates.js';
import { forecast } from './forecast.js';
import { formatMoney, fromBase, rateInput, toBase } from './money.js';
import { currencyWord, takeAmount } from './quick.js';
import { categoryOf, isKind, rateOf, worth } from './stats.js';

const kind = 'answer';
const SIGN = { UAH: '₴', USD: '$', EUR: '€' };
const ASKED = /^(какой|какая|який|яка|сейчас|зараз|сегодня|сьогодні|сколько|скільки|стоит|коштує|почем|один|одна|валют[аы]?|будет|буде|это|це|по|в|у|курсу|курс)$/;
const LASTS = /^(хватит|вистачить|останется|залишиться|останеться)$/;
const NOW = /^(трачу|тратим|уходит|витрачаю|витрачаємо|йде)$/;
const WEEKS = 8;
const DAYS = 30;

const noRate = (currency) => ({ kind, title: `Курс ${SIGN[currency]}`, facts: [], note: 'Курс ещё не задан. Он загружается сам, когда есть интернет, или впишите его в «Ещё» → «Курсы валют».' });

function rate(data, words) {
  const has = (rule) => words.some((w) => rule.test(w.low));
  const money = words.map((w) => (currencyWord(w.low) ? { ...w, low: SIGN[currencyWord(w.low)] } : w));
  if (!has(/\d/)) {
    if (!has(/^(курсу?|стоит|коштує|почем)$/) || !words.every((w) => ASKED.test(w.low) || currencyWord(w.low))) return null;
    const named = [...new Set(words.map((w) => currencyWord(w.low)).filter((c) => c && c !== 'UAH'))];
    if (!named.length && !has(/^(курсу?|валют)/)) return null;
    const list = named.length ? named : ['USD', 'EUR'];
    const known = list.filter((c) => rateOf(data, c));
    if (!known.length) return noRate(list[0]);
    return { kind, title: 'Курс к гривне', facts: known.map((c) => [`1 ${SIGN[c]}`, `${rateInput(rateOf(data, c))} ₴`]), note: 'По этому курсу приложение считает ваши счета.' };
  }
  // «100 долларов в гривнах»
  const rest = money.filter((w) => !ASKED.test(w.low));
  const sum = takeAmount(rest);
  if (!sum?.minor || sum.several || !sum.currency || rest.length !== 1) return null;
  const to = currencyWord(rest[0].low);
  if (!to || to === sum.currency) return null;
  for (const c of [sum.currency, to]) if (c !== 'UAH' && !rateOf(data, c)) return noRate(c);
  const base = sum.currency === 'UAH' ? sum.minor : toBase(sum.minor, rateOf(data, sum.currency));
  const got = to === 'UAH' ? base : fromBase(base, rateOf(data, to));
  return { kind, title: 'По нынешнему курсу', facts: [[formatMoney(sum.minor, sum.currency), formatMoney(got, to)]], note: [sum.currency, to].filter((c) => c !== 'UAH').map((c) => `1 ${SIGN[c]} — ${rateInput(rateOf(data, c))} ₴`).join(', ') };
}

function enough(data, today) {
  const title = 'Хватит ли до конца месяца';
  const f = forecast(data, today);
  if (f.missing) return { kind, title, facts: [], note: `Пока не знаю, сколько вы обычно тратите. Нужно хотя бы ${f.missing.need} дней с записями за последний месяц, сейчас таких: ${f.missing.known}.` };
  const row = (name, value) => (value ? [[name, `${value > 0 ? '+' : '−'}${formatMoney(Math.abs(value))}`]] : []);
  return {
    kind, title,
    facts: [['Сейчас', formatMoney(f.now)], ...row('Записано на будущее', f.future), ...row('Доходы по плану', f.income), ...row('Платежи по плану', -f.expense), ...row(`Обычные траты, дней: ${f.days}`, -f.usual), [`Останется к ${shortDay(f.end)}`, formatMoney(f.left)]],
    note: f.left < 0 ? '⚠ Если тратить как обычно, денег не хватит.' : 'Если тратить как обычно, хватит.',
  };
}

export function knowAnswer(data, words, today, { topic, SPENT, STOP, MEAN, LAST, same, wordsOf }) {
  const has = (rule) => words.some((w) => rule.test(w.low));
  const money = rate(data, words);
  if (money) return money;
  if (has(/\d/)) return null;
  if (has(LASTS) && !has(SPENT)) {
    const known = /^(чи|ли|мне|мені|у|меня|мене|денег|деньги|грошей|гроші|до|к|ко|на|сколько|скільки|конца|концу|кінця|кінцю|месяц|месяца|місяць|місяця|этот|цей|этого|цього|мы|нам)$/;
    if (words.every((w) => LASTS.test(w.low) || known.test(w.low))) return enough(data, today);
  }
  const week = has(/^(неделю|неделе|недели|тиждень|тижня)$/);
  const day = has(/^(день|дня)$/);
  if (!(week || day) || !has(/^(сколько|скільки)$/) || has(LAST) || has(/^(эт|ці|цей|цьо)/) || !(has(NOW) || (has(MEAN) && has(SPENT)))) return null;
  const rest = words.filter((w) => ![SPENT, STOP, MEAN, NOW, /^(сколько|скільки|недел|тиж|день|дня|обычно|зазвичай)/].some((r) => r.test(w.low)));
  const { lows, chosen } = topic(data, rest, 'expense');
  const fits = (o) => !lows.length || (chosen.length ? chosen.some((c) => c.id === categoryOf(o)) : lows.every((x) => wordsOf(o.note).some((w) => same(w, x))));
  const ops = data.operations.filter((o) => isKind(o, 'expense') && o.date <= today && fits(o));
  const sum = (from, to) => ops.reduce((s, o) => s + (o.date >= from && o.date <= to ? worth(o) : 0), 0);
  const first = data.operations.map((o) => o.date).sort()[0] ?? today;
  const title = ['Обычные траты', chosen.map((c) => c.name).join(', ') || rest.map((w) => w.raw).join(' ')].filter(Boolean).join(': ');
  if (week) {
    const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    let from = monday;
    let count = 0;
    while (count < WEEKS && addDays(from, -7) >= first) { from = addDays(from, -7); count += 1; }
    if (!count) return { kind, title, facts: [], note: 'Среднее появится, когда закончится первая целая неделя с записями.' };
    return {
      kind, title,
      facts: [['В среднем за неделю', formatMoney(Math.round(sum(from, addDays(monday, -1)) / count))], ['Прошлая неделя', formatMoney(sum(addDays(monday, -7), addDays(monday, -1)))], ['Эта неделя', formatMoney(sum(monday, today))]],
      note: `Целых недель с записями: ${count}.`,
    };
  }
  const start = first > addDays(today, -DAYS) ? first : addDays(today, -DAYS);
  const count = Math.round((new Date(today) - new Date(start)) / 86400000);
  if (count < 7) return { kind, title, facts: [], note: 'Среднее появится, когда наберётся неделя записей.' };
  return { kind, title, facts: [['В среднем за день', formatMoney(Math.round(sum(start, addDays(today, -1)) / count))], ['Сегодня', formatMoney(sum(today, today))]], note: `Считаю по последним дням: ${count}. Крупные траты тоже входят.` };
}
