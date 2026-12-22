// Суммы — целые числа в копейках (центах). Дробных чисел в данных не бывает.
export const CURRENCIES = { UAH: '₴', USD: '$', EUR: '€' };

const NBSP = '\u00a0';

export function formatMoney(minor, currency = 'UAH', { plus = false } = {}) {
  const abs = Math.abs(minor);
  const whole = String(Math.trunc(abs / 100)).replace(/\B(?=(\d{3})+$)/g, NBSP);
  const cents = abs % 100 ? `,${String(abs % 100).padStart(2, '0')}` : '';
  const sign = minor < 0 ? '−' : plus && minor > 0 ? '+' : '';
  return `${sign}${whole}${cents}${NBSP}${CURRENCIES[currency] ?? currency}`;
}
