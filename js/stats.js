import { dayOf, daysIn, monthOf, previousMonth } from './dates.js';
import { moneyInput, toBase } from './money.js';
import { setting } from './settings.js';

// Возврат за покупку приходит на счёт, как доход, но в отчётах уменьшает расход своей категории:
// в записи refund — номер этой категории
export const categoryOf = (o) => o.refund ?? o.categoryId;
export const worth = (o) => (o.refund ? -o.base : o.base);
const kindOf = (o) => (o.refund ? 'expense' : o.type);
const sum = (ops) => ops.reduce((total, o) => total + worth(o), 0);

// Деньги, данные или взятые в долг, меняют остаток, но это не доход и не расход
export const isKind = (o, type) => kindOf(o) === type && !o.debt;
// Сами траты, без возвратов: по ним судим о привычках
export const isSpent = (o) => isKind(o, 'expense') && !o.refund;

export function totals(ops) {
  const income = sum(ops.filter((o) => isKind(o, 'income')));
  const expense = sum(ops.filter((o) => isKind(o, 'expense')));
  return { income, expense };
}

// Остаток на каждом счёте в его валюте: начальный плюс все операции
export function accountBalances(data) {
  const left = new Map(data.accounts.map((a) => [a.id, a.start]));
  const currency = new Map(data.accounts.map((a) => [a.id, a.currency]));
  // Сумма операции в валюте счёта
  const sumFor = (o, id) => {
    if (currency.get(id) === o.currency) return o.amount;
    return currency.get(id) === 'UAH' ? o.base : o.toAmount;
  };
  const add = (id, value) => left.set(id, left.get(id) + value);
  for (const o of data.operations) {
    add(o.accountId, o.type === 'income' ? sumFor(o, o.accountId) : -sumFor(o, o.accountId));
    if (o.type === 'transfer') add(o.toAccountId, sumFor(o, o.toAccountId));
  }
  return left;
}

// Движения по счёту за месяц — в валюте счёта. Записанное на будущее ещё не случилось
const LAST_MOVES = 5;
export function accountMoves(data, id, month, today) {
  const ops = data.operations.filter((o) => o.date <= today && (o.accountId === id || o.toAccountId === id));
  const left = (list) => accountBalances({ ...data, operations: list }).get(id);
  const now = ops.filter((o) => monthOf(o.date) === month);
  const start = left(ops.filter((o) => monthOf(o.date) < month));
  const came = now.filter((o) => (o.type === 'transfer' ? o.toAccountId === id : o.type === 'income'));
  const zero = left([]);
  return {
    start, end: left(ops.filter((o) => monthOf(o.date) <= month)),
    came: left(came) - zero, gone: zero - left(now.filter((o) => !came.includes(o))),
    count: ops.length, last: byDay(ops).flatMap(([, list]) => list).slice(0, LAST_MOVES),
  };
}

export const rateOf = (data, currency) => setting(data, 'rates')[currency] ?? null;
// Валюты счетов, для которых курс не задан: в общий остаток они не входят
// Вложенное в общий остаток не входит: потратить его сразу нельзя (см. invest.js)
export const isInvest = (account) => account.kind === 'invest';
export const missingRates = (data) => [...new Set(data.accounts.filter((a) => !isInvest(a)).map((a) => a.currency))]
  .filter((c) => c !== 'UAH' && !rateOf(data, c));

// Общий остаток в гривне по текущему курсу
export function balance(data) {
  const left = accountBalances(data);
  return data.accounts.filter((a) => !isInvest(a)).reduce((sum, a) => sum
    + (a.currency === 'UAH' ? left.get(a.id) : toBase(left.get(a.id), rateOf(data, a.currency) ?? 0)), 0);
}

export const inMonth = (data, month) => data.operations.filter((o) => monthOf(o.date) === month);

// Месяцы, где есть операции, и текущий
export function months(data, today) {
  return [...new Set([monthOf(today), ...data.operations.map((o) => monthOf(o.date))])].sort();
}

export function byCategory(data, ops, type) {
  const spent = new Map();
  for (const o of ops) if (isKind(o, type)) spent.set(categoryOf(o), (spent.get(categoryOf(o)) ?? 0) + worth(o));
  return data.categories
    // Вернули больше, чем потратили: в списке расходов такой категории нет, в сумме возврат учтён
    .filter((c) => spent.get(c.id) > 0)
    .map((c) => ({ category: c, total: spent.get(c.id) }))
    .sort((a, b) => b.total - a.total);
}

