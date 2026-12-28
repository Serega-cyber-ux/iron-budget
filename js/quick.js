// Быстрый ввод: «такси 240 вчера» → черновик операции. Сам ничего не записывает.
// sure — поняли однозначно, форму можно не показывать. Чего не понял, остаётся в комментарии.
import { takePercent, takeQuantity, withPercent } from './reckon.js';
import { addDays, isDate, previousMonth } from './dates.js';
import { isInvest } from './stats.js';
import { fits } from './data.js';
import { accountChoices, categoryChoices, operationDraft } from './edit.js';
import { moneyInput, parseMoney } from './money.js';
import { mainAccount, putSetting } from './settings.js';
import { spoken } from './spoken.js';

const plain = (s) => s.toLowerCase().replaceAll('ё', 'е');
const ENDINGS = /(ами|ями|ого|его|ому|ему|ыми|ими|ой|ей|ою|ею|ам|ям|ах|ях|ом|ем|ым|им|ых|их|ые|ие|ий|ый|ая|яя|ую|юю|ов|ев|ия|ии|ию|[аяоеыиуюьйії])$/;
// Основа слова: «картой», «карту», «карта» → «карт»
function stem(word) {
  const cut = word.replace(ENDINGS, '');
  return cut.length >= 2 ? cut : word;
}
export const same = (a, b) => a === b || stem(a) === stem(b);
export const wordsOf = (name) => plain(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);

// --- Дата ---

const DAYS = new Map(Object.entries({ сегодня: 0, сьогодні: 0, вчера: -1, вчора: -1, позавчера: -2, позавчора: -2, завтра: 1 }));
const WEEK = [/^(воскресенье|неділю|вс)$/, /^(понедельник|понеділок|пн)$/, /^(вторник|вівторок|вт)$/, /^(среду|среда|середу|ср)$/, /^(четверг|четвер|чт)$/, /^(пятницу|пятница|п['’]?ятницю|пт)$/, /^(субботу|суббота|суботу|сб)$/];
const MONTHS = [/^(января|січня|янв)$/, /^(февраля|лютого|фев)$/, /^(марта|березня|мар)$/, /^(апреля|квітня|апр)$/, /^(мая|травня)$/, /^(июня|червня|июн)$/, /^(июля|липня|июл)$/, /^(августа|серпня|авг)$/, /^(сентября|вересня|сен|сент)$/, /^(октября|жовтня|окт)$/, /^(ноября|листопада|ноя|нояб)$/, /^(декабря|грудня|дек)$/];

const pad = (n) => String(n).padStart(2, '0');
// Без года — ближайшая прошедшая: записывают обычно то, что уже потрачено
function dateOf(day, month, year, today) {
  const make = (y) => `${y}-${pad(month)}-${pad(day)}`;
  if (year) return isDate(make(year.length === 2 ? `20${year}` : year)) ? make(year.length === 2 ? `20${year}` : year) : null;
  const now = Number(today.slice(0, 4));
  // 29 февраля бывает не каждый год
  return [0, 1, 2, 3, 4].map((n) => make(now - n)).find((d) => isDate(d) && d <= today) ?? null;
}

// «до 5 числа», «до 5-го», «до 5 января», «до 05.01» — срок: это и не сумма, и не день траты
const NTH = /^\d{1,2}(-?(го|е))?$/;
const DAY_WORD = /^(числа|число)$/;
const isUntil = (words, i) => /^(до|к)$/.test(words[i - 1]?.low ?? '');
function isDeadline(words, i) {
  const { low } = words[i];
  if (!isUntil(words, i)) return false;
  const next = words[i + 1]?.low ?? '';
  return NTH.test(low) && (DAY_WORD.test(next) || MONTHS.some((m) => m.test(next)) || /\D/.test(low)) || /^\d{1,2}\.\d{2}(\.(\d{4}|\d{2}))?$/.test(low);
}
// «5 числа» — ближайшее прошедшее пятое
function dayBefore(day, today) {
  for (let month = today.slice(0, 7), i = 0; i < 12; month = previousMonth(month), i += 1) {
    const date = `${month}-${pad(day)}`;
    if (isDate(date) && date <= today) return date;
  }
  return null;
}

// Возвращает дату и убирает её слова из строки
export function takeDate(words, today) {
  const take = (at, count, date) => {
    const from = /^(в|во|за)$/.test(words[at - 1]?.low ?? '') ? at - 1 : at;
    // Запятая после даты отделяет траты друг от друга
    if (words[at + count - 1].end && words[from - 1]) words[from - 1].end = true;
    words.splice(from, at + count - from);
    return date;
  };
  for (let i = 0; i < words.length; i++) {
    const { low } = words[i];
    if (isDeadline(words, i)) continue;
    const nth = NTH.test(low) && DAY_WORD.test(words[i + 1]?.low ?? '') && dayBefore(parseInt(low, 10), today);
    if (nth) return take(i, 2, nth);
    if (DAYS.has(low)) return take(i, 1, addDays(today, DAYS.get(low)));
    const ago = /^\d{1,3}$/.test(low) && /^(день|дня|дней|дні|днів)$/.test(words[i + 1]?.low) && /^(назад|тому)$/.test(words[i + 2]?.low);
    if (ago) return take(i, 3, addDays(today, -Number(low)));
    const month = MONTHS.findIndex((m) => m.test(words[i + 1]?.low ?? ''));
    if (/^\d{1,2}$/.test(low) && month >= 0) {
      const year = /^20\d\d$/.test(words[i + 2]?.low) && words.some((w, n) => n !== i && n !== i + 2 && NUMBER.test(w.low)) ? words[i + 2].low : '';
      const date = dateOf(Number(low), month + 1, year, today);
      if (date) return take(i, year ? 3 : 2, date);
    }
    const day = WEEK.findIndex((d) => d.test(low));
    if (day >= 0) return take(i, 1, addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() - day + 7) % 7)));
  }
  // «21.12» может быть и суммой, поэтому это дата, только если сумма есть отдельно
  for (let i = words.length - 1; i >= 0; i--) {
    const m = !isDeadline(words, i) && /^(\d{1,2})\.(\d{2})(?:\.(\d{4}|\d{2}))?$/.exec(words[i].low);
    const date = m && (m[3] || words.some((w, n) => n !== i && NUMBER.test(w.low))) && dateOf(Number(m[1]), Number(m[2]), m[3], today);
    if (date) return take(i, 1, date);
  }
  return today;
}

