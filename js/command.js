// Команды в строке: «отмени последнюю», «повтори вчера», «повтори такси».
// Как и всё в этой строке, только предлагают: записывает или удаляет человек по кнопке.
import { addDays, shortDay } from './dates.js';
import { buildOperation, put, remove } from './edit.js';
import { findOperations } from './find.js';
import { formatMoney } from './money.js';
import { same, split, takeDate, wordsOf } from './quick.js';
import { categoryOf } from './stats.js';
import { draftLike } from './templates.js';

const DROP = /^(отмени|отменить|удали|удалить|убери|скасуй|скасувати|видали|видалити)$/;
const AGAIN = /^(повтори|повторить|повторити)$/;
const LAST = /^(последн|останн)/;
const THING = /^(запись|записи|операцию|трату|расход|доход|действие|ее|это|запис|операцію|витрату|за|день)$/;
const MANY = 20;

const answer = (title, note) => ({ kind: 'answer', title, facts: [], note });
const word = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'запись' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'записи' : 'записей'}`;

export function parseCommand(data, text, today) {
  const words = split(text);
  const verb = words.shift()?.low ?? '';
  const nameOf = (o) => o.note || (o.type === 'transfer' ? 'Перевод' : data.categories.find((c) => c.id === categoryOf(o))?.name ?? '');
  const line = (o) => `${nameOf(o)} — ${formatMoney(o.amount, o.currency)}, ${o.date === today ? 'сегодня' : shortDay(o.date)}`;

  if (DROP.test(verb)) {
    if (!data.operations.length) return answer('Удалять нечего', 'Записей ещё нет.');
    // Названа запись — ищем её, иначе это последняя
    const which = words.filter((w) => !LAST.test(w.low) && !THING.test(w.low));
    const found = which.length ? findOperations(data, which, today) : [];
    // «удалить зуб 1500» — это трата
    if (which.length && !found.length && /ть$|ти$/.test(verb) && which.some((w) => /\d/.test(w.low))) return null;
    if (which.length && !found.length) return answer('Удалять нечего', `Не нашёл запись «${which.map((w) => w.raw).join(' ')}».`);
    const last = found[0] ?? data.operations.at(-1);
    if (last.debt) return answer(which.length ? 'Эта запись — про долг' : 'Последняя запись — про долг', 'Она связана с карточкой долга. Удалите долг в «Планах», тогда исчезнет и запись.');
    return {
      kind: 'drop', title: which.length ? 'Удалить эту запись?' : 'Удалить последнюю запись?', lines: [`${line(last)}.`, ...(found.length > 1 ? [`Удалю только её. Похожих записей ещё ${found.length - 1}: назовите сумму или день, если нужна другая.`] : [])], submit: 'Удалить',
      build: () => ({ label: `Удалено: ${line(last)}`, edit: remove('operations', last.id) }),
    };
  }
  if (!AGAIN.test(verb)) return null;

  const size = words.length;
  const date = takeDate(words, today);
  const dated = words.length < size;
  const rest = words.filter((w) => !LAST.test(w.low) && !THING.test(w.low));
  if (rest.some((w) => /\d/.test(w.low))) return null; // названа сумма — это новая запись
  // Долги и плановые платежи второй раз не записываем
  const past = data.operations.filter((o) => !o.debt && !o.plan && !o.refund && o.date <= today);
  let list;
  if (rest.length) {
    const lows = rest.flatMap((w) => wordsOf(w.low));
    const about = (o) => [...wordsOf(o.note), ...wordsOf(data.categories.find((c) => c.id === o.categoryId)?.name ?? '')];
    const fit = past.filter((o) => (!dated || o.date === date) && lows.length && lows.every((x) => about(o).some((w) => same(w, x))));
    list = fit.length ? [fit.reduce((a, b) => (b.date >= a.date ? b : a))] : [];
    if (!list.length) return answer('Повторять нечего', `Не нашёл запись «${rest.map((w) => w.raw).join(' ')}».`);
  } else if (dated) {
    list = past.filter((o) => o.date === date);
    if (!list.length) return answer('Повторять нечего', `За ${date === addDays(today, -1) ? 'вчера' : shortDay(date)} записей нет. Долги и плановые платежи не повторяю.`);
    if (list.length > MANY) return answer('Слишком много записей', `За этот день их ${list.length}. Выберите нужные в «Операциях».`);
  } else {
    list = past.slice(-1);
    if (!list.length) return answer('Повторять нечего', 'Записей ещё нет.');
  }
  const sum = list.every((o) => o.type === 'expense') ? `, ${formatMoney(list.reduce((s, o) => s + o.base, 0))}` : '';
  return {
    kind: 'again',
    title: list.length > 1 ? `Повторить сегодня: ${word(list.length)}${sum}` : 'Повторить сегодня?',
    lines: list.map((o) => `${line(o)}.`),
    submit: 'Записать',
    build(current, x, newId) {
      const copies = list.map((o) => buildOperation(current, draftLike(current, o, today), null, newId()));
      return {
        label: copies.length > 1 ? `Записано: ${word(copies.length)}${sum}` : `Записано: ${line(copies[0])}`,
        ...(copies.length === 1 ? { operation: copies[0] } : {}),
        edit: (d) => copies.reduce((next, o) => put('operations', o)(next), d),
      };
    },
  };
}
