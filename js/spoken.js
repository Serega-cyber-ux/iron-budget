// Числа словами: «такси двести сорок» → «такси 240». Нужно, когда строку надиктовали.
const SMALL = new Map(Object.entries({
  один: 1, одна: 1, одну: 1, одно: 1, два: 2, две: 2, дві: 2, три: 3, четыре: 4, чотири: 4, пять: 5, "п'ять": 5, 'п’ять': 5, шесть: 6, шість: 6, семь: 7, сім: 7, восемь: 8, вісім: 8, девять: 9, "дев'ять": 9, 'дев’ять': 9,
  десять: 10, одиннадцать: 11, одинадцять: 11, двенадцать: 12, дванадцять: 12, тринадцать: 13, тринадцять: 13, четырнадцать: 14, чотирнадцять: 14, пятнадцать: 15, "п'ятнадцять": 15, 'п’ятнадцять': 15,
  шестнадцать: 16, шістнадцять: 16, семнадцать: 17, сімнадцять: 17, восемнадцать: 18, вісімнадцять: 18, девятнадцать: 19, "дев'ятнадцять": 19, 'дев’ятнадцять': 19,
  двадцать: 20, двадцять: 20, тридцать: 30, тридцять: 30, сорок: 40, пятьдесят: 50, "п'ятдесят": 50, 'п’ятдесят': 50, шестьдесят: 60, шістдесят: 60, семьдесят: 70, сімдесят: 70, восемьдесят: 80, вісімдесят: 80, девяносто: 90, "дев'яносто": 90, 'дев’яносто': 90,
  сто: 100, двести: 200, двісті: 200, триста: 300, четыреста: 400, чотириста: 400, пятьсот: 500, "п'ятсот": 500, 'п’ятсот': 500, шестьсот: 600, шістсот: 600, семьсот: 700, сімсот: 700, восемьсот: 800, вісімсот: 800, девятьсот: 900, "дев'ятсот": 900, 'дев’ятсот': 900,
}));
const THOUSAND = /^(тысяч[аиу]?|тисяч[аіу]?|тыщ[аиу]?)$/;
const HALF = /^(полторы|полтора|півтори|півтора)$/;
const HRYVNIA = /^(грн|гривн.*|гривен|₴)\.?$/;
const KOPECK = /^(коп|копе[ейк].*|копій.*)\.?$/;
const DAY = /^(день|дня|дней|дні|днів)$/;
const AGO = /^(назад|тому)$/;
const DIGITS = /^\d{1,3}$/;

// Число, которое начинается со слова at: { value, count, digits, words } или null
function numberAt(list, at) {
  let done = 0; // уже посчитанные тысячи
  let group = 0;
  let limit = 1000; // следующее слово должно быть меньше: «сто двадцать», но не «двадцать сто»
  let i = at;
  let digits = false;
  let words = 0;
  if (HALF.test(list[at].low)) return THOUSAND.test(list[at + 1]?.low) ? { value: 1500, count: 2, digits, words: 2 } : null;
  for (; i < list.length; i++) {
    const { low } = list[i];
    if (THOUSAND.test(low)) {
      if (done) break;
      done = (group || 1) * 1000;
      group = 0;
      limit = 1000;
      words += 1;
    } else {
      const small = SMALL.get(low);
      const n = small ?? (DIGITS.test(low) && limit === 1000 && (done || THOUSAND.test(list[i + 1]?.low)) ? Number(low) : null);
      if (n === null || n >= limit) break;
      if (small === undefined) digits = true; else words += 1;
      group += n;
      limit = small === undefined ? 0 : n >= 100 ? 100 : n >= 20 ? 10 : 0;
    }
    if (list[i].end) { i += 1; break; }
  }
  return i > at ? { value: done + group, count: i - at, digits, words } : null;
}

// list — слова { raw, low, end }. Возвращает новый список, исходный не меняет
export function spoken(list) {
  // «два кофе 90»: сумма уже есть цифрами, «два» — это количество
  const typed = list.some((w) => /\d/.test(w.low));
  const out = [];
  for (let i = 0; i < list.length;) {
    let n = numberAt(list, i);
    // «сто два дня назад»: сто — сумма, два — про дату
    if (n?.count > 1 && DAY.test(list[i + n.count]?.low ?? '') && AGO.test(list[i + n.count + 1]?.low ?? '')) n = numberAt(list.slice(0, i + n.count - 1), i);
    const next = list[i + (n?.count ?? 0)];
    // Маленькое число без «гривен» — скорее количество: «один кофе»
    const use = n && n.words && (n.digits || !typed) && (n.value >= 20 || HRYVNIA.test(next?.low ?? '') || KOPECK.test(next?.low ?? '') || DAY.test(next?.low ?? ''));
    if (!use) { out.push(list[i]); i += 1; continue; }
    const part = list.slice(i, i + n.count);
    out.push({ raw: part.map((w) => w.raw).join(' '), low: String(n.value), ...(part.at(-1).end ? { end: true } : {}) });
    i += n.count;
  }
  // «40 гривен 50 копеек» → «40,50 гривен»
  for (let i = 0; i + 2 < out.length; i++) {
    const [a, b, c, d] = out.slice(i, i + 4);
    const [cents, word] = HRYVNIA.test(b.low) ? [c, d] : [b, c];
    if (!/^\d+$/.test(a.low) || !/^\d{1,2}$/.test(cents.low) || !word || !KOPECK.test(word.low)) continue;
    const sign = HRYVNIA.test(b.low) ? b : { raw: 'грн', low: 'грн' };
    out.splice(i, sign === b ? 4 : 3, { raw: a.raw, low: `${a.low},${cents.low.padStart(2, '0')}` }, { raw: sign.raw, low: 'грн', ...(word.end ? { end: true } : {}) });
  }
  return out;
}
