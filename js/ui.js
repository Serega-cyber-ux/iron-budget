// Общие детали экранов.
import { el } from './shell.js';

export const card = (doc, title, ...children) => el(doc, 'section', { class: 'card' }, title && el(doc, 'h2', {}, title), ...children);
export const text = (doc, value) => el(doc, 'p', {}, value);
export const button = (doc, label, click, kind = '') => el(doc, 'button', { class: `button ${kind}`.trim(), type: 'button', click }, label);
export const linkButton = (doc, label, href, kind = '') => el(doc, 'a', { class: `button ${kind}`.trim(), href }, label);
export const fact = (doc, name, value, id) => el(doc, 'div', {}, el(doc, 'dt', {}, name), el(doc, 'dd', id ? { id } : {}, value));

function bar(doc, share) {
  const fill = el(doc, 'i');
  fill.style.width = `${Math.min(100, Math.max(0, share * 100))}%`;
  return el(doc, 'div', { class: 'bar', 'aria-hidden': 'true' }, fill);
}

export const scale = (doc, name, value, share, note) => [
  el(doc, 'div', { class: 'line' }, el(doc, 'span', {}, name), el(doc, 'b', {}, value)),
  bar(doc, share),
  el(doc, 'small', {}, note),
];
export const row = (doc, ...parts) => el(doc, 'li', { class: 'row' }, scale(doc, ...parts));
