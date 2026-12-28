// Обмен из строки: «купил 50 долларов», «продал 100 евро по 47». Это перевод между своими счетами, а не трата.
// Сам ничего не записывает: открывается заполненная форма перевода.
import { accountChoices, autofill, operationDraft } from './edit.js';
import { moneyInput, scaled } from './money.js';
import { isInvest } from './stats.js';
import { mainAccount } from './settings.js';
import { CURRENCY_WORDS, currencyWord, split, takeAccounts, takeAmount, takeDate, wordsOf } from './quick.js';
import { spoken } from './spoken.js';

const BUY = /^(купил|купила|купив|покупка|купівля)$/;
const SELL = /^(продал|продала|продав|продаж|продажа)$/;
const SWAP = /^(поменял|поменяла|обменял|обменяла|обмен|поміняв|поміняла|обміняв|обміняла|обмін)$/;
const SMALL = /^(по|за|на|в|во|с|со|з|із|из|курс|курсу|обменке|обменник|обменнике|обмінник|обміннику|банке|банку|кассе|касі|валюту|валюты|сам|сама)$/;
const SIGN = { UAH: '₴', USD: '$', EUR: '€' };
const NAMES = { USD: 'доллары', EUR: 'евро' };
export const nameOfCurrency = (currency) => NAMES[currency];

// null — это не обмен. { need } — нет счёта в этой валюте. Иначе { draft }
export function parseExchange(data, text, today) {
  const words = spoken(split(text));
  const verb = words.find((w) => BUY.test(w.low) || SELL.test(w.low) || SWAP.test(w.low));
  if (!verb) return null;
  words.splice(words.indexOf(verb), 1);
  const date = takeDate(words, today);
  // «доллары 50» → «50 доллары»: валюта понятна и до числа
  const first = words.findIndex((w) => currencyWord(w.low));
  if (first >= 0 && currencyWord(words[first].low) !== 'UAH' && /^\d/.test(words[first + 1]?.low ?? '') && !/\d$/.test(words[first - 1]?.low ?? '')) words.splice(first, 2, words[first + 1], words[first]);
  // Каждое число — со словом перед ним: «по 42», «за 2100», «на 50 долларов»
  const sums = [];
  for (;;) {
    const at = words.findIndex((w) => /^[$€₴]?\d/.test(w.low));
    if (at < 0) break;
    const before = words[at - 1]?.low ?? '';
    let end = at + 1;
    while (words[end] && !/^[$€₴]?\d/.test(words[end].low) && (CURRENCY_WORDS.test(words[end].low) || /^(тыс|тис|тысяч.*|тисяч.*)\.?$/.test(words[end].low))) end += 1;
    while (/^\d{3}$/.test(words[end]?.low ?? '')) end += 1;
    while (words[end] && CURRENCY_WORDS.test(words[end].low)) end += 1;
    // takeAmount знает не все падежи: «доллары» → «$»
    const piece = words.splice(at, end - at).map((w) => (currencyWord(w.low) ? { raw: w.raw, low: SIGN[currencyWord(w.low)] } : w));
    const sum = takeAmount(piece);
    if (!sum || piece.length) return null;
    sums.push({ ...sum, before });
  }
  const foreign = sums.filter((x) => x.currency && x.currency !== 'UAH');
  const rest = sums.filter((x) => !foreign.includes(x));
  if (foreign.length !== 1 || rest.length > 1) return null;
  const [{ currency, minor, before }] = foreign;

  // Кто завёл для этого категорию, тот уже решил, как записывать
  if (data.categories.some((c) => !c.archived && wordsOf(c.name).some((w) => /^(валют|обмен|обмін|доллар|долар)/.test(w)))) return null;
  const open = accountChoices(data);
  const { from, to } = takeAccounts(open, words, 0, true);
  // Осталось другое слово («купил книгу 25 долларов») — это покупка
  if (!words.every((w) => SMALL.test(w.low))) return null;

  const buying = BUY.test(verb.low) || (SWAP.test(verb.low) && before === 'на');
  const pick = (code) => [from, to].find((a) => a?.currency === code) ?? [mainAccount(data)].find((a) => a?.currency === code)
    ?? open.find((a) => a.currency === code && !isInvest(a)) ?? open.find((a) => a.currency === code);
  const [far, near] = [pick(currency), pick('UAH')];
  if (!far) return { need: currency };
  if (!near) return null;
  // Сколько гривен: названо целиком, по курсу из строки или по сохранённому курсу
  const [price] = rest;
  const hryvnia = !price ? null : price.before === 'по' || /^курс/.test(price.before) ? scaled(minor, price.minor, 100) : price.minor;
  const draft = {
    ...operationDraft(data, null, today),
    type: 'transfer', date, from: text.trim(),
    accountId: buying ? near.id : far.id,
    toAccountId: buying ? far.id : near.id,
    currency: buying ? 'UAH' : currency,
    sure: false,
  };
  if (buying) {
    // Гривны по курсу: считаем так же, как при продаже
    const guess = { ...draft, type: 'expense', currency, accountId: far.id, amount: moneyInput(minor), base: '', baseAuto: true };
    autofill(data, guess);
    Object.assign(draft, { amount: hryvnia ? moneyInput(hryvnia) : guess.base, toAmount: moneyInput(minor), toAuto: false });
  } else {
    Object.assign(draft, { amount: moneyInput(minor), base: hryvnia ? moneyInput(hryvnia) : '', baseAuto: !hryvnia });
    autofill(data, draft);
  }
  const known = buying ? draft.amount : draft.base;
  const how = 'Это обмен: деньги остаются вашими, в расходы и доходы он не попадёт.';
  draft.hint = `${how} ${known ? `${hryvnia ? 'Проверьте' : 'Гривны посчитал по сохранённому курсу, проверьте'} и сохраните.` : `Укажите, сколько гривен ${buying ? 'отдали' : 'получили'}.`}`;
  return { draft };
}
