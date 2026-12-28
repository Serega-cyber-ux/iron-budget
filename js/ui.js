// Общие детали экранов.
import { formatMoney } from './money.js';
import { el, icon } from './shell.js';
import { UI_ICONS, iconOf } from './icons.js';

export const card = (doc, title, ...children) => el(doc, 'section', { class: 'card' }, title && el(doc, 'h2', {}, title), ...children);
export const text = (doc, value) => el(doc, 'p', {}, value);
export const button = (doc, label, click, kind = '') => el(doc, 'button', { class: `button ${kind}`.trim(), type: 'button', click }, label);
export const linkButton = (doc, label, href, kind = '') => el(doc, 'a', { class: `button ${kind}`.trim(), href }, label);
export const fact = (doc, name, value, id) => el(doc, 'div', {}, el(doc, 'dt', {}, name), el(doc, 'dd', id ? { id } : {}, value));

// Цветная плитка со значком. Цвет — через свойство: стили в разметке запрещены политикой страницы
function drawTile(doc, d, color) {
  const box = el(doc, 'span', { class: 'tile', 'aria-hidden': 'true' }, icon(doc, d));
  if (color) box.style.setProperty('--tile', color);
  return box;
}
// Для счёта или категории
export function tile(doc, item) {
  const { d, color } = iconOf(item);
  return drawTile(doc, d, color);
}
// Для меню и разделов, в главном цвете
export const uiTile = (doc, name) => drawTile(doc, UI_ICONS[name]);

// Крупная сумма: копейки мельче, чтобы не мешали читать главное
export function bigMoney(doc, amount) {
  const [whole, rest] = formatMoney(amount).split(',');
  return rest ? [whole, el(doc, 'span', { class: 'cents' }, `,${rest.slice(0, 2)}`), rest.slice(2)] : [whole];
}

// Сумма в половине экрана: длинная — мельче, чтобы не рвалась посреди числа
export function tileSum(doc, id, amount) {
  const value = formatMoney(amount);
  const size = value.length > 14 ? ' huge' : value.length > 9 ? ' long' : '';
  return el(doc, 'div', { class: 'fit' }, el(doc, 'p', { class: `sum${size}`, id }, value));
}

// Кольцо: какая доля осталась или заполнена. Число рядом, поэтому само кольцо не озвучивается
export function ring(doc, share, name, state = '') {
  const svg = icon(doc, 'M18 3a15 15 0 1 1 0 30a15 15 0 1 1 0-30');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('class', 'track');
  const arc = icon(doc, 'M18 3a15 15 0 1 1 0 30a15 15 0 1 1 0-30');
  arc.setAttribute('viewBox', '0 0 36 36');
  arc.setAttribute('class', 'arc');
  const part = Math.round(Math.min(1, Math.max(0, share)) * 100);
  arc.children[0].setAttribute('pathLength', '100');
  arc.children[0].setAttribute('stroke-dasharray', `${part} 200`);
  if (!part) arc.setAttribute('class', 'arc none');
  return el(doc, 'div', { class: `ring ${state}`.trim(), 'aria-hidden': 'true' }, svg, arc, icon(doc, UI_ICONS[name]));
}

function bar(doc, share, state) {
  const fill = el(doc, 'i');
  fill.style.width = `${Math.min(100, Math.max(0, share * 100))}%`;
  return el(doc, 'div', { class: `bar ${state}`.trim(), 'aria-hidden': 'true' }, fill);
}

export const scale = (doc, name, value, share, note, state = '') => [
  el(doc, 'div', { class: 'line' }, el(doc, 'span', {}, name), el(doc, 'b', {}, value)),
  bar(doc, share, state),
  el(doc, 'small', { class: state }, note),
];
// Плитка слева, остальное справа
export const beside = (doc, picture, ...children) => [picture, el(doc, 'div', { class: 'body' }, ...children)];
