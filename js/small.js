// На что уходит мелочь: небольшие траты, которые повторяются часто. Поодиночке незаметны, за год — заметная сумма.
import { addDays } from './dates.js';
import { isOn } from './features.js';
import { isSpent } from './stats.js';

const SMALL = 30000; // до 300 ₴ за раз
const TIMES = 6; // реже — случайность
const RARE = 20; // раз в месяц — это подписка или счёт, а не мелочь
const SHOW = 5;
const plain = (s) => s.trim().toLowerCase().replaceAll('ё', 'е');
const upper = (s) => s[0].toUpperCase() + s.slice(1);

export function smalls(data, today) {
  if (!isOn(data, 'small')) return null;
  const [year, month] = [addDays(today, -364), addDays(today, -29)];
  const names = new Map(data.categories.map((c) => [c.id, c]));
  const past = data.operations.filter((o) => isSpent(o) && o.base && o.date <= today);
  const groups = new Map();
  for (const o of past) {
    if (o.plan || o.base > SMALL || o.date < year) continue;
    const key = plain(o.note) || `=${o.categoryId}`;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  const sum = (ops) => ops.reduce((s, o) => s + o.base, 0);
  const rows = [...groups.values()].flatMap((list) => {
    const ops = list.sort((a, b) => (a.date < b.date ? -1 : 1));
    const span = (new Date(ops.at(-1).date) - new Date(ops[0].date)) / 86400000;
    if (ops.length < TIMES || span / (ops.length - 1) > RARE) return [];
    const last = ops.at(-1);
    const note = last.note.trim();
    const category = names.get(last.categoryId);
    return [{ name: note ? upper(note) : category.name, category, times: ops.length, year: sum(ops), month: sum(ops.filter((o) => o.date >= month)), filter: note ? { text: note } : { categoryId: category.id } }];
  }).sort((a, b) => b.year - a.year).slice(0, SHOW);
  if (!rows.length) return null;
  // Записей меньше чем за год — говорим, с какого дня
  const first = past.map((o) => o.date).sort()[0];
  return { rows, since: first > year ? first : null, year: rows.reduce((s, r) => s + r.year, 0) };
}
