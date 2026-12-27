// Будущие платежи: сколько уйдёт, придёт и останется в этом месяце и в двух следующих.
import { addDays, dayOf, daysIn, monthOf } from './dates.js';
import { balance } from './stats.js';
import { usualPerDay } from './forecast.js';
import { active, planned } from './plans.js';

const MONTHS = 3;

export function ahead(data, today) {
  const perDay = usualPerDay(data, today);
  const until = (date) => balance({ ...data, operations: data.operations.filter((o) => o.date <= date) });
  const now = until(today);
  const months = [];
  let left = now;
  let from = today; // последний уже посчитанный день
  let had = now;
  for (let i = 0; i < MONTHS; i += 1) {
    const month = i ? monthOf(addDays(from, 1)) : monthOf(today);
    const end = `${month}-${daysIn(month)}`;
    // Просроченные ждут записи, поэтому попадают в первый месяц
    const items = planned(data, end).filter((x) => !i || x.date > from);
    const sum = (type) => items.reduce((s, x) => s + (x.payment.type === type ? x.base ?? 0 : 0), 0);
    const have = until(end);
    const days = dayOf(end) - (i ? 0 : dayOf(today));
    const m = { month, end, items, income: sum('income'), expense: sum('expense'), future: have - had, days, usual: (perDay ?? 0) * days };
    left += m.future + m.income - m.expense - m.usual;
    months.push({ ...m, left });
    had = have;
    from = end;
  }
  return {
    now, perDay, months,
    skipped: months.some((m) => m.items.some((x) => x.base === null)),
    later: active(data).filter((p) => p.next > from),
  };
}
