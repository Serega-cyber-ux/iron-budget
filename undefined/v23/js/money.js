// Суммы — целые числа в копейках (центах). Дробных чисел в данных не бывает.
export const CURRENCIES = { UAH: '₴', USD: '$', EUR: '€' };

const MAX = 1e13;
const NBSP = '\u00a0';

export function formatMoney(minor, currency = 'UAH', { plus = false } = {}) {
  const abs = Math.abs(minor);
  const whole = String(Math.trunc(abs / 100)).replace(/\B(?=(\d{3})+$)/g, NBSP);
  const cents = abs % 100 ? `,${String(abs % 100).padStart(2, '0')}` : '';
  const sign = minor < 0 ? '−' : plus && minor > 0 ? '+' : '';
  return `${sign}${whole}${cents}${NBSP}${CURRENCIES[currency] ?? currency}`;
}

// «1 234,5» → 123450. Непонятный ввод — null, пустой — undefined.
export function parseMoney(text) {
  const clean = String(text).replace(/\s/g, '').replace(/^[−–]/, '-');
  if (!clean) return undefined;
  const m = /^(-?)(\d+)(?:[.,](\d{1,2}))?$/.exec(clean);
  if (!m) return null;
  const minor = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  if (minor > MAX) return null;
  return m[1] && minor ? -minor : minor;
}

// Сумма для поля ввода
export function moneyInput(minor) {
  const abs = Math.abs(minor);
  const cents = abs % 100 ? `,${String(abs % 100).padStart(2, '0')}` : '';
  return `${minor < 0 ? '-' : ''}${Math.trunc(abs / 100)}${cents}`;
}

// --- Курсы: целые десятитысячные гривны за единицу валюты ---

const UNIT = 10000;
const MAX_RATE = 1e10;

export function parseRate(text) {
  const clean = String(text).replace(/\s/g, '');
  if (!clean) return undefined;
  const m = /^(\d+)(?:[.,](\d{1,4}))?$/.exec(clean);
  const rate = m ? Number(m[1]) * UNIT + Number((m[2] ?? '').padEnd(4, '0')) : 0;
  return rate > 0 && rate <= MAX_RATE ? rate : null;
}

export function rateInput(rate) {
  const rest = String(rate % UNIT).padStart(4, '0').replace(/0+$/, '');
  return `${Math.trunc(rate / UNIT)}${rest ? `,${rest.padEnd(2, '0')}` : ''}`;
}

// a × b ÷ c с округлением; через BigInt, чтобы копейки не терялись на больших суммах
export function scaled(a, b, c) {
  const abs = (BigInt(Math.abs(a)) * BigInt(b) * 2n + BigInt(c)) / (BigInt(c) * 2n);
  return a < 0 ? -Number(abs) : Number(abs);
}
export const toBase = (amount, rate) => scaled(amount, rate, UNIT);
export const fromBase = (base, rate) => scaled(base, UNIT, rate);
