// Операции из monobank: выписка из файла и ответы банка приводятся к одному виду
// { minute: '2026-12-21T14:05', amount: ±копейки в валюте карты, note, mcc, balance }.
// Номер операции собирается из минуты и суммы, поэтому повторная загрузка ничего не задваивает,
// а удалённое человеком само не возвращается.
import { intoInvest } from './invest.js';
import { DataError, fits } from './data.js';
import { isDate } from './dates.js';
import { categoryChoices, put } from './edit.js';
import { parseMoney, toBase } from './money.js';
import { guessCategory } from './quick.js';
import { accountBalances, rateOf } from './stats.js';

// --- Файл ---

export function decode(bytes) {
  const start = String.fromCharCode(...bytes.slice(0, 4));
  if (start.startsWith('%PDF') || start.startsWith('PK') || start.startsWith('\u00d0\u00cf')) {
    throw new DataError('это PDF или Excel. В приложении monobank при выгрузке выписки выберите формат CSV');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1251').decode(bytes);
  }
}

export function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const head = clean.slice(0, clean.search(/[\r\n]|$/)).replace(/"[^"]*"/g, '');
  const separator = [',', ';', '\t'].reduce((a, b) => (head.split(b).length > head.split(a).length ? b : a));
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.some((x) => x.trim())) rows.push(row.map((x) => x.trim()));
    row = [];
    cell = '';
  };
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') { cell += c; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) { row.push(cell); cell = ''; } else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}

// Заголовки узнаём по смыслу: язык и порядок столбцов в выписке бывают разные
const COLUMNS = {
  time: /^(дата|date)/,
  note: /^(деталі|опис|детали|описание|description|details)/,
  mcc: /^mcc/,
  amount: /(валюті картки|валюте карты|card currency)/,
  balance: /^(залишок|остаток|balance)/,
};
const CURRENCY = /\b(UAH|USD|EUR)\b/;

