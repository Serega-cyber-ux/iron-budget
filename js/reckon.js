// Счёт в строке: «2 кофе по 85», «кофе 85 х2», «такси 200 минус 10%», «ужин 900 чаевые 10%».
import { moneyInput, parseMoney } from './money.js';

const PERCENT = /^([+\-−–]?)(\d{1,3}(?:[.,]\d{1,2})?)%$/;
const PERCENT_WORD = /^(процент|відсот)/;
const LESS = /^(минус|мінус|скидк|знижк)/;
const MORE = /^(плюс|чаев|комисс|коміс|надбавк|сервис)/;
const QTY = /^(\d{1,3}(?:[.,]\d{1,3})?)(шт|кг|л|г|м)?\.?$/;
const UNIT = /^(шт|штук[аи]?|кг|кило.*|г|гр|грамм.*|л|литр.*|літр.*|пач.*|порци.*|бутыл.*|раз|раза|м|метр.*|дня|дней|час.*)\.?$/;
const PRICE = /^([$€₴]?)(\d+(?:[.,]\d{1,2})?)(\p{L}+\.?|[$€₴])?$/u;
const TIMES = /^(\d+(?:[.,]\d{1,2})?)[xх](\d+(?:[.,]\d{1,2})?)(\p{L}+\.?|[$€₴])?$/u;
const SAID = { два: '2', две: '2', дві: '2', три: '3', четыре: '4', чотири: '4', пять: '5', "п'ять": '5', шесть: '6', шість: '6', десять: '10' };
const quantity = (w) => QTY.exec(SAID[w?.low] ?? w?.low ?? '');
const comma = (s) => s.replace('.', ',');
const number = (s) => Number(s.replace(',', '.'));

// «10%» и «10 процентов»: { value, sign }, sign: -1, 1 или 0 — непонятно, вычесть или прибавить. Слова убирает
export function takePercent(words, any = false) {
  for (let i = 0; i < words.length; i += 1) {
    const two = /^\d{1,3}$/.test(words[i].low) && PERCENT_WORD.test(words[i + 1]?.low ?? '');
    const m = PERCENT.exec(two ? `${words[i].low}%` : words[i].low);
    const value = m && number(m[2]);
    if (!value || value > 100) continue;
    const near = [i - 1, i + (two ? 2 : 1)].find((n) => LESS.test(words[n]?.low ?? '') || MORE.test(words[n]?.low ?? ''));
    const sign = near !== undefined ? (LESS.test(words[near].low) ? -1 : 1) : m[1] === '+' ? 1 : m[1] || words[i].minus ? -1 : 0;
    if (!sign && !any) continue; // «молоко 2.5%» — это жирность
    const gone = new Set([words[i], two && words[i + 1], near !== undefined && words[near]]);
    const at = Math.min(i, near ?? i);
    if (near !== undefined && /^(с|со|з|із|зі)$/.test(words[at - 1]?.low ?? '')) gone.add(words[at - 1]);
    words.splice(0, words.length, ...words.filter((w) => !gone.has(w)));
    return { value, sign, at, text: `${comma(m[2])}%` };
  }
  return null;
}

export const share = (minor, value) => Math.round((minor * Math.round(value * 100)) / 10000);

export function withPercent(minor, percent) {
  const total = minor + percent.sign * share(minor, percent.value);
  return total > 0 ? { minor: total, sum: `${moneyInput(minor)} ${percent.sign < 0 ? '−' : '+'} ${percent.text} = ${moneyInput(total)}` } : null;
}

// Количество на цену: заменяет их в словах готовой суммой и возвращает, как считал
export function takeQuantity(words) {
  const numeric = (w) => PRICE.test(w?.low ?? '');
  for (let p = 1; p < words.length - 1; p += 1) {
    if (words[p].low !== 'по') continue;
    const price = PRICE.exec(words[p + 1].low);
    let q = p - 1;
    while (q >= 0 && !quantity(words[q]) && !words[q].end) q -= 1;
    const qty = quantity(words[q]);
    if (!price || !qty || (words[q].end && q < p - 1) || /^(с|со|з|із|от|від)$/.test(words[q - 1]?.low ?? '')) continue;
    const unit = Boolean(qty[2]) || UNIT.test(words[q + 1].low);
    // «такси 200 по 50» — уже не количество
    if (!unit && !(Number.isInteger(number(qty[1])) && number(qty[1]) <= 50)) continue;
    // «по 1 200»: пробел внутри цены
    let [digits, after, count] = [price[2], price[3] ?? '', 1];
    while (/^\d{1,3}(\d{3})*$/.test(digits) && !after && /^\d{3}$/.test(words[p + 1 + count]?.low ?? '')) { digits += words[p + 1 + count].low; count += 1; }
    const total = Math.round((parseMoney(digits) * Math.round(number(qty[1]) * 1000)) / 1000);
    if (!total) continue;
    const { end } = words[p + count];
    const text = `${price[1]}${moneyInput(total)}${after}`;
    words.splice(p, count + 1, { raw: text, low: text, ...(end ? { end } : {}) });
    words.splice(q, UNIT.test(words[q + 1]?.low ?? '') ? 2 : 1);
    return `${comma(qty[1])} × ${comma(digits)}${after && /^(к|k|т)/.test(after) ? after : ''} = ${text.replace(/[$€₴]/g, '').replace(/(грн|гр)\.?$/, '')}`;
  }
  // «85х2»: только если это единственное число. «Рамка 20х30 500» — размер
  const at = words.findIndex((w) => TIMES.test(w.low));
  if (at >= 0 && !words.some((w, i) => i !== at && numeric(w))) {
    const [, a, b, after = ''] = TIMES.exec(words[at].low);
    const total = Math.round(parseMoney(a) * number(b));
    if (!total) return null;
    words[at] = { ...words[at], raw: `${moneyInput(total)}${after}`, low: `${moneyInput(total)}${after}` };
    return `${comma(a)} × ${comma(b)} = ${moneyInput(total)}`;
  }
  // «кофе х2 85»
  const times = words.findIndex((w) => /^[xх]\d{1,2}$/.test(w.low));
  const rest = words.map((w, i) => (numeric(w) ? i : -1)).filter((i) => i >= 0);
  if (times < 0 || rest.length !== 1) return null;
  const n = Number(words[times].low.slice(1));
  const [, before, digits, after = ''] = PRICE.exec(words[rest[0]].low);
  const total = parseMoney(digits) * n;
  if (!total) return null;
  words[rest[0]] = { ...words[rest[0]], raw: `${before}${moneyInput(total)}${after}`, low: `${before}${moneyInput(total)}${after}` };
  words.splice(times, 1);
  return `${comma(digits)} × ${n} = ${moneyInput(total)}`;
}