export function limits(data, ops) {
  const spent = new Map();
  for (const o of ops) if (isKind(o, 'expense')) spent.set(categoryOf(o), (spent.get(categoryOf(o)) ?? 0) + worth(o));
  return data.categories
    .filter((c) => c.type === 'expense' && c.limit)
    .map((c) => ({ category: c, spent: spent.get(c.id) ?? 0, left: c.limit - (spent.get(c.id) ?? 0) }));
}

// Дни от новых к старым; внутри дня — тоже последние записи сверху
export function byDay(ops) {
  const days = new Map();
  for (const o of ops) days.set(o.date, [o, ...(days.get(o.date) ?? [])]);
  return [...days].sort(([a], [b]) => (a < b ? 1 : -1));
}

export function summary(data) {
  const dates = data.operations.map((o) => o.date).sort();
  return { count: dates.length, from: dates[0], to: dates.at(-1), balance: balance(data) };
}

// С чем сравнивать месяц: идущий — с теми же днями прошлого, закончившийся — с прошлым целиком
export function comparison(data, month, today) {
  const previous = previousMonth(month);
  const partial = month === monthOf(today);
  // Первые три дня сравнивать не с чем: одна покупка даёт сотни процентов
  const early = partial && dayOf(today) < 4;
  const last = partial ? Math.min(dayOf(today), daysIn(previous)) : daysIn(previous);
  const upTo = (ops) => (partial ? ops.filter((o) => dayOf(o.date) <= dayOf(today)) : ops);
  // Записи начались посреди прошлого месяца: «расход вырос на 425%» было бы неправдой
  const first = data.operations.reduce((a, o) => (!a || o.date < a ? o.date : a), '');
  const since = first > `${previous}-03` && monthOf(first) === previous ? first : null;
  return { early, since, previous, last, full: last === daysIn(previous), now: upTo(inMonth(data, month)), before: upTo(inMonth(data, previous)) };
}

// Из-за чего расход изменился: категория с самой большой разницей в ту же сторону. null — новости нет
const NEWS = 10000; // меньше 100 ₴ — не новость
export function biggestChange(data, { early, since, now, before }) {
  if (early || since || !before.length) return null;
  const by = new Map();
  for (const [ops, sign] of [[now, 1], [before, -1]]) for (const o of ops) if (isKind(o, 'expense')) by.set(categoryOf(o), (by.get(categoryOf(o)) ?? 0) + sign * worth(o));
  const total = [...by.values()].reduce((s, x) => s + x, 0);
  if (Math.abs(total) < NEWS) return null;
  const [id, diff] = [...by].sort((a, b) => (b[1] - a[1]) * Math.sign(total))[0];
  const category = data.categories.find((c) => c.id === id);
  return category && diff * Math.sign(total) >= NEWS ? { category, by: diff } : null;
}

// Расход по дням месяца: [сумма за 1-е, за 2-е, …]
export function daily(data, month) {
  const days = Array(daysIn(month)).fill(0);
  for (const o of inMonth(data, month)) if (isKind(o, 'expense')) days[dayOf(o.date) - 1] += worth(o);
  return days.map((x) => Math.max(0, x)); // вернули больше, чем потратили в этот день
}

export function monthFacts(data, month, today) {
  const until = (last) => balance({ ...data, operations: data.operations.filter((o) => last(monthOf(o.date))) });
  const ops = inMonth(data, month);
  const current = month === monthOf(today);
  const passed = current ? dayOf(today) : daysIn(month);
  const spent = totals(current ? ops.filter((o) => o.date <= today) : ops).expense;
  return {
    start: until((m) => m < month),
    end: until((m) => m <= month),
    average: month > monthOf(today) ? null : Math.round(spent / passed),
    top: ops.filter((o) => isSpent(o) && o.base).sort((a, b) => b.base - a.base).slice(0, 5),
  };
}

// --- Год ---

export const yearOf = (date) => date.slice(0, 4);
export const years = (data, today) => [...new Set([yearOf(today), ...data.operations.map((o) => yearOf(o.date))])].sort();

// what — 'expense', 'income' или номер категории
const matches = (what) => (o) => !o.debt && (kindOf(o) === what || categoryOf(o) === what);
export const monthly = (data, year, what) => byMonth(data, year, what).map((x) => Math.max(0, x));
function byMonth(data, year, what) {
  const sums = Array(12).fill(0);
  const fits = matches(what);
  for (const o of data.operations) if (yearOf(o.date) === year && fits(o)) sums[o.date.slice(5, 7) - 1] += worth(o);
  return sums;
}

