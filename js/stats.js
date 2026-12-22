import { monthOf } from './dates.js';

const sum = (ops) => ops.reduce((total, o) => total + o.base, 0);

export function totals(ops) {
  const income = sum(ops.filter((o) => o.type === 'income'));
  const expense = sum(ops.filter((o) => o.type === 'expense'));
  return { income, expense, balance: income - expense };
}

export const inMonth = (data, month) => data.operations.filter((o) => monthOf(o.date) === month);

// Месяцы, где есть операции, и текущий
export function months(data, today) {
  return [...new Set([monthOf(today), ...data.operations.map((o) => monthOf(o.date))])].sort();
}

export function byCategory(data, ops, type) {
  const spent = new Map();
  for (const o of ops) if (o.type === type) spent.set(o.categoryId, (spent.get(o.categoryId) ?? 0) + o.base);
  return data.categories
    .filter((c) => spent.get(c.id) > 0)
    .map((c) => ({ category: c, total: spent.get(c.id) }))
    .sort((a, b) => b.total - a.total);
}

export function limits(data, ops) {
  const spent = new Map(byCategory(data, ops, 'expense').map((x) => [x.category.id, x.total]));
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
  return { count: dates.length, from: dates[0], to: dates.at(-1), balance: totals(data.operations).balance };
}
