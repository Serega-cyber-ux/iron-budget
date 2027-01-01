// Настройка словами: «добавь категорию кот», «создай счёт приват», «переименуй еду в продукты», «перенеси атб в транспорт».
import { accountDraft, buildAccount, buildCategory, categoryDraft, need, put } from './edit.js';
import { findOperations } from './find.js';
import { formatMoney } from './money.js';
import { currencyWord, same, split, wordsOf } from './quick.js';
import { categoryOf, rateOf, worth } from './stats.js';

const ADD = /^(добавь|добавить|создай|создать|заведи|новая|новый|нова|новий|додай|додати|створи|створити)$/;
const RENAME = /^(переименуй|переименовать|перейменуй|перейменувати)$/;
const MOVE = /^(перенеси|перенести|перемести|переместить)$/;
const CATEGORY = /^(категори|категорі)/;
const ACCOUNT = /^(счет|рахунок)$/;
const INTO = /^(в|во|на|у|к|как|як)$/;
const THING = /^(все|всі|запись|записи|трату|траты|расход|расходы|покупки|операции|операцію|операції|витрати|из|с|со|з|із|категории|категорії)$/;
const upper = (s) => s[0].toUpperCase() + s.slice(1);
const raw = (words) => words.map((w) => w.raw).join(' ');
const plain = (s) => s.toLowerCase().replaceAll('ё', 'е');
const count = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'запись' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'записи' : 'записей'}`;
const answer = (title, note) => ({ kind: 'answer', title, facts: [], note });
// Точное название важнее похожего
function named(list, words) {
  const exact = list.filter((x) => plain(x.name) === plain(raw(words)));
  if (exact.length) return exact;
  const lows = words.flatMap((w) => wordsOf(w.low));
  return lows.length ? list.filter((x) => lows.every((y) => wordsOf(x.name).some((w) => same(w, y)))) : [];
}

function parseAdd(data, words) {
  if (!ADD.test(words[0].low)) return null;
  const account = ACCOUNT.test(words[1]?.low ?? '');
  if (!account && !CATEGORY.test(words[1]?.low ?? '')) return null;
  words.splice(0, 2);
  if (words.some((w) => /\d/.test(w.low))) return null;
  const list = account ? 'accounts' : 'categories';
  const title = account ? 'Новый счёт' : 'Новая категория';
  let type = 'expense';
  let currency = 'UAH';
  if (account) {
    const at = words.length > 1 ? words.findIndex((w, i) => i && currencyWord(w.low)) : -1;
    if (at > 0) { currency = currencyWord(words[at].low); words.splice(/^(в|у)$/.test(words[at - 1].low) ? at - 1 : at); }
  } else {
    const at = words.findIndex((w) => /^(доход|расход|витрат)/.test(w.low));
    if (at >= 0 && words.length > 1) { type = /^доход/.test(words[at].low) ? 'income' : 'expense'; const from = /^(в|у|для)$/.test(words[at - 1]?.low ?? '') ? at - 1 : at; words.splice(from, at + 1 - from); }
  }
  if (!words.length) return answer(title, `Напишите название, например: «добавь ${account ? 'счёт приват' : 'категорию питомцы'}».`);
  const name = upper(raw(words));
  const old = data[list].find((x) => plain(x.name) === plain(name) && (account || x.type === type));
  if (old && !old.archived) return answer(title, `«${old.name}» уже есть.`);
  const lines = old ? ['Такое название уже есть, но скрыто. Верну его вместе со всеми записями.']
    : account ? [`Валюта: ${{ UAH: 'гривна', USD: 'доллар', EUR: 'евро' }[currency]}. Начальный остаток — 0, его можно вписать в «Счетах».`, ...(currency !== 'UAH' && !rateOf(data, currency) ? ['⚠ Курс ещё не задан: пока его нет, эти деньги не войдут в общий остаток.'] : [])]
      : [type === 'income' ? 'Категория дохода.' : 'Категория расхода.', 'Значок и цвет подберутся сами, их можно поменять в «Категориях».'];
  return {
    kind: 'setup', title: `${title}: «${old?.name ?? name}»`, lines, submit: old ? 'Вернуть' : 'Добавить',
    build(current, x, newId) {
      const item = old ? { ...current[list].find((y) => y.id === old.id), archived: false }
        : account ? buildAccount(current, { ...accountDraft(), name, currency }, null, newId())
          : buildCategory(current, { ...categoryDraft(null, type), name }, null, newId());
      return { label: `${title}: «${item.name}»`, edit: put(list, item) };
    },
  };
}

// «еду в продукты» → [слова до, слова после]
function halves(words) {
  const at = words.findLastIndex((w, i) => i > 0 && i < words.length - 1 && INTO.test(w.low));
  return at < 0 ? null : [words.slice(0, at), words.slice(at + 1)];
}

function parseRename(data, words) {
  if (!RENAME.test(words.shift().low)) return null;
  const title = 'Переименовать';
  const parts = halves(words);
  if (!parts) return answer(title, 'Напишите, например: «переименуй еду в продукты».');
  const [left, right] = parts;
  const only = CATEGORY.test(left[0].low) ? ['categories'] : ACCOUNT.test(left[0].low) ? ['accounts'] : null;
  if (only && left.length > 1) left.shift();
  const found = (only ?? ['categories', 'accounts', 'goals']).flatMap((list) => named(data[list], left).map((item) => ({ list, item })));
  const best = found.filter((x) => plain(x.item.name) === plain(raw(left)));
  const hits = best.length ? best : found;
  if (!hits.length) return answer(title, `Категории, счёта или цели «${raw(left)}» нет. Название одной записи меняет «исправь ${raw(left)} на ${raw(right)}».`);
  if (hits.length > 1) return answer(title, `Подходят несколько: ${hits.map((x) => `«${x.item.name}»`).join(', ')}. Напишите название целиком.`);
  const [{ list, item }] = hits;
  const name = upper(raw(right));
  const others = data[list].filter((x) => x.id !== item.id && (list !== 'categories' || x.type === item.type));
  if (others.some((x) => plain(x.name) === plain(name))) return answer(title, `«${name}» уже есть.${list === 'categories' ? ' Две категории можно объединить: откройте лишнюю в «Ещё» → «Категории».' : ''}`);
  if (item.name === name) return answer(title, 'Название уже такое.');
  return {
    kind: 'setup', title: `Переименовать ${{ categories: 'категорию', accounts: 'счёт', goals: 'цель' }[list]}?`, lines: [`«${item.name}» → «${name}».`, 'Изменится только название, все записи останутся.'], submit: 'Изменить',
    build(current) {
      const now = current[list].find((x) => x.id === item.id);
      need(now, 'Этого уже нет.');
      return { label: `«${item.name}» теперь «${name}»`, edit: put(list, { ...now, name }) };
    },
  };
}

function parseMove(data, words, today) {
  if (!MOVE.test(words.shift().low)) return null;
  const parts = halves(words);
  if (!parts) return null;
  const [left, right] = parts;
  if (CATEGORY.test(right[0].low) && right.length > 1) right.shift();
  const which = left.filter((w) => !THING.test(w.low));
  const own = (o) => o.type !== 'transfer' && !o.debt;
  const found = (which.length ? findOperations(data, which, today) : []).filter(own);
  const title = 'Перенести записи';
  const places = named(data.categories.filter((c) => !c.archived && !c.intoId), right);
  if (!places.length) {
    if (!found.length || which.some((w) => /\d/.test(w.low)) || named(data.accounts, right).length) return null;
    return answer(title, `Категории «${raw(right)}» нет. Сначала создайте её: «добавь категорию ${raw(right)}».`);
  }
  if (!found.length) return which.some((w) => /\d/.test(w.low)) ? null : answer(title, `Не нашёл записи «${raw(which.length ? which : left)}».`);
  const kindOf = (o) => (o.refund ? 'expense' : o.type);
  const place = places.find((c) => found.some((o) => kindOf(o) === c.type));
  if (!place) return answer(title, `«${places[0].name}» — категория ${places[0].type === 'income' ? 'дохода' : 'расхода'}, эти записи туда не подходят.`);
  const list = found.filter((o) => kindOf(o) === place.type && categoryOf(o) !== place.id);
  if (!list.length) return answer(title, `Эти записи уже в категории «${place.name}».`);
  const ids = new Set(list.map((o) => o.id));
  const from = [...new Set(list.map((o) => data.categories.find((c) => c.id === categoryOf(o))?.name))].filter(Boolean);
  return {
    kind: 'setup', title: `Перенести ${count(list.length)} в «${place.name}»?`,
    lines: [`«${raw(which)}», всего ${formatMoney(Math.abs(list.reduce((s, o) => s + worth(o), 0)))}.`, `Сейчас: ${from.map((x) => `«${x}»`).join(', ')}. Суммы и даты не изменятся.`],
    submit: 'Перенести',
    build(current) {
      need(current.categories.some((c) => c.id === place.id), 'Этой категории уже нет.');
      return { label: `Перенесено в «${place.name}»: ${count(list.length)}`, edit: (all) => ({ ...all, operations: all.operations.map((o) => (ids.has(o.id) ? { ...o, [o.refund ? 'refund' : 'categoryId']: place.id } : o)) }) };
    },
  };
}

export function parseSetup(data, text, today) {
  for (const rule of [parseAdd, parseRename, parseMove]) {
    const words = split(text);
    const found = words.length > 1 ? rule(data, words, today) : null;
    if (found) return found;
  }
  return null;
}