// --- Сумма ---

const SIGNS = [['UAH', /^(₴|грн|гривен|гривна|гривны|гривень|гривні|uah)\.?$/], ['USD', /^(\$|долл|доллар|доллара|долларов|доларів|usd)\.?$/], ['EUR', /^(€|евро|євро|eur)\.?$/]];
// Все падежи — только для обмена: «купил доллары»
export const CURRENCY_WORDS = /^(₴|грн|гривн.*|гривен.*|uah|\$|долл|доллар.*|долар.*|бакс.*|usd|€|евро|євро|eur)\.?$/;
export const currencyWord = (word) => (!CURRENCY_WORDS.test(word) ? null : /^(\$|дол|бакс|usd)/.test(word) ? 'USD' : /^(€|е|є|eur)/.test(word) ? 'EUR' : 'UAH');
const signOf = (word) => SIGNS.find(([, rule]) => rule.test(word ?? ''))?.[0];
const AND = /^(и|та|і|й|плюс)$/;
const THOUSAND = /^(к|k|тыс|тис|т)\.?$/;
const NUMBER = /^([+\-−–]?)([$€₴]?)(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(\p{L}+\.?|[$€₴])?$/u;

// «пицца 200 и кола 50»: каждая часть — со своим словом и своей суммой
function partsOf(words, found) {
  if (found.length < 2 || found.some((x) => x.plus)) return null;
  const currencies = new Set(found.map((x) => x.currency).filter(Boolean));
  let from = 0;
  const whole = currencies.size < 2 && found.every((x, i) => {
    const next = found[i + 1]?.at ?? words.length;
    let to = x.at + x.count - 1;
    while (to < next - 1 && !words[to].end && !AND.test(words[to + 1].low)) to++;
    const part = words.slice(from, to + 1).filter((_, n) => n + from < x.at || n + from >= x.at + x.count);
    const split = i === found.length - 1 || words[to].end || AND.test(words[to + 1]?.low ?? '') && to + 1 < next;
    from = to + 1;
    return split && part.some((w) => /\p{L}{2}/u.test(w.low) && !AND.test(w.low));
  });
  const minor = found.reduce((s, x) => s + x.minor, 0);
  if (!whole || parseMoney(moneyInput(minor)) === null) return null;
  return { minor, currency: [...currencies][0], sum: `${found.map((x) => moneyInput(x.minor)).join(' + ')} = ${moneyInput(minor)}` };
}

// «640 минус 100», «2000 скидка 200»: из первой суммы вычитаем остальные
const LESS = /^(минус|мінус|скидка|знижка)$/;
function minusOf(found) {
  if (found.length < 2 || !found.slice(1).every((x) => x.minus)) return null;
  const currencies = new Set(found.map((x) => x.currency).filter(Boolean));
  const minor = found.slice(1).reduce((s, x) => s - x.minor, found[0].minor);
  if (currencies.size > 1 || minor <= 0) return null;
  return { minor, currency: [...currencies][0], sum: `${found.map((x) => moneyInput(x.minor)).join(' − ')} = ${moneyInput(minor)}` };
}

export function takeAmount(words) {
  // Количество и проценты считаем сами, дальше это обычная сумма
  const percent = takePercent(words);
  const quantity = takeQuantity(words);
  const sum = plainAmount(words);
  if (!sum || sum.several || (!percent && !quantity)) return sum;
  const counted = percent && withPercent(sum.minor, percent);
  return { ...sum, sum: sum.sum ?? quantity ?? undefined, ...counted, only: false };
}

const COUNTED = /^(шт|штук[аи]?|раза?|рази|разів|месяц(а|ев)?|мес|місяц(і|ів|я)|недел[иьюя]|тижн(і|ів)|лет|года?|человека?|кг|литр(а|ов)?|литра|дней|дня)\.?$/;
function plainAmount(words) {
  const found = [];
  for (let i = 0; i < words.length; i++) {
    const m = NUMBER.exec(words[i].low);
    if (!m || isDeadline(words, i)) continue;
    let [, plus, before, digits, after = ''] = m;
    let count = 1;
    let grouped = false;
    if (/^\d{1,3}([.,]\d{3})+$/.test(digits)) digits = digits.replace(/[.,]/g, '');
    // «30 000»: пробел внутри числа
    else if (/^\d{1,3}$/.test(digits) && !after) {
      // «1 240,50»: копейки бывают только в конце
      for (let next, end = false; !end && !words[i + count]?.minus && (next = /^(\d{3})([.,]\d{1,2})?(\p{L}+\.?|[$€₴])?$/u.exec(words[i + count]?.low ?? '')); count++) {
        digits += next[1] + (next[2] ?? '');
        after = next[3] ?? '';
        end = Boolean(next[2] || after);
        // «айфон 15 300» — это 15 300 или 300? «30 000» прочитать иначе нельзя
        if (next[1] !== '000') grouped = true;
      }
    }
    // Знаки могут стоять слитно и отдельно: «1,5к», «30 тыс грн», «20$»
    let thousand = false;
    let currency = signOf(before);
    if (after) {
      if (THOUSAND.test(after)) thousand = true;
      else if (signOf(after)) currency = signOf(after);
      else continue; // «2кг», «4g» — не деньги
    }
    if (!after && /^(тыс|тис)\.?$/.test(words[i + count]?.low)) { thousand = true; count++; }
    if (!currency && signOf(words[i + count]?.low)) { currency = signOf(words[i + count].low); count++; }
    const value = parseMoney(digits);
    const minor = value === null ? null : value * (thousand ? 1000 : 1);
    if (minor === null || parseMoney(moneyInput(minor)) === null) continue;
    found.push({ at: i, count, minor, currency, grouped, plus: plus === '+', minus: found.length > 0 && (/^[-−–]$/.test(plus) || Boolean(words[i].minus) || LESS.test(words[i - 1]?.low ?? '')) });
    i += count - 1;
  }
  // «85, 3 шт», «500 2 раза в неделю»: количество и срок — не деньги, если сумма названа отдельно
  const money = found.filter((x) => !COUNTED.test(words[x.at + x.count]?.low ?? '') || x.currency);
  const counted = money.length > 0 && money.length < found.length;
  if (counted) found.splice(0, found.length, ...money);
  const less = minusOf(found);
  if (less) {
    for (const x of [...found].reverse()) {
      const word = x.minus && LESS.test(words[x.at - 1]?.low ?? '') ? 1 : 0;
      words.splice(x.at - word, x.count + word);
    }
    return { ...found[0], ...less, plus: false, several: false, only: false };
  }
  const parts = !words.some((w) => TRANSFER.test(w.low)) && partsOf(words, found);
  if (parts) {
    for (const x of [...found].reverse()) {
      if (words[x.at + x.count - 1].end && words[x.at - 1]) words[x.at - 1].end = true;
      words.splice(x.at, x.count);
    }
    return { ...found[0], ...parts, plus: false, several: false, only: false };
  }
  // Чисел несколько («айфон 15 30000»): сумма — где названа валюта, иначе последнее
  const best = found.findLast((x) => x.currency) ?? found.at(-1);
  if (!best) return null;
  words.splice(best.at, best.count);
  return { ...best, several: found.length > 1 && !best.currency, only: found.length === 1 && !best.grouped && !counted };
}

// --- Счёт ---

const NICKNAMES = [[/налич|кеш|кэш|готівк/, /^(нал|налом|налик|наличк.*|налич.*|кеш|кешем|кэш|кэшем|готівк.*)$/], [/mono|моно/, /^(mono|моно)/], [/карт/, /^карт(к|оч)/], [/privat|приват/, /^(privat|приват)/]];
const named = (account, word) => wordsOf(account.name).some((w) => same(w, word))
  || NICKNAMES.some(([name, rule]) => name.test(plain(account.name)) && rule.test(word));

// Счёт, начиная со слова at: { account, count }. Подходят несколько — тот, у которого совпало больше слов
function accountAt(accounts, words, at) {
  const scored = accounts.map((account) => {
    let count = 0;
    while (words[at + count] && named(account, words[at + count].low)) count++;
    return { account, count };
  });
  const best = scored.reduce((a, b) => (b.count > a.count ? b : a), { count: 0 });
  return best.count ? { ...best, tie: scored.filter((x) => x.count === best.count).length > 1 } : null;
}

export function takeAccounts(accounts, words, amountAt, transfer) {
  const result = { from: null, to: null, vague: false };
  const bare = [];
  for (let i = 0; i < words.length; i++) {
    const { low } = words[i];
    const out = /^(с|со|из|з|із|зі)$/.test(low);
    const into = /^(на|в|во)$/.test(low);
    const hit = accountAt(accounts, words, out || into ? i + 1 : i);
    if (!hit) continue;
    const size = hit.count + (out || into ? 1 : 0);
    // Без перевода «на карту» — это куда пришли деньги, а «подарочная карта 500» — вовсе не счёт
    const instrumental = /(ой|ою|ей|ею|ом|ем|ами|ями|ими|ыми)$/.test(low);
    if (!transfer && !out && !into && !instrumental && i < amountAt) continue;
    if (hit.tie) result.vague = true;
    words.splice(i, size);
    if (i < amountAt) amountAt -= size;
    i--;
    if (out) result.from ??= hit.account;
    else if (into) result.to ??= hit.account;
    else bare.push(hit.account);
  }
  // «перевод 1000 карта наличные»: первый — откуда, единственный — куда
  if (transfer) {
    if (bare.length > 1) result.from ??= bare.shift();
    if (bare.length) { if (result.to) result.from ??= bare[0]; else result.to = bare[0]; }
  } else {
    if (new Set([result.from, result.to, ...bare].filter(Boolean)).size > 1) result.vague = true;
    result.from ??= result.to ?? bare[0] ?? null;
  }
  return result;
}

// --- Категория ---

// Слова → названия категорий по убыванию точности
const FOOD = [/продукт|супермаркет/, /^еда|питани/];
const CAFE = [/кафе|ресторан/, /^еда|питани/];
const RIDE = [/транспорт|проезд|дорог/, /машин|авто/];
const FUN = [/развлеч|досуг/];
// Подходящей категории нет — «Другое»: человек видит, куда записано, и может исправить
const OTHER = /^(друг|проч|разн|інш)/;
const RULES = [
  ['expense', /^(кофе|кава|каву|латте|капучино|эспрессо|чай|круассан)$/, [/кофе|^кав/, ...CAFE]],
  ['expense', /^(обед|ужин|завтрак|перекус|кафе|ресторан|пицц|суши|шаурм|шаверм|бургер|макдональд|мак$|kfc|glovo|глово|wolt|волт|столов|доставка)/, CAFE],
  ['expense', /^(продукт|магазин|супермаркет|атб|сильпо|сільпо|novus|новус|фора|ашан|варус|хлеб|молок|мяс|овощ|фрукт|рынок|вода$|вкусняш|сладк|морожен|печень|шоколад)/, FOOD],
  ['expense', /^(такси|таксі|uber|убер|bolt|болт|uklon|уклон)/, [/такси/, ...RIDE]],
  ['expense', /^(проезд|автобус|маршрутк|метро|трамва|троллейбус|электричк|поезд|жетон)/, RIDE],
  ['expense', /^(бензин|заправк|топлив|азс|wog|okko|окко|парковк|мойк)/, [/топлив|бензин/, /машин|авто/, /транспорт/]],
  ['expense', /^(аренд|квартир|коммунал|комунал|свет$|газ$|отоплен|электр)/, [/коммунал|аренд|квартир/, /^дом|жил|быт/]],
  ['expense', /^(епицентр|эпицентр|jysk|юск|ikea|икеа|бытов|побутов|порошок|хозтовар|мебел)/, [/^дом|жил|быт|ремонт/]],
  ['expense', /^(инет|інет|интернет|мобильн|пополнени|киевстар|київстар|kyivstar|vodafone|водафон|lifecell|лайф)/, [/интернет/, /связь|телефон/]],
  ['expense', /^(аптек|лекарств|таблетк|витамин|врач|стоматолог|анализ)/, [/аптек/, /здоров|медиц/]],
  ['expense', /^(футболк|джинс|кроссовк|обув|куртк|носки|штан|одежд)/, [/одежд|обув/]],
  ['expense', /^(стрижк|парикмахер|барбер|шампун|космет|маникюр)/, [/уход|красот/, /здоров/]],
  ['expense', /^(курс|учеб|репетитор|книг|школ|тетрад)/, [/книг/, /учеб|образов/]],
  ['expense', /^(зал$|спортзал|абонемент|фитнес|тренировк|бассейн|протеин)/, [/^спорт|фитнес/]],
  ['expense', /^(кино|театр|концерт|игра|игры|steam|стим|бар|пиво|клуб|боулинг)/, [/кино|игр/, ...FUN]],
  ['expense', /^(netflix|нетфликс|spotify|спотифай|youtube|ютуб|icloud|айклауд|подписк|chatgpt)/, [/подписк/, ...FUN]],
  ['expense', /^(сигарет|цигарк|табак|стики)/, [/сигарет|курен|табак/, OTHER]],
  ['expense', /^(корм$|корма$|кот$|кота$|коту$|кошк|собак|ветеринар|ветклин|зоомаг)/, [/питом|животн|^кот|кошк|собак/, OTHER]],
  ['expense', /^(почт|пошт|укрпошт|укрпочт|нп$|посылк)/, [/почт|достав/, OTHER]],
  ['expense', /^(донат|благотвор|збор$|зсу$|всу$)/, [/донат|благотв/, OTHER]],
  ['expense', /^(штраф|налог|податок|пошлин|госпошлин)/, [/штраф|налог/, OTHER]],
  // Покупают там разное: только подсказка, решает человек
  ['expense', /^(rozetka|розетка|розетке|prom$|пром$|olx|олх|aliexpress|алиэкспресс|temu|тему$|amazon|амазон)/, [/покупк|техник/, OTHER], 'soft'],
  ['expense', /^(подар|цветы|букет)/, [/подар|праздн/]],
  ['income', /^(зп|зарплат|аванс|оклад|преми|получк)/, [/зарплат|оклад/, /^работ/]],
  ['income', /^(подработк|фриланс|халтур|чаевые)/, [/подработ|фриланс/]],
  ['income', /^(продал|продаж)/, [/продаж/]],
  ['income', /^(кешбэк|кэшбэк|кешбек|проценты|дивиденд|возврат)/, [/процент|кешб|кэшб/, /друг/]],
  ['income', /^(стипенди|пенси)/, [/стипенд|пенси/, /друг/]],
];

// Слова смотрим по порядку: в «такси домой» главное — такси, а не дом
function guess(data, words, type) {
  const types = type ? [type] : ['expense', 'income'];
  const all = types.flatMap((t) => categoryChoices(data, t));
  const known = new Map(all.map((c) => [c.id, c]));
  const past = data.operations.filter((o) => o.note && !o.debt && !o.refund && known.has(o.categoryId)).map((o) => ({ words: wordsOf(o.note), category: known.get(o.categoryId) }));
  const lows = words.flatMap((w) => wordsOf(w.low));
  if (!lows.length) return null;
  const before = past.findLast((o) => o.words.length === lows.length && lows.every((w, i) => same(w, o.words[i])));
  if (before) return { category: before.category, how: 'как в прошлый раз' };
  for (const word of lows) {
    const byName = all.find((c) => wordsOf(c.name).some((w) => same(w, word)));
    if (byName) return { category: byName, how: 'по названию' };
    const used = word.length > 2 && past.findLast((o) => same(o.words[0] ?? '', word));
    if (used) return { category: used.category, how: 'как в прошлый раз' };
    for (const [t, rule, names, soft] of RULES) {
      if (!types.includes(t) || !rule.test(word)) continue;
      let by = null;
      const category = names.map((n) => { const c = categoryChoices(data, t).find((x) => n.test(plain(x.name))); if (c) by ??= n; return c; }).find(Boolean);
      if (category) return { category, how: 'по слову', soft: Boolean(soft), spare: by === OTHER };
      return { type: t };
    }
  }
  return null;
}

// Точно ли поняли. Любое сомнение — и человек увидит форму
function isSure(data, { draft, rest, sum, found, account, named: byHand, vague, dotted }) {
  const { category } = found ?? {};
  const usable = accountChoices(data).filter((a) => !isInvest(a));
  // Сомнений, с какого счёта, нет: назвали сами, счёт один или выбран основной
  const main = mainAccount(data) ?? (byHand ? account : usable.length === 1 ? usable[0] : null);
  if (!sum?.only || dotted || vague || !category || found.soft || category.intoId || !account || isInvest(account)) return false;
  if (sum.currency && sum.currency !== draft.currency) return false;
  if (draft.currency !== 'UAH' && draft.currency !== account.currency) return false;
  if (rest.some((w) => /^[\d.,]+$/.test(w.low) || DAYS.has(w.low))) return false;
  const lows = rest.flatMap((w) => wordsOf(w.low));
  // Раньше писали слово в слово так же
  const past = data.operations.filter((o) => o.type !== 'transfer' && !o.debt && !o.refund && (draft.note ? wordsOf(o.note).join(' ') === lows.join(' ') : !o.note && o.categoryId === category.id));
  const habit = past.length && past.every((o) => o.categoryId === category.id);
  if (!habit) {
    if (draft.note && past.length) return false;
    const names = data.categories.filter((c) => !c.archived && wordsOf(c.name).some((w) => lows.some((x) => same(w, x))));
    // С основным счётом хватает и знакомого слова: «кофе» — это «Еда»
    const byWord = main && !names.length && found.how === 'по слову';
    if (!byWord && (names.length !== 1 || names[0] !== category || !wordsOf(category.name).some((w) => lows.includes(w)))) return false;
    if (lows.some((w) => { const other = guess(data, [{ low: w }], ''); return other && other.category !== category; })) return false;
  }
  if (byHand || account === main) return true;
  return Boolean(habit) && past.every((o) => o.accountId === account.id);
}

// Для выписки: категория по описанию операции
export function guessCategory(data, text, type) {
  const found = guess(data, split(text), type);
  return (!found?.spare && found?.category) || null;
}

// Понятно всё, кроме счёта, а основной ещё не выбран: чем платить, спросим одной кнопкой
export function payWith(data, text, today) {
  if (data.settings.some((s) => s.id === 'main') || parseQuick(data, text, today)?.sure) return [];
  const list = accountChoices(data).filter((a) => !isInvest(a) && parseQuick(putSetting('main', { accountId: a.id })(data), text, today)?.sure);
  const daily = list.filter((a) => !/накоп|копил|заощад|депозит/.test(plain(a.name)));
  return daily.length > 1 ? daily : list.length > 1 ? list : [];
}

// --- Всё вместе ---

// «снял 1000», «снял с карты 1000 наличными» — деньги просто сменили место. «Снял квартиру» — трата
const CASHOUT = /^(снял|сняла|зняв|зняла|снятие|зняття|обналичил|обналичила)$/;
const ABOUT_CASH = /^(с|со|з|із|из|в|во|у|на|деньги|денег|гроші|кеш|кэш|банкомат.*|атм|нал|налом|налик.*|наличк.*|наличн.*|готівк.*)$/;
const isCash = (account) => NICKNAMES[0][0].test(plain(account.name));

const TRANSFER = /^(перевод|перевел|перевела|перевести|перекинул|перекинула|переказ)$/;
// end — после слова стоит запятая, плюс или точка с запятой: дальше другая трата
export function split(text) {
  const words = [];
  let minus = false;
  // «640-100» и «640 - 100» — вычитание, а «кофе - 85» — просто тире
  for (const piece of text.trim().replace(/(\s\d+(?:[.,]\d{1,2})?)[-−–](\d+(?:[.,]\d{1,2})?)(?=\s|$)/g, '$1 -$2')
    .replace(/(\d)\s+%/g, '$1%').replace(/(\d)\s*[*×]\s*(?=\d)/g, '$1х').replace(/(\d)\s+[xх]\s*(?=\d)/gi, '$1х').split(/\s+/)) {
    const raw = piece.replace(/^[«"(]+|[»"),;:!?]+$/g, '');
    const end = /[,;]["»)]*$/.test(piece) || /^[+&]$/.test(piece);
    const dash = /^[-−–]$/.test(raw) && /\d$/.test(words.at(-1)?.low ?? '');
    if (/[\p{L}\p{N}$€₴]/u.test(raw)) words.push({ raw, low: plain(raw), ...(end ? { end } : {}), ...(minus ? { minus } : {}) });
    else if (end && words.length) words.at(-1).end = true;
    minus = dash;
  }
  return words;
}

// Возврат за покупку. «Вернул» и «вернули» говорят и о долге, поэтому им нужна ещё и понятная покупка
const REFUND = /^(возврат|повернення|рефанд|refund)$/;
const RETURNED = /^(вернул|вернула|вернули|возвратили|повернув|повернула|повернули)$/;
const NOT_SHOP = /^(долг|борг|займ|позик|кредит|налог|податок|податк|ндс|пдв|ндфл|вычет)/;
function takeRefund(data, words) {
  const at = words.findIndex((w) => REFUND.test(w.low) || RETURNED.test(w.low));
  if (at < 0 || words.some((w) => NOT_SHOP.test(w.low))) return null;
  // Своя статья дохода «Возвраты» — человек уже решил, как это записывать
  if (categoryChoices(data, 'income').some((c) => /возврат|повернен/.test(plain(c.name)))) return null;
  const rest = words.filter((w, i) => i !== at && !/^(за|на|от|из|с|в|во|від|з|із|мне|мені)$/.test(w.low));
  const found = guess(data, rest, 'expense');
  if (!REFUND.test(words[at].low) && !found?.category) return null;
  return { rest, found: found?.category && !found.category.intoId ? found : null };
}

// Пустая строка — null
export function parseQuick(data, text, today) {
  const words = spoken(split(text));
  if (!words.length) return null;
  const all = words.map((w) => w.low);
  const date = takeDate(words, today);
  // «900 10.12»: дата числом без года может оказаться и суммой
  const dotted = all.some((w) => /^\d{1,2}\.\d{2}$/.test(w) && !words.some((x) => x.low === w));
  const sum = takeAmount(words);
  // Где стояла сумма: слова до и после неё читаются по-разному
  const amountAt = sum ? sum.at : words.length;
  let transfer = !sum?.plus && words.some((w) => TRANSFER.test(w.low));
  const accounts = accountChoices(data);
  const rest = words.filter((w) => !transfer || !TRANSFER.test(w.low));
  const cash = !sum?.plus && accounts.find((a) => isCash(a) && !isInvest(a) && (!sum?.currency || fits(a, sum.currency)));
  const cards = accounts.filter((a) => !isCash(a) && !isInvest(a));
  const cashOut = Boolean(cash && cards.length) && rest.some((w) => CASHOUT.test(w.low))
    && rest.every((w) => CASHOUT.test(w.low) || ABOUT_CASH.test(w.low) || accounts.some((a) => named(a, w.low)));
  if (cashOut) {
    transfer = true;
    rest.splice(0, rest.length, ...rest.filter((w) => !CASHOUT.test(w.low) && (!ABOUT_CASH.test(w.low) || /^(с|со|з|із|из)$/.test(w.low))));
  }
  let { from, to, vague } = takeAccounts(accounts, rest, transfer ? 0 : amountAt, transfer);
  if (cashOut) {
    from = [from, to].find((a) => a && cards.includes(a)) ?? null;
    to = cash;
    rest.length = 0;
  }
  // «перевод маме 500» — это трата, а не перевод между своими счетами
  if (transfer && !to && rest.length) {
    transfer = false;
    rest.splice(0, rest.length, ...words.filter((w) => rest.includes(w) || TRANSFER.test(w.low)));
  }
  while (/^(за|на|в|во|от|для)$/.test(rest[0]?.low ?? '')) rest.shift();
  while (/^(за|на|в|во|с|со|из|от|для)$/.test(rest.at(-1)?.low ?? '')) rest.pop();

  const byHand = Boolean(from);
  const draft = operationDraft(data, null, today);
  const last = accounts.find((a) => a.id === draft.accountId);
  const { currency } = sum ?? {};
  if (cashOut) from ??= cards.includes(last) ? last : cards.find((a) => a.currency === cash.currency) ?? cards[0];
  else if (transfer) {
    if (!to && accounts.length === 2) to = accounts.find((a) => a !== (from ?? last));
    from ??= last !== to ? last : accounts.find((a) => a !== to);
  }
  // Названной валютой с этого счёта заплатить нельзя — берём подходящий
  from ??= !currency || (last && fits(last, currency)) ? last : accounts.find((a) => fits(a, currency)) ?? last;
  const refund = transfer ? null : takeRefund(data, rest);
  const found = transfer ? null : refund ? refund.found : guess(data, rest, sum?.plus ? 'income' : '');
  const type = transfer ? 'transfer' : refund ? 'refund' : sum?.plus ? 'income' : found?.category?.type ?? found?.type ?? 'expense';
  // Слово, которое и есть название категории, повторять в комментарии незачем
  const spare = found?.category && (refund?.rest ?? rest).every((w) => wordsOf(found.category.name).some((n) => same(n, w.low)));
  Object.assign(draft, {
    type,
    date,
    amount: sum ? moneyInput(sum.minor) : '',
    currency: currency && from && fits(from, currency) ? currency : from?.currency ?? 'UAH',
    accountId: from?.id ?? '',
    toAccountId: transfer ? to?.id ?? '' : '',
    categoryId: found?.category?.id ?? '',
    note: spare ? '' : rest.map((w, i) => (sum?.sum && w.end && i < rest.length - 1 ? `${w.raw},` : w.raw)).join(' '),
    from: text.trim(),
    ...(sum?.sum ? { sum: sum.sum } : {}),
    several: sum?.several ? moneyInput(sum.minor) : '',
    how: refund && found ? `Возврат уменьшит расход в категории «${found.category.name}».` : cashOut ? 'Снятие наличных — это перевод между своими счетами, а не трата.' : found?.category ? `Категория «${found.category.name}» — ${found.how}.` : '',
  });
  draft.sure = !transfer && isSure(data, { draft, rest: refund?.rest ?? rest, sum, found, account: from, named: byHand, vague, dotted });
  return draft;
}

// Что осталось сделать человеку
export function quickHint(draft) {
  const missing = [
    !draft.amount && 'сумму',
    draft.currency !== 'UAH' && draft.amount && !draft.base && 'сумму в гривне',
    draft.type !== 'transfer' && !draft.categoryId && 'категорию',
    draft.type === 'transfer' && !draft.toAccountId && 'счёт, на который переводите',
  ].filter(Boolean);
  const several = draft.sum ? `${/[−×%]/.test(draft.sum) ? 'Посчитал' : 'Сложил'}: ${draft.sum}.` : draft.several ? `Чисел несколько, сумма — ${draft.several}.` : '';
  return [several, ...(missing.length ? [`Не понял ${missing.join(' и ')} — укажите в форме.`] : [draft.how, 'Проверьте и сохраните.'])].filter(Boolean).join(' ');
}
