// «Что оплатить завтра», «какие платежи на этой неделе», «когда платить за интернет».
import { addDays, dayLabel, daysIn, monthOf, nextDate, shortDay } from './dates.js';
import { currencyOf } from './edit.js';
import { isOn } from './features.js';
import { formatMoney } from './money.js';
import { active, planned } from './plans.js';
import { same, wordsOf } from './quick.js';
import { NAMED, takeComing } from './when.js';

const kind = 'answer';
const PAY = /^(оплатить|оплачивать|заплатить|платить|платеж|платежи|платежей|платежа|сплатити|сплачувати|заплатити|платити|платіж|платежі|платежів)$/;
const ASK = /^(что|що|какие|какой|які|який|когда|коли|сколько|скільки|покажи|есть|є|мои|мої|платежи|платежі)$/;
const PAST = /^(осталось|залишилось|был|были|було|прошл.*|минул.*)$/;
const FILLER = /^(за|на|в|во|у|по|и|до|к|мне|мені|я|мы|ли|чи|надо|нужно|треба|потрібно|еще|ще|будут|будет|скоро|ближайш.*|найближч.*|будущ.*|майбутн.*|эт.*|цей|цьому|цього|ці|месяц.*|місяц.*|недел.*|тижд.*|тижн.*|следующ.*|наступн.*)$/;
const SOON = 30;
const LIST = 10;

export function dueAnswer(data, words, today) {
  if (!ASK.test(words[0]?.low ?? '') || !words.some((w) => PAY.test(w.low)) || words.some((w) => PAST.test(w.low))) return null;
  const title = 'Платежи';
  if (!isOn(data, 'payments')) return { kind, title, facts: [], note: '«Будущие платежи» выключены. Включите их в «Ещё» → «Функции приложения».' };
  const has = (rule) => words.some((w) => rule.test(w.low));
  const day = (date) => (date.slice(0, 4) === today.slice(0, 4) || date <= addDays(today, 180) ? shortDay(date) : dayLabel(date));
  const next = has(/^(следующ|наступн)/);
  const month = words.findIndex((w, i) => NAMED.some((m) => m.test(w.low)) && !/\d/.test(words[i - 1]?.low ?? '') && !/^(до|к)$/.test(words[i - 1]?.low ?? ''));
  let from = today;
  let to = null;
  let label = '';
  if (has(/^(недел|тижд|тижн)/)) {
    const sunday = addDays(today, (7 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7);
    [from, to, label] = next ? [addDays(sunday, 1), addDays(sunday, 7), 'на следующей неделе'] : [today, sunday, 'на этой неделе'];
  } else if (has(/^(месяц|місяц)/)) {
    const m = next ? monthOf(nextDate(`${monthOf(today)}-01`, 'month', 1)) : monthOf(today);
    [from, to, label] = [next ? `${m}-01` : today, `${m}-${daysIn(m)}`, next ? 'в следующем месяце' : 'в этом месяце'];
  } else if (month >= 0) {
    const [word] = words.splice(month, 1);
    const n = String(NAMED.findIndex((m) => m.test(word.low)) + 1).padStart(2, '0');
    const year = Number(today.slice(0, 4));
    const m = `${`${year}-${n}` < monthOf(today) ? year + 1 : year}-${n}`;
    [from, to, label] = [m === monthOf(today) ? today : `${m}-01`, `${m}-${daysIn(m)}`, `${word.raw}`];
  } else {
    const until = words.some((w) => /^(до|к)$/.test(w.low));
    const date = takeComing(words, today);
    if (date) [from, to, label] = [until ? today : date, date, `${until ? 'до ' : ''}${day(date)}`];
  }
  const about = words.filter((w) => !ASK.test(w.low) && !PAY.test(w.low) && !FILLER.test(w.low));
  if (about.some((w) => /\d/.test(w.low))) return null;
  const name = about.map((w) => w.raw).join(' ');
  const lows = about.flatMap((w) => wordsOf(w.low));
  const fits = (p) => p.type === 'expense' && lows.every((x) => wordsOf(p.name).some((w) => same(w, x)));
  const all = active(data).filter((p) => p.type === 'expense');
  if (!all.length) return { kind, title, facts: [], note: 'Платежей пока нет. Добавьте строкой, например: «напомни интернет 300 5 января».' };
  if (lows.length && !all.some(fits)) return { kind, title, facts: [], note: `Платежа «${name}» нет.` };
  // Назван один платёж без срока — ближайший день, иначе всё за период. Просроченное ждёт сейчас
  const single = lows.length > 0 && !to;
  const items = planned(data, to ?? (single ? all.filter(fits).map((p) => p.next).sort().at(-1) : addDays(today, SOON)))
    .filter((x) => fits(x.payment) && (single ? x.date === x.payment.next : x.date >= from || (from === today && x.date < today)));
  const total = items.reduce((s, x) => s + (x.base ?? 0), 0);
  const more = items.length - LIST;
  return {
    kind, title: `${title}${label ? `: ${label}` : single ? '' : ': ближайшие 30 дней'}`,
    facts: [
      ...items.slice(0, LIST).map((x) => [`${x.payment.name}, ${x.date < today ? 'ждёт с ' : ''}${day(x.date)}`, formatMoney(x.payment.amount, currencyOf(x.payment))]),
      ...(items.length > 1 ? [['Всего', formatMoney(total)]] : []),
    ],
    note: [!items.length ? 'Платить нечего.' : '', more > 0 ? `Ещё ${more} — в «Планах».` : '', items.some((x) => x.base === null) ? '⚠ Платежи в валюте без курса в сумму не вошли.' : ''].filter(Boolean).join(' '),
  };
}
