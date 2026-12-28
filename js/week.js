// Итог прошлой недели. Неделя — с понедельника по воскресенье.
import { addDays } from './dates.js';
import { allowance } from './budget.js';
import { isOn } from './features.js';
import { unknownDays } from './pause.js';
import { putSetting, setting } from './settings.js';
import { byCategory, totals } from './stats.js';

const SHOWN = 3; // дня в начале недели: понедельник, вторник, среда
const passed = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const monday = (date) => addDays(date, -passed(date));

// Учёт начат только что: по одной-двум вчерашним записям итог не подвести
const ENOUGH = 3;
export const barely = (data, ops, from) => !data.operations.some((o) => o.date <= from) && new Set(ops.map((o) => o.date)).size < ENOUGH;

export function weekReport(data, today) {
  const start = monday(today);
  if (passed(today) >= SHOWN || setting(data, 'week').closed === start) return null;
  const [from, to, past] = [addDays(start, -7), addDays(start, -1), addDays(start, -14)];
  const within = (a, b) => data.operations.filter((o) => o.date >= a && o.date <= b);
  const ops = within(from, to);
  const spent = totals(ops).expense;
  if (!spent || barely(data, ops, from)) return null;
  const lost = unknownDays(data, today);
  const count = (first) => Array.from({ length: 7 }, (_, i) => addDays(first, i)).filter(lost).length;
  const unknown = count(from);
  // Сравнивать честно, только если обе недели записаны целиком
  const before = totals(within(past, addDays(from, -1))).expense;
  const whole = before && !unknown && !count(past) && data.operations.some((o) => o.date <= past);
  const a = isOn(data, 'budget') ? allowance(data, today) : null;
  return { from, to, spent, unknown, before: whole ? before : null, top: byCategory(data, ops, 'expense').slice(0, 3), perDay: a && a.norm };
}

export const closeWeek = (today) => putSetting('week', { closed: monday(today) });
