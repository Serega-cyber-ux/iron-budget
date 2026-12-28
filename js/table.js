// Операции таблицей: файл CSV, который открывается в Excel двойным нажатием.
import { daysIn, isDate, monthOf } from './dates.js';
import { need } from './edit.js';
import { categoryOf } from './stats.js';

const HEAD = ['Дата', 'Вид', 'Сумма', 'Валюта', 'Счёт', 'Категория', 'Комментарий'];
const TYPES = { expense: 'Расход', income: 'Доход', transfer: 'Перевод' };
// Excel ждёт числа и столбцы так, как принято на языке компьютера
const STYLES = { comma: { point: ',', separator: ';' }, dot: { point: '.', separator: ',' } };

export const tableDraft = (month, today) => ({ period: 'month', month, from: `${monthOf(today)}-01`, to: today, decimal: 'comma', submit: 'Сохранить таблицу' });

const whole = (month) => [`${month}-01`, `${month}-${daysIn(month)}`];
function range({ period, month, from, to }, today) {
  if (period === 'all') return ['0000-01-01', '9999-12-31'];
  if (period === 'year') return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`];
  if (period === 'month') return whole(month);
  need(isDate(from) && isDate(to), 'Укажите обе даты.');
  need(from <= to, 'Начало периода должно быть раньше конца.');
  return [from, to];
}

// Текст, похожий на формулу, Excel выполнил бы: апостроф оставляет его текстом
const safe = (text) => (/^\s*[=+\-@]/.test(text) ? `'${text}` : text);
const quote = (text, separator) => (/["\r\n\t]/.test(text) || text.includes(separator) ? `"${text.replaceAll('"', '""')}"` : text);

export function buildTable(data, draft, today) {
  const [from, to] = range(draft, today);
  const list = data.operations.filter((o) => o.date >= from && o.date <= to).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  need(list.length, 'За этот период операций нет.');
  const { point, separator } = STYLES[draft.decimal];
  const names = new Map([...data.accounts, ...data.categories].map((x) => [x.id, x.name]));
  const cell = (text) => quote(safe(text), separator);
  const sum = (minor) => `${Math.trunc(minor / 100)}${point}${String(minor % 100).padStart(2, '0')}`;
  const rows = list.map((o) => [
    o.date, o.refund ? 'Возврат' : TYPES[o.type], sum(o.amount), o.currency,
    cell([names.get(o.accountId), o.toAccountId && names.get(o.toAccountId)].filter(Boolean).join(' → ')),
    cell(names.get(categoryOf(o)) ?? ''), cell(o.note),
  ]);
  const [first, last] = draft.period === 'all' ? [list[0].date, list.at(-1).date] : [from, to];
  return {
    name: `iron-budget-${first}_${last}.csv`,
    count: list.length,
    // Метка в начале: по ней Excel узнаёт кириллицу
    text: `\uFEFF${[HEAD, ...rows].map((r) => `${r.join(separator)}\r\n`).join('')}`,
  };
}
