// Странная запись: приложение переспрашивает один раз, решает человек
import { addDays, dayLabel } from './dates.js';
import { formatMoney } from './money.js';
import { accountBalances, isInvest } from './stats.js';

const AHEAD = 31; // дней вперёд — обычное дело
const YEAR = 366;
const MUCH = 10000000; // с 100 000 ₴ смотрим, не лишний ли ноль
const TIMES = 10;

// original — прежний вид записи, если её правят
// again — повторяют нарочно, про такую же запись не спрашиваем
const plain = (s) => s.trim().toLowerCase().replaceAll('ё', 'е');
export function doubts(data, operation, original, today, again = false) {
  const others = data.operations.filter((o) => o.id !== operation.id);
  const list = [];
  const account = data.accounts.find((a) => a.id === operation.accountId);
  if (operation.type !== 'income' && account && !isInvest(account)) {
    const before = accountBalances(data).get(account.id);
    const after = accountBalances({ ...data, operations: [...others, operation] }).get(account.id);
    // Уже в минусе или остаток не указан — не надоедаем
    if (before > 0 && after < 0) list.push(`На счёте «${account.name}» ${formatMoney(before, account.currency)}, после записи станет ${formatMoney(after, account.currency)}.`);
  }
  const same = others.filter((o) => o.type === operation.type && o.base).map((o) => o.base);
  if (!list.length && operation.base !== original?.base && operation.base >= MUCH && same.length >= 3 && operation.base > TIMES * Math.max(...same)) {
    list.push(`Сумма намного больше обычной: ${formatMoney(operation.amount, operation.currency)}.`);
  }
  const { date } = operation;
  const twin = !original && !again && !operation.debt && others.find((o) => !o.debt && !o.split && ['type', 'date', 'amount', 'currency', 'accountId', 'toAccountId', 'categoryId', 'refund'].every((k) => (o[k] ?? null) === (operation[k] ?? null)) && plain(o.note) === plain(operation.note));
  if (twin) list.push(`Такая запись уже есть: ${twin.note.trim() ? `${twin.note.trim()}, ` : ''}${formatMoney(twin.amount, twin.currency)}, ${dayLabel(date)}.`);
  if (date !== original?.date) {
    if (date > addDays(today, AHEAD)) list.push(`Дата в будущем: ${dayLabel(date)}.`);
    else if (date < addDays(today, -YEAR) && !others.some((o) => o.date <= date)) list.push(`Дата давняя: ${dayLabel(date)}.`);
  }
  return list;
}

// Что именно подтвердили: после правки спрашиваем заново
export const doubtKey = (o) => [o.type, o.amount, o.currency, o.date, o.accountId, o.toAccountId].join();
