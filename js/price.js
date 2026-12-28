// Подписка подорожала: каждый месяц списывали одну и ту же сумму, и вдруг она стала больше.
import { addDays } from './dates.js';
import { currencyOf } from './edit.js';
import { isOn } from './features.js';
import { putSetting, setting } from './settings.js';
import { isSpent } from './stats.js';

const LOOK = 400; // за сколько дней смотрим
const FRESH = 62; // о подорожании полугодовой давности говорить поздно
const LATE = 40; // дольше не повторялось — подписку отменили
const GAP = [26, 36]; // дней между списаниями
const plain = (s) => s.trim().toLowerCase();
const between = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

// Прежняя цена и новая; ops — от старых к новым. Свет и газ каждый раз разные: это не подорожание
export function riseOf(ops) {
  const last = ops.at(-1);
  const start = ops.findLastIndex((o) => o.amount !== last.amount) + 1;
  const [first, second] = [ops[start - 1], ops[start - 2]];
  if (!first || !second || first.amount !== second.amount || last.amount <= first.amount) return null;
  const steady = ops.slice(start - 2).every((o, i, list) => !i || (between(list[i - 1].date, o.date) >= GAP[0] && between(list[i - 1].date, o.date) <= GAP[1]));
  return steady ? { before: first.amount, now: last.amount, since: ops[start].date } : null;
}

// all — спросили сами: и давние подорожания, и те, о которых уже сказали
export function rises(data, today, all = false) {
  if (!all && !isOn(data, 'payments')) return [];
  const { seen } = setting(data, 'prices');
  const groups = new Map();
  for (const o of data.operations) {
    if (!isSpent(o) || !o.amount || !o.note.trim() || o.date > today || o.date < addDays(today, -LOOK)) continue;
    const key = `${o.categoryId}|${o.currency}|${plain(o.note)}`;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return [...groups].flatMap(([key, list]) => {
    const ops = list.sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = ops.at(-1);
    const rise = riseOf(ops);
    if (!rise || between(last.date, today) > LATE || (!all && (rise.since < addDays(today, -FRESH) || seen.includes(`${key}|${rise.now}`)))) return [];
    const month = rise.now - rise.before;
    const payment = data.payments.find((p) => !p.archived && p.every === 'month' && plain(p.name) === plain(last.note) && currencyOf(p) === last.currency && p.amount === rise.before) ?? null;
    return [{ ...rise, key: `${key}|${rise.now}`, name: last.note.trim(), currency: last.currency, month, year: month * 12, payment }];
  }).sort((a, b) => b.month - a.month);
}

export const sawRise = (x) => (data) => putSetting('prices', { seen: [...setting(data, 'prices').seen, x.key] })(data);
