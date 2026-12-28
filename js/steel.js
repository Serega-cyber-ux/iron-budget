// «Закалка»: чем больше дней учёта, тем крепче металл. Пропуски уровень не снижают.
import { addDays } from './dates.js';
import { CALM } from './settings.js';

export const LEVELS = [
  { name: 'Руда', from: 0 },
  { name: 'Железо', from: 7 },
  { name: 'Сталь', from: 30 },
  { name: 'Дамаск', from: 90 },
  { name: 'Булат', from: 180 },
  { name: 'Титан', from: 365 },
];

// День учёта — в нём есть запись или отмечено, что трат не было
export function steelState(data, today) {
  const days = new Set(data.operations.map((o) => o.date).filter((d) => d <= today));
  for (const { id, value } of data.settings) {
    if (id.startsWith(CALM)) for (let d = value.from; d <= value.to && d <= today; d = addDays(d, 1)) days.add(d);
  }
  const at = LEVELS.findLastIndex((l) => days.size >= l.from);
  const next = LEVELS[at + 1] ?? null;
  return { days: days.size, at, level: LEVELS[at], next, left: next ? next.from - days.size : 0, share: next ? (days.size - LEVELS[at].from) / (next.from - LEVELS[at].from) : 1 };
}

// Название нового уровня, если его принесла именно эта правка
export function levelUp(before, after, today) {
  const [a, b] = [steelState(before, today), steelState(after, today)];
  return b.at > a.at ? b.level.name : '';
}
