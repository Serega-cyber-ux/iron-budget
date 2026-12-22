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
