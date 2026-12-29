// Находит запись по словам: «атб», «атб 300», «кофе за вчера». Новые — первыми.
import { split, same, takeAmount, takeDate, wordsOf } from './quick.js';
import { spoken } from './spoken.js';
import { categoryOf } from './stats.js';

export function findOperations(data, words, today) {
  const rest = spoken(split(words.map((w) => w.raw).join(' ')));
  const size = rest.length;
  const date = takeDate(rest, today);
  const dated = rest.length < size;
  const sum = takeAmount(rest);
  const lows = rest.flatMap((w) => wordsOf(w.low));
  if (!dated && !sum && !lows.length) return [];
  const names = (o) => [...wordsOf(o.note), ...wordsOf(data.categories.find((c) => c.id === categoryOf(o))?.name ?? '')];
  const fits = data.operations.map((o, i) => [o, i]).filter(([o]) => (!dated || o.date === date) && (!sum || o.amount === sum.minor) && lows.every((x) => names(o).some((w) => same(w, x))));
  const late = ([o]) => (o.date > today ? 1 : 0); // записанное на будущее — в последнюю очередь
  return fits.sort((a, b) => late(a) - late(b) || (a[0].date < b[0].date ? 1 : a[0].date > b[0].date ? -1 : b[1] - a[1])).map(([o]) => o);
}
