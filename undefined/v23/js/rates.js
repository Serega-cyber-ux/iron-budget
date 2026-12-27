// Сегодняшний курс из открытого списка monobank. Ключ не нужен, о человеке ничего не отправляется.
// Берём курс продажи: столько стоит купить доллар или евро. Поле можно исправить — тогда его не трогаем.
import { parseRate, rateInput } from './money.js';
import { rateOf } from './stats.js';
import { putSetting, setting } from './settings.js';

const HOST = 'api.monobank.ua';
const CODES = { 840: 'USD', 978: 'EUR' };
const UAH = 980;
const FRESH = 10 * 60e3; // банк обновляет список не чаще раза в пять минут
const AGAIN = 60e3; // после неудачи сразу не повторяем
const TIMEOUT = 8000;

export function readRates(list) {
  const rates = {};
  for (const x of Array.isArray(list) ? list : []) {
    const currency = CODES[x?.currencyCodeA];
    const rate = Number(x?.rateSell || x?.rateCross);
    const known = currency && x.currencyCodeB === UAH && Number.isFinite(rate) && parseRate(rate.toFixed(4));
    if (known) rates[currency] = known;
  }
  return rates;
}

export function createRates({ win, now = () => Date.now() }) {
  let at = 0;
  let rates = {};
  let state = 'wait'; // wait, ok, fail
  let running = null;

  async function ask() {
    try {
      const response = await win.fetch(`https:${'//'}${HOST}/bank/currency`, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
      const next = response.ok ? readRates(await response.json()) : {};
      if (Object.keys(next).length) { rates = next; state = 'ok'; } else state = 'fail';
    } catch { state = 'fail'; }
    if (state === 'fail') rates = {};
    at = now();
  }
  return {
    get rates() { return rates; },
    get state() { return state; },
    get time() { return new Date(at); },
    get due() { return !at || now() - at > (state === 'ok' ? FRESH : AGAIN); },
    load() {
      running ??= ask().finally(() => { running = null; });
      return running;
    },
  };
}

// Пора ли обновить сохранённый курс: раз в день, если человек это не выключил
export function dailyDue(data, today) {
  const saved = setting(data, 'rates');
  return saved.auto !== false && Boolean(saved.USD || saved.EUR) && (saved.at ?? '') < today;
}
// Меняются только валюты, у которых курс уже был
export function dailyRates(rates, today) {
  return (data) => {
    const saved = setting(data, 'rates');
    const next = Object.fromEntries(Object.values(CODES).filter((c) => saved[c] && rates[c]).map((c) => [c, rates[c]]));
    if (!dailyDue(data, today) || !Object.keys(next).length) return data;
    return putSetting('rates', { ...saved, ...next, at: today })(data);
  };
}

// Какие поля курса есть на странице: [поле, валюта, что сохранено]
export function rateFields(data, page, draft) {
  if (page === 'rates') return Object.values(CODES).map((c) => [c, c, rateOf(data, c) ? rateInput(rateOf(data, c)) : '']);
  if (['account', 'invest'].includes(page) && draft && draft.currency !== 'UAH' && !draft.to && !rateOf(data, draft.currency)) return [['rate', draft.currency, '']];
  return [];
}

// Подставляет курс туда, где человек ничего не менял; отвечает, какие поля изменились
export function fillRates(draft, fields, rates) {
  draft.auto ??= {};
  draft.autoFor ??= {};
  return fields.filter(([name, currency, saved]) => {
    // Сменили валюту — вписанный курс относился к прежней
    const other = name in draft.autoFor && draft.autoFor[name] !== currency;
    draft.autoFor[name] = currency;
    const mine = !other && (name in draft.auto ? draft[name] !== draft.auto[name] : draft[name] !== saved);
    if (mine || !rates[currency]) return false;
    const value = rateInput(rates[currency]);
    draft.auto[name] = value;
    const changed = draft[name] !== value;
    draft[name] = value;
    return changed;
  }).map(([name]) => name);
}

const pad = (n) => String(n).padStart(2, '0');
export function rateNote(live) {
  if (live.state === 'wait') return 'Узнаём сегодняшний курс…';
  if (live.state === 'fail') return 'Курс узнать не удалось, впишите его сами.';
  return `Курс продажи monobank на ${pad(live.time.getHours())}:${pad(live.time.getMinutes())}. Можно исправить.`;
}