function minuteOf(text) {
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})[ ,T]+(\d{1,2}):(\d{2})/.exec(text);
  const iso = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(text);
  const [y, mo, d, h, min] = m ? [m[3], m[2], m[1], m[4], m[5]] : iso ? iso.slice(1) : [];
  const date = y && `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return date && isDate(date) ? `${date}T${h.padStart(2, '0')}:${min}` : null;
}

export function readStatement(text) {
  const rows = parseCsv(text);
  const find = (row) => Object.fromEntries(Object.entries(COLUMNS).map(([name, rule]) => [name, row.findIndex((x) => rule.test(x.toLowerCase()))]));
  const top = rows.findIndex((row) => { const at = find(row); return at.time >= 0 && at.amount >= 0 && at.note >= 0; });
  if (top < 0) throw new DataError('это не похоже на выписку monobank в формате CSV: нет столбцов с датой, описанием и суммой в валюте карты');
  const at = find(rows[top]);
  const items = rows.slice(top + 1).map((row, i) => {
    const minute = minuteOf(row[at.time] ?? '');
    const amount = parseMoney(row[at.amount] ?? '');
    // Лучше не загрузить ничего, чем молча пропустить часть
    if (!minute || !Number.isInteger(amount)) throw new DataError(`в выписке не читается строка ${top + i + 2}`);
    return { minute, amount, note: row[at.note] ?? '', mcc: Number(row[at.mcc]) || 0, balance: at.balance >= 0 ? parseMoney(row[at.balance] ?? '') ?? null : null };
  });
  return { currency: CURRENCY.exec(rows[top][at.amount])?.[1] ?? null, items: items.filter((x) => x.amount) };
}

// --- Категория ---

const FOOD = [/продукт|супермаркет/, /^еда|питани/];
const CAFE = [/кафе|ресторан/, /^еда|питани/];
const RIDE = [/транспорт|проезд|дорог/, /машин|авто/];
const CAR = [/топлив|бензин/, /машин|авто/, /транспорт/];
const FUN = [/развлеч|досуг/, /кино|игр/];
const HEALTH = [/здоров|медиц/, /аптек/];
const TRIP = [/поездк|путешеств|отпуск/, ...FUN];
const HOME = [/^дом|жил|быт/, /мебел|ремонт/];
// [коды, названия категорий]
const MCC = [
  [[5411, 5422, 5441, 5451, 5462, 5499], FOOD], [[5811, 5812, 5813, 5814], CAFE],
  [[4111, 4112, 4131, 4784], RIDE], [[4121], [/такси/, ...RIDE]], [[5541, 5542, 5532, 5533, 7523, 7538, 7542], CAR],
  [[4812, 4814, 4816, 4899], [/интернет/, /связь|телефон/]], [[4900], [/коммунал/, ...HOME]],
  [[5912], [/аптек/, ...HEALTH]], [[8011, 8021, 8042, 8043, 8049, 8050, 8062, 8071, 8099, 5976], HEALTH],
  [[5611, 5621, 5631, 5641, 5651, 5655, 5661, 5691, 5699, 5948], [/одежд|обув/]], [[5977, 7230, 7297, 7298], [/уход|красот/, /здоров/]],
  [[8211, 8220, 8241, 8244, 8249, 8299, 5942, 5943], [/учеб|образов/, /книг/]], [[5940, 5941, 7941, 7997], [/^спорт|фитнес/]],
  [[7832, 7922, 7929, 7932, 7933, 7991, 7993, 7994, 7996, 7998, 7999, 5815, 5816], FUN], [[5817, 5818, 5968], [/подписк/, ...FUN]],
  [[5947, 5992], [/подар|праздн/]], [[5200, 5211, 5231, 5251, 5261, 5712, 5714, 5719, 5722, 6513], HOME],
  [[4112, 4411, 4511, 4722, 7011], TRIP], [[5993], [/сигарет|курен|табак/]], [[5995, 742], [/питом|животн/]],
];
const namesFor = (mcc) => (mcc >= 3000 && mcc <= 3999 ? TRIP : MCC.find(([codes]) => codes.includes(mcc))?.[1] ?? []);
const CASH = [6010, 6011]; // снятие наличных
const plain = (s) => s.toLowerCase().replaceAll('ё', 'е');

function categorizer(data) {
  // Перевод на счёт вложений в выписке был обычной тратой из своей категории
  const into = new Map(data.categories.filter((c) => c.intoId).map((c) => [c.intoId, c.id]));
  const was = (o) => (o.refund ? [`expense/${plain(o.note)}`, o.refund] : o.categoryId ? [`${o.type}/${plain(o.note)}`, o.categoryId] : [`expense/${plain(o.note)}`, into.get(o.toAccountId)]);
  const past = new Map(data.operations.filter((o) => o.note).map(was).filter(([, id]) => id));
  const ready = new Map();
  const find = (type, note, mcc) => {
    const list = categoryChoices(data, type);
    const known = list.find((c) => c.id === past.get(`${type}/${plain(note)}`));
    if (known) return { id: known.id, sure: true };
    const byCode = type === 'expense' && namesFor(mcc).map((rule) => list.find((c) => rule.test(plain(c.name)))).find(Boolean);
    // Магазин вернул деньги: это не доход, а меньше расход. Кто уже записывал такое доходом, тому так и оставляем
    const rules = type === 'income' ? namesFor(mcc) : [];
    if (rules.length) {
      const spent = find('expense', note, mcc);
      const from = list.find((c) => /^(друг|інш|проч)/.test(plain(c.name))) ?? list[0];
      if (from && spent.id && !data.categories.find((c) => c.id === spent.id).intoId) return { id: from.id, refund: spent.id, sure: spent.sure };
    }
    const byWord = byCode || guessCategory(data, note, type);
    if (byWord) return { id: byWord.id, sure: true };
    return { id: (list.find((c) => /^(друг|інш|проч)/.test(plain(c.name))) ?? list.at(-1))?.id ?? '', sure: false };
  };
  return (type, note, mcc) => {
    const key = `${type}/${mcc}/${note}`;
    if (!ready.has(key)) ready.set(key, find(type, note, mcc));
    return ready.get(key);
  };
}

// --- Сверка с тем, что уже записано ---

export const bankId = (x) => `mono:${x.minute.replace(/\D/g, '')}:${x.amount}`;

// Строки для просмотра: status — new, twin (похоже на ручную запись), removed (удаляли раньше)
export function review(data, changes, items, accountId) {
  const account = data.accounts.find((a) => a.id === accountId);
  const cash = data.accounts.find((a) => a.id !== accountId && !a.archived && a.currency === account.currency && /налич|кеш|готівк|cash/.test(plain(a.name)));
  const known = new Set(data.operations.flatMap((o) => [o.id, o.bank]).filter(Boolean));
  const manual = new Map();
  // Чек, разделённый по категориям, в банке — одна покупка
  const receipts = new Map();
  for (const o of data.operations) if (o.split) receipts.set(o.split, [...(receipts.get(o.split) ?? []), o]);
  for (const o of data.operations) {
    const receipt = o.split ? receipts.get(o.split) : null;
    if (receipt && (receipt[0] !== o || receipt.some((x) => x.bank))) continue;
    if (o.id.startsWith('mono:') || o.bank || o.currency !== account.currency) continue;
    const amount = receipt ? receipt.reduce((s, x) => s + x.amount, 0) : o.amount;
    const signed = o.accountId === accountId ? (o.type === 'income' ? amount : -amount) : o.toAccountId === accountId ? o.amount : 0;
    const key = `${o.date}/${signed}`;
    if (signed) manual.set(key, [...(manual.get(key) ?? []), o]);
  }
  const category = categorizer(data);
  const rate = account.currency === 'UAH' ? null : rateOf(data, account.currency);
  if (account.currency !== 'UAH' && !rate) throw new DataError(`сначала задайте курс ${account.currency} в «Ещё» → «Курсы валют»`);
  const times = new Map(); // одинаковые покупки в одну минуту
  let same = 0;
  const rows = [];
  for (const x of [...items].sort((a, b) => (a.minute < b.minute ? -1 : a.minute > b.minute ? 1 : 0))) {
    const base = bankId(x);
    const n = (times.get(base) ?? 0) + 1;
    times.set(base, n);
    const id = x.id ?? (n > 1 ? `${base}#${n}` : base);
    if (known.has(id)) { same += 1; continue; }
    const date = x.minute.slice(0, 10);
    const amount = Math.abs(x.amount);
    const withdrawal = x.amount < 0 && CASH.includes(x.mcc) && cash;
    const type = withdrawal ? 'transfer' : x.amount < 0 ? 'expense' : 'income';
    const found = withdrawal ? { id: null, sure: true } : category(type, x.note, x.mcc);
    const refund = type === 'income' ? found.refund : null;
    const twin = manual.get(`${date}/${x.amount}`)?.shift() ?? null;
    rows.push({
      status: twin ? 'twin' : (changes[`operations/${id}`] ?? 0) < 0 ? 'removed' : 'new',
      take: false, // добавить отдельной записью
      twin,
      item: { ...x, id },
      sure: found.sure,
      operation: {
        id, type, date, amount, currency: account.currency, base: rate ? toBase(amount, rate) : amount,
        accountId, toAccountId: withdrawal ? cash.id : null, categoryId: found.id, note: x.note,
        ...(refund ? { refund } : {}),
      },
    });
  }
  for (const r of rows) r.take = r.status === 'new';
  return { accountId, rows, same, balance: lastBalance(items) };
}

