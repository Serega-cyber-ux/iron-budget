import { SECTIONS } from './sections.js';

const SVG = 'http://www.w3.org/2000/svg';

// Текст всегда вставляется как текст, а не как HTML.
export function el(doc, tag, attrs = {}, ...children) {
  const node = doc.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (typeof value === 'function') node.addEventListener(name, value);
    else node.setAttribute(name, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined));
  return node;
}

export function icon(doc, d) {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

export function renderNav(doc, nav, activeId, sections = SECTIONS) {
  // Раздел, убранный из панели, открывается из «Ещё»
  const active = sections.some((s) => s.id === activeId) ? activeId : 'more';
  // Если состав не менялся, меняем только отметку: так она переходит плавно
  const links = [...nav.children];
  if (links.length === sections.length && sections.every((s, i) => links[i].getAttribute('href') === `#${s.id}` && links[i].textContent === (s.label ?? s.title))) {
    links.forEach((link, i) => {
      if (sections[i].id === active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    return;
  }
  nav.replaceChildren(...sections.map((s) => {
    const link = el(doc, 'a', { href: `#${s.id}` }, icon(doc, s.icon), el(doc, 'span', {}, s.label ?? s.title));
    if (s.id === 'add') link.setAttribute('class', 'add');
    if (s.id === active) link.setAttribute('aria-current', 'page');
    return link;
  }));
}

// Кнопка формы — отдельная строка под прокруткой: всегда видна и поля не закрывает
export const PINNED = 'operation-form';
export function renderSaveBar(doc, box, shown) {
  box.replaceChildren(...(shown ? [el(doc, 'button', { class: 'button', type: 'submit', form: PINNED }, 'Сохранить')] : []));
  if (shown) box.removeAttribute('hidden'); else box.setAttribute('hidden', '');
}

// Сообщение — отдельная строка над панелью, содержимое не перекрывает
export function renderMessage(doc, box, message, onAction, onMore) {
  if (!message) {
    box.replaceChildren();
    box.setAttribute('hidden', '');
    return;
  }
  box.removeAttribute('hidden');
  box.replaceChildren(el(doc, 'span', {}, message.text),
    ...(message.action ? [el(doc, 'div', {}, el(doc, 'button', { type: 'button', click: onAction }, message.action),
      message.more ? el(doc, 'button', { type: 'button', click: onMore }, message.more) : null)] : []));
}
