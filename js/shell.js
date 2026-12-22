import { SECTIONS } from './sections.js';
import { VERSION } from './version.js';
import { offlineLabel, hasUpdate } from './offline.js';

const SVG = 'http://www.w3.org/2000/svg';

// Текст всегда вставляется как текст, а не как HTML.
export function el(doc, tag, attrs = {}, ...children) {
  const node = doc.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function icon(doc, d) {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

export function renderNav(doc, nav, activeId) {
  nav.replaceChildren(...SECTIONS.map((s) => {
    const link = el(doc, 'a', { href: `#${s.id}` }, icon(doc, s.icon), el(doc, 'span', {}, s.title));
    if (s.id === activeId) link.setAttribute('aria-current', 'page');
    return link;
  }));
}

function updateCard(doc, onUpdate) {
  const button = el(doc, 'button', { class: 'button', type: 'button' }, 'Обновить сейчас');
  button.addEventListener('click', onUpdate);
  return el(doc, 'section', { class: 'card', id: 'update' },
    el(doc, 'h2', {}, 'Обновление загружено'),
    el(doc, 'p', {}, 'Новая версия включится сама при следующем запуске.'),
    button);
}

function fact(doc, name, value, id) {
  return el(doc, 'div', {}, el(doc, 'dt', {}, name), el(doc, 'dd', { id }, value));
}

export function renderSection(doc, content, section, { offline, onUpdate }) {
  const page = el(doc, 'div', { class: 'page' },
    el(doc, 'p', { class: 'brand' }, 'Iron Budget'),
    el(doc, 'h1', {}, section.title));
  if (hasUpdate(offline, VERSION)) page.append(updateCard(doc, onUpdate));
  if (section.id === 'more') {
    page.append(
      el(doc, 'section', { class: 'card' },
        el(doc, 'h2', {}, 'О приложении'),
        el(doc, 'dl', { class: 'facts' },
          fact(doc, 'Версия', VERSION, 'version'),
          fact(doc, 'Работа без интернета', offlineLabel(offline), 'offline'))),
      el(doc, 'section', { class: 'card' },
        el(doc, 'h2', {}, 'Ваши данные'),
        el(doc, 'p', {}, 'Приложение ничего не отправляет в интернет.')));
  } else {
    page.append(el(doc, 'section', { class: 'card' },
      el(doc, 'h2', {}, 'Пока пусто'),
      el(doc, 'p', {}, section.empty)));
  }
  content.replaceChildren(page);
}
