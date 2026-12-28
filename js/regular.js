// Ищет траты и доходы, которые повторяются каждый месяц, но ещё не занесены в регулярные платежи.
import { addDays, dayOf, nextDate } from './dates.js';
import { fits } from './data.js';
import { baseOf } from './plans.js';
import { currencyOf } from './edit.js';
import { setting } from './settings.js';
import { rateOf } from './stats.js';
import { riseOf } from './price.js';

const LOOK = 130; // за сколько дней смотрим
const TIMES = 3; // столько раз подряд — уже не случайность
export const SALARY = /^(зарплат|зп$|аванс|стипенд|пенси|пенсі|оклад)/i; // тут хватит двух раз
const LATE = 40; // дольше не повторялось — подписку отменили
const NEAR = 0.25; // цена могла немного вырасти
const GAP = [26, 36]; // дней между списаниями
const SHOW = 3;

const plain = (s) => s.trim().toLowerCase();
const between = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

export function findRegular(data, today) {
  const { no } = setting(data, 'regular');
  const groups = new Map();
  for (const o of data.operations) {
    if (o.type === 'transfer' || o.debt || o.refund || !o.amount || o.date > today || o.date < addDays(today, -LOOK)) continue;
    // Без комментария узнаём по одинаковой сумме
    const key = `${o.categoryId}|${o.currency}|${plain(o.note) || (o.type === 'income' ? '=' : `=${o.amount}`)}`;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  const found = [];
  for (const [key, list] of groups) {
    if (no.includes(key) || list.length < 2) continue;
    const ops = list.sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = ops.at(-1);
    const rise = riseOf(ops); // подорожавшая подписка остаётся подпиской
    const steady = ops.every((o, i) => (!i || (between(ops[i - 1].date, o.date) >= GAP[0] && between(ops[i - 1].date, o.date) <= GAP[1]))
      && (Boolean(rise) || Math.abs(o.amount - last.amount) <= last.amount * NEAR));
    if (!steady || between(last.date, today) > LATE) continue;
    const category = data.categories.find((c) => c.id === last.categoryId);
    if (ops.length < TIMES && !(last.type === 'income' && (SALARY.test(category.name) || SALARY.test(last.note.trim())))) continue;
    const account = data.accounts.find((a) => a.id === last.accountId);
    if (category.archived || category.intoId || account.archived || !fits(account, last.currency)) continue;
    const name = last.note.trim() || category.name;
    const known = data.payments.some((p) => p.every !== 'once' && p.type === last.type && (plain(p.name) === plain(name) || (p.categoryId === last.categoryId && p.amount === last.amount && currencyOf(p) === last.currency)));
    if (known) continue;
    // 28-е или 30-е могло быть концом короткого месяца: помним самое позднее число
    const day = dayOf(last.date) >= 28 ? Math.max(...ops.map((o) => dayOf(o.date))) : dayOf(last.date);
    found.push({ key, times: ops.length, payment: {
      archived: false, type: last.type, name, amount: last.amount, accountId: last.accountId, categoryId: last.categoryId,
      every: 'month', next: nextDate(last.date, 'month', day), day,
      ...(last.currency === 'UAH' ? {} : { currency: last.currency }),
    } });
  }
  // Доход важнее: без него прогноз показывает, что денег всё меньше
  const by = (type) => found.filter((x) => x.payment.type === type).sort((a, b) => b.payment.amount - a.payment.amount).slice(0, SHOW);
  return [...by('income').slice(0, 2), ...by('expense')];
}

// Сколько регулярные расходы забирают в месяц: недельные и годовые — в пересчёте
export function perMonth(data) {
  const share = { week: 52 / 12, month: 1, year: 1 / 12 };
  return Math.round(data.payments
    .filter((p) => !p.archived && p.every !== 'once' && p.type === 'expense' && (currencyOf(p) === 'UAH' || rateOf(data, currencyOf(p))))
    .reduce((sum, p) => sum + baseOf(data, p.amount, currencyOf(p)) * share[p.every], 0) / 100) * 100;
}