// Остаток после самой поздней операции выписки
function lastBalance(items) {
  const known = items.filter((x) => x.balance !== null && x.balance !== undefined);
  if (!known.length) return null;
  const end = known.reduce((a, b) => (b.minute > a.minute ? b : a));
  // В одну минуту бывает несколько операций, порядок в файле — от новых к старым или наоборот
  const last = known.filter((x) => x.minute === end.minute);
  const newestFirst = known[0].minute >= known.at(-1).minute;
  return { date: end.minute.slice(0, 10), amount: (newestFirst ? last[0] : last.at(-1)).balance };
}

export function applyReview(data, { rows }) {
  let next = data;
  const added = rows.filter((r) => r.take).map((r) => intoInvest(data, r.operation));
  // Отмечаем ручную запись, чтобы больше о ней не спрашивать
  for (const r of rows) if (r.twin && !r.take) next = put('operations', { ...r.twin, bank: r.operation.id })(next);
  return { ...next, operations: [...next.operations, ...added] };
}

// На сколько остаток счёта расходится с банком на день выписки
export function gap(data, { accountId, balance }) {
  if (!balance) return 0;
  const upTo = { ...data, operations: data.operations.filter((o) => o.date <= balance.date) };
  return balance.amount - accountBalances(upTo).get(accountId);
}
export const closeGap = (data, plan) => {
  const account = data.accounts.find((a) => a.id === plan.accountId);
  return put('accounts', { ...account, start: account.start + gap(data, plan) })(data);
};

// Счёт, на который похоже: monobank, потом карта
export function bankAccount(data, currency) {
  const list = data.accounts.filter((a) => !a.archived && (!currency || a.currency === currency) && fits(a, currency ?? a.currency));
  return (list.find((a) => /mono|моно/i.test(a.name)) ?? list.find((a) => /карт|card/i.test(a.name)) ?? list[0])?.id ?? null;
}
