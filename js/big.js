// Вопросы о крупном: самая большая трата, самый дорогой месяц, траты больше суммы, что подорожало, сколько подписок.
import { MONTHS, monthOf, previousMonth, shortDay } from './dates.js';
import { currencyOf } from './edit.js';
import { isOn } from './features.js';
import { formatMoney } from './money.js';
import { active } from './plans.js';
import { rises } from './price.js';
import { takeAmount } from './quick.js';
import { perMonth } from './regular.js';
import { categoryOf, isKind, worth } from './stats.js';

const TOP = 5;
const LIST = 8;
const YEAR = 12;
const kind = 'answer';
const NOUN = /^(трат[аыу]?|покупк[аиу]?|покупок|расход[ыа]?|витрат[аиу]?)$/;
const BIGGEST = /^(найбільш|найдорожч|крупнейш)/;
const VERY = /^сам(ая|ые|ый|ую|ых|ой|ым)$/;
const LARGE = /^(больш|крупн|дорог)/;
const MONTH = /^(месяц|місяц)/;
const WHICH = /^(каком|какой|якому|який)$/;
const OVER = /^(больше|более|дороже|свыше|крупнее|більше|більш|понад|дорожче)$/;
const FILLER = /^(сколько|скільки|какая|какие|какой|каком|какую|яка|які|який|якому|покажи|показать|покажіть|найди|знайди|были|была|всего|больше|найбільше|самая|самые|самый|чем|ніж|у|меня|мои|все)$/;
const upper = (s) => s[0].toUpperCase() + s.slice(1);

