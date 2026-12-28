// Итог прошлого месяца — в первые дни нового.
import { addDays, dayOf, daysIn, monthOf, previousMonth } from './dates.js';
import { unknownDays } from './pause.js';
import { putSetting, setting } from './settings.js';
import { barely } from './week.js';
import { byCategory, inMonth, totals } from './stats.js';

const SHOWN = 5; // дней в начале месяца

export function monthReport(data, today) {
  const month = previousMonth(monthOf(today));
  if (dayOf(today) > SHOWN || setting(data, 'monthEnd').closed === month) return null;
  const ops = inMonth(data, month);
  const { income, expense: spent } = totals(ops);
  if (!income && !spent || barely(data, ops, `${month}-01`)) return null;
  const lost = unknownDays(data, today);
  const count = (m) => Array.from({ length: daysIn(m) }, (_, i) => addDays(`${m}-01`, i)).filter(lost).length;
  const past = previousMonth(month);
  const unknown = count(month);
  // Сравнивать честно, только если оба месяца записаны целиком
  const before = totals(inMonth(data, past)).expense;
  const whole = before && !unknown && !count(past) && data.operations.some((o) => o.date <= `${past}-01`);
  return { month, income, spent, unknown, before: whole ? before : null, top: byCategory(data, ops, 'expense').slice(0, 3) };
}

export const closeMonth = (today) => putSetting('monthEnd', { closed: previousMonth(monthOf(today)) });
