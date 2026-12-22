// Общие детали экранов.
import { el } from './shell.js';

export const card = (doc, title, ...children) => el(doc, 'section', { class: 'card' }, title && el(doc, 'h2', {}, title), ...children);
export const text = (doc, value) => el(doc, 'p', {}, value);
export const button = (doc, label, click, kind = '') => el(doc, 'button', { class: `button ${kind}`.trim(), type: 'button', click }, label);
export const linkButton = (doc, label, href, kind = '') => el(doc, 'a', { class: `button ${kind}`.trim(), href }, label);