export function bigAnswer(data, words, today, { periods, topic, SPENT, STOP, same, wordsOf }) {
  const has = (rule) => words.some((w) => rule.test(w.low));
  // Остались ли слова о том, на что: «на еду»
  const about = (list) => {
    const rest = list.filter((w) => ![NOUN, BIGGEST, VERY, LARGE, MONTH, FILLER, OVER, SPENT, STOP].some((r) => r.test(w.low)));
    if (rest.some((w) => /\d/.test(w.low))) return null;
    const { lows, chosen } = topic(data, rest, 'expense');
    const fits = (o) => !lows.length || (chosen.length ? chosen.some((c) => c.id === categoryOf(o)) : lows.every((x) => wordsOf(o.note).some((w) => same(w, x))));
    return { name: rest.map((w) => w.raw).join(' '), ops: data.operations.filter((o) => isKind(o, 'expense') && worth(o) > 0 && o.date <= today && fits(o)) };
  };
  const row = (o) => [`${upper(o.note.trim() || data.categories.find((c) => c.id === categoryOf(o))?.name || 'Трата')}, ${shortDay(o.date)}`, formatMoney(worth(o))];
  const down = (list) => [...list].sort((a, b) => worth(b) - worth(a));
  const superlative = has(BIGGEST) || words.some((w, i) => VERY.test(w.low) && LARGE.test(words[i + 1]?.low ?? ''));

  if (has(MONTH) && ((has(WHICH) && has(SPENT) && (has(/^найбільше$/) || (has(/^больше$/) && has(/^всего$/)))) || (superlative && has(/^(дорог|найдорожч|затратн)/)))) {
    const year = words.find((w) => /^20\d{2}$/.test(w.low))?.low;
    const x = about(words.filter((w) => w.low !== year));
    if (!x) return null;
    const months = [];
    if (year) for (let i = 1; i <= YEAR; i += 1) months.push(`${year}-${String(i).padStart(2, '0')}`);
    else for (let m = monthOf(today); months.length < YEAR; m = previousMonth(m)) months.push(m);
    const rows = months.map((m) => [m, x.ops.filter((o) => monthOf(o.date) === m).reduce((s, o) => s + worth(o), 0)]).filter(([, sum]) => sum > 0).sort((a, b) => b[1] - a[1]);
    return {
      kind, title: `Самые дорогие месяцы${x.name ? `: ${x.name}` : ''}`,
      facts: rows.slice(0, TOP).map(([m, sum]) => [`${MONTHS[m.slice(5) - 1]}${m.slice(0, 4) === today.slice(0, 4) ? '' : ` ${m.slice(0, 4)}`}`, formatMoney(sum)]),
      note: !rows.length ? 'Записей нет.' : months.includes(monthOf(today)) ? `${year ? `За ${year} год` : 'За последние 12 месяцев'}. Нынешний месяц ещё идёт.` : `За ${year} год.`,
    };
  }
  if (superlative && has(NOUN)) {
    const list = [...words];
    const [[label, inside]] = periodOf(list, today, periods);
    const x = about(list);
    if (!x) return null;
    const rows = down(x.ops.filter((o) => inside(o.date))).slice(0, TOP);
    return { kind, title: `Самые большие траты: ${label}`, facts: rows.map(row), note: rows.length ? '' : 'Трат за это время нет.' };
  }
  const over = words.findIndex((w) => OVER.test(w.low));
  if (over >= 0 && /\d/.test(words[over + 1]?.low ?? '') && (has(NOUN) || has(SPENT))) {
    const list = words.filter((_, i) => i !== over);
    const [[label, inside]] = periodOf(list, today, periods);
    const sum = takeAmount(list);
    if (!sum || sum.several || (sum.currency && sum.currency !== 'UAH')) return null;
    const x = about(list);
    if (!x) return null;
    const rows = down(x.ops.filter((o) => inside(o.date) && worth(o) > sum.minor));
    const more = rows.length - LIST;
    return {
      kind, title: `Траты больше ${formatMoney(sum.minor)}: ${label}`,
      facts: rows.length ? [...rows.slice(0, LIST).map(row), ['Всего', formatMoney(rows.reduce((s, o) => s + worth(o), 0))]] : [],
      note: !rows.length ? 'Таких трат нет.' : more > 0 ? `Показаны ${LIST} самых больших, ещё ${more} — в сумме.` : '',
    };
  }
  if (has(/^(подорож)/) && has(/^(что|що|какие|какая|які|яка)$/)) {
    const list = rises(data, today, true);
    const only = list.length === 1;
    return {
      kind, title: 'Что подорожало', facts: list.slice(0, LIST).map((x) => [x.name, `${formatMoney(x.before, x.currency)} → ${formatMoney(x.now, x.currency)}`]),
      note: !list.length ? 'За последний год не нашёл. Замечаю траты, которые каждый месяц были одинаковыми, а потом стали больше.'
        : only ? `С ${shortDay(list[0].since)}. Это +${formatMoney(list[0].month, list[0].currency)} в месяц, или ${formatMoney(list[0].year, list[0].currency)} в год.`
          : list.every((x) => x.currency === 'UAH') ? `Вместе это +${formatMoney(list.reduce((s, x) => s + x.month, 0))} в месяц, или ${formatMoney(list.reduce((s, x) => s + x.year, 0))} в год.` : '',
    };
  }
  if (has(/^(сколько|скільки)$/) && has(/^(подпис|підпис)/) && !has(SPENT) && isOn(data, 'payments')) {
    const list = active(data).filter((p) => p.every !== 'once' && p.type === 'expense').sort((a, b) => b.amount - a.amount);
    const per = { week: 'в неделю', month: 'в месяц', year: 'в год' };
    return {
      kind, title: list.length ? `Регулярных платежей: ${list.length}` : 'Регулярных платежей нет',
      facts: list.length ? [...list.slice(0, LIST).map((p) => [p.name, `${formatMoney(p.amount, currencyOf(p))} ${per[p.every]}`]), ['Всего в месяц', formatMoney(perMonth(data))]] : [],
      note: !list.length ? 'Добавьте подписки в «Планах» или напишите, например: «netflix 349 каждый месяц».' : list.length > LIST ? `Ещё ${list.length - LIST} — в «Планах».` : '',
    };
  }
  return null;
}

// «За год» — год, не названо ничего — идущий месяц
const periodOf = (list, today, periods) => periods(list, today).slice(0, 1);
