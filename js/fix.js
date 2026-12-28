// Правка словами: «исправь 300 на 350», «поменяй атб на сильпо», «исправь дату на вчера».
// Показывает, что изменится; меняет человек по кнопке, и это можно отменить.
import { shortDay } from './dates.js';
import { accountChoices, autofill, buildOperation, categoryChoices, need, operationDraft, put } from './edit.js';
import { formatMoney, moneyInput } from './money.js';
import { currencyWord, same, split, takeAmount, takeDate, wordsOf } from './quick.js';
import { spoken } from './spoken.js';
import { categoryOf } from './stats.js';

const FIX = /^(исправь|исправить|измени|изменить|поменяй|поменять|замени|заменить|виправ|виправити|зміни|змінити|заміни|замінити)$/;
const THING = /^(последн.*|останн.*|запись|операцию|трату|расход|доход|покупку|запис|операцію|витрату|в|у|за|с|со|з)$/;
const FIELDS = { amount: /^(сумму|суму|цену|ціну)$/, date: /^(дату|день)$/, categoryId: /^(категорию|категорію)$/, accountId: /^(счет|рахунок)$/, note: /^(комментарий|коментар|название|назву|подпись)$/ };
const answer = (title, note) => ({ kind: 'answer', title, facts: [], note });

export function parseFix(data, text, today) {
  const words = spoken(split(text));
  if (!FIX.test(words.shift()?.low ?? '')) return null;
  if (words.some((w) => ['USD', 'EUR'].includes(currencyWord(w.low)))) return null; // обмен валюты
  const on = words.findLastIndex((w) => w.low === 'на');
  if (on < 0 || on === words.length - 1) return null;
  const left = words.slice(0, on);
  const right = words.slice(on + 1);
  const field = Object.keys(FIELDS).find((k) => left.some((w) => FIELDS[k].test(w.low))) ?? null;
  const which = left.filter((w) => !THING.test(w.low) && !Object.values(FIELDS).some((r) => r.test(w.low)));

  // Какую запись: по сумме, по словам или последнюю
  const sums = [...which];
  const old = takeAmount(sums);
  const lows = sums.flatMap((w) => wordsOf(w.low));
  const names = (o) => [...wordsOf(o.note), ...wordsOf(data.categories.find((c) => c.id === categoryOf(o))?.name ?? '')];
  const fits = data.operations.filter((o) => (!old || o.amount === old.minor) && lows.every((x) => names(o).some((w) => same(w, x))));
  if (!data.operations.length) return answer('Исправлять нечего', 'Записей ещё нет.');
  const original = !which.length ? data.operations.at(-1) : old || lows.length ? fits.reduce((a, b) => (a && a.date > b.date ? a : b), null) : null;
  if (!original) return answer('Исправлять нечего', `Не нашёл запись «${which.map((w) => w.raw).join(' ')}».`);
  if (original.debt) return answer('Эта запись — про долг', 'Она связана с карточкой долга. Исправьте долг в «Планах».');

  // На что меняем
  const draft = operationDraft(data, original, today);
  const raw = right.map((w) => w.raw).join(' ');
  const wanted = right.flatMap((w) => wordsOf(w.low));
  const called = (list) => list.find((x) => wanted.length && wanted.every((w) => wordsOf(x.name).some((y) => same(w, y))));
  const dated = [...right];
  const date = takeDate(dated, today);
  const priced = [...right];
  const sum = takeAmount(priced);
  const category = original.type === 'transfer' ? null : called(categoryChoices(data, original.refund ? 'expense' : original.type));
  const account = called(accountChoices(data));
  const name = (list, id) => list.find((x) => x.id === id)?.name ?? '';
  let change = null;
  const is = (k) => field === k || field === null;
  if (is('date') && !dated.length && right.length) { draft.date = date; change = ['Дата', shortDay(original.date), shortDay(date)]; }
  else if (is('amount') && sum?.minor > 0 && !sum.several && !priced.length) { draft.amount = moneyInput(sum.minor); change = ['Сумма', formatMoney(original.amount, original.currency), formatMoney(sum.minor, original.currency)]; }
  else if (is('categoryId') && category) { draft.categoryId = category.id; change = ['Категория', name(data.categories, categoryOf(original)), category.name]; }
  else if (is('accountId') && account) { draft.accountId = account.id; change = ['Счёт', name(data.accounts, original.accountId), account.name]; }
  else if (is('note') && !/\d/.test(raw)) { draft.note = raw; change = ['Комментарий', original.note || 'пусто', raw]; }
  if (!change) return answer('Не понял, на что исправить', field === 'categoryId' || field === 'accountId' ? `«${raw}» — такого названия нет.` : 'Напишите, например: «исправь 300 на 350» или «исправь дату на вчера».');
  if (change[1] === change[2]) return answer('Менять нечего', `${change[0]} уже такая: ${change[2]}.`.replace('Счёт уже такая', 'Счёт уже такой').replace('Комментарий уже такая', 'Комментарий уже такой'));
  const title = original.note || (original.type === 'transfer' ? 'Перевод' : name(data.categories, categoryOf(original)));
  return {
    kind: 'fix', title: 'Исправить запись?',
    lines: [`${title} — ${formatMoney(original.amount, original.currency)}, ${original.date === today ? 'сегодня' : shortDay(original.date)}.`, `${change[0]}: ${change[1]} → ${change[2]}.`],
    submit: 'Исправить',
    build(current) {
      const now = current.operations.find((o) => o.id === original.id);
      need(now, 'Этой записи уже нет.');
      autofill(current, draft, now);
      return { label: `Исправлено: ${title}, ${change[0].toLowerCase()} — ${change[2]}`, edit: put('operations', buildOperation(current, draft, now)) };
    },
  };
}