// Идущий год сравниваем с теми же днями прошлого, закончившийся — целиком
export function yearFacts(data, year, today) {
  const past = String(year - 1).padStart(4, '0');
  const partial = year === yearOf(today);
  // Записи начались посреди прошлого года: и в этом году берём только с того же дня, иначе всё «выросло» в разы
  const start = data.operations.filter((o) => o.type !== 'transfer' && !o.debt).map((o) => o.date).sort()[0];
  const since = start && yearOf(start) === past && start.slice(5) > '01-01' ? start : null;
  const upTo = (y) => (o) => yearOf(o.date) === y && (!partial || o.date.slice(5) <= today.slice(5)) && (!since || o.date.slice(5) >= since.slice(5));
  const ops = data.operations.filter((o) => yearOf(o.date) === year);
  const now = data.operations.filter(upTo(year));
  const before = data.operations.filter(upTo(past));
  const had = new Map(byCategory(data, before, 'expense').map((x) => [x.category.id, x.total]));
  const has = new Map(byCategory(data, now, 'expense').map((x) => [x.category.id, x.total]));
  const shifts = data.categories.map((category) => ({ category, now: has.get(category.id) ?? 0, before: had.get(category.id) ?? 0 }))
    .map((x) => ({ ...x, by: x.now - x.before })).filter((x) => x.by);
  // Средний месяц — только по законченным, начиная с первого, где есть записи
  const first = ops.map((o) => monthOf(o.date)).sort()[0];
  const full = first ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((m) => m >= first && m < monthOf(today)) : [];
  const spent = byMonth(data, year, 'expense');
  const costly = Math.max(...spent);
  return {
    early: partial && today.slice(5) < '01-04', past, partial, had, hasPast: before.some((o) => o.type !== 'transfer'),
    whole: totals(ops), now: totals(now), before: totals(before),
    ahead: ops.some((o) => partial && o.date > today && o.type !== 'transfer' && !o.debt && o.base),
    expenses: byCategory(data, ops, 'expense'),
    more: shifts.filter((x) => x.by > 0).sort((a, b) => b.by - a.by).slice(0, 3),
    less: shifts.filter((x) => x.by < 0).sort((a, b) => a.by - b.by).slice(0, 3),
    average: full.length ? Math.round(full.reduce((sum, m) => sum + spent[m.slice(5) - 1], 0) / full.length) : null,
    since,
    costly: costly > 0 ? spent.indexOf(costly) : null,
  };
}

export const noFilter = () => ({ text: '', type: '', categoryId: '', accountId: '', period: 'auto' });
// Слова ищем по всем записям, а просто фильтр показывает выбранный месяц
// Период 'dates' приходит с вопросом «сколько потратил за выходные»: dates = { label, inside(дата, запись) }
export const isEverywhere = (f) => ['all', 'dates'].includes(f.period) || (f.period === 'auto' && Boolean(f.text.trim()));
export const isFiltered = (f) => Boolean(f.text.trim() || f.type || f.categoryId || f.accountId || ['all', 'dates'].includes(f.period));

const plain = (text) => text.toLowerCase().replaceAll('ё', 'е');

// Все слова запроса должны найтись в комментарии, категории, счёте или сумме
export function search(data, month, filter) {
  const names = new Map([...data.categories, ...data.accounts].map((x) => [x.id, x.name]));
  const everywhere = isEverywhere(filter);
  const words = plain(filter.text).split(/\s+/).filter(Boolean);
  return data.operations.filter((o) => {
    if (!everywhere && monthOf(o.date) !== month) return false;
    if (filter.period === 'dates' && !filter.dates.inside(o.date, o)) return false;
    if (filter.type && !isKind(o, filter.type)) return false;
    if (filter.categoryId && (o.debt || categoryOf(o) !== filter.categoryId)) return false;
    if (filter.accountId && o.accountId !== filter.accountId && o.toAccountId !== filter.accountId) return false;
    if (!words.length) return true;
    const where = plain([o.refund ? 'возврат' : '', o.note, names.get(categoryOf(o)), names.get(o.accountId), names.get(o.toAccountId),
      moneyInput(o.amount), moneyInput(o.amount).replace(',', '.')].filter(Boolean).join(' '));
    return words.every((w) => where.includes(w));
  });
}
