// Страница «Функции приложения».
import { el } from './shell.js';
import { card, linkButton, text, uiTile } from './ui.js';
import { FEATURES, GROUPS, isOn } from './features.js';

export function featuresPage(doc, { data, lock, opened = new Set() }, actions) {
  const row = (f) => {
    const on = isOn(data, f.id);
    // Иначе код можно было бы обойти, выключив функцию
    const locked = f.id === 'lock' && lock.on;
    const box = el(doc, 'input', { type: 'checkbox', id: `feature-${f.id}`, 'aria-label': f.title, 'aria-describedby': `about-${f.id}`, change: (e) => actions.onFeature(f, e.target.checked) });
    if (on || locked) box.setAttribute('checked', '');
    if (locked) box.setAttribute('disabled', '');
    const kept = !on && f.kept?.(data);
    return el(doc, 'li', {}, el(doc, 'label', { class: 'switch feature' },
      uiTile(doc, f.sign),
      el(doc, 'span', { class: 'body' }, f.title, el(doc, 'small', { id: `about-${f.id}` }, locked ? 'Сначала снимите код: для этого его нужно ввести.' : f.about, kept ? ` ${kept}.` : '')),
      box),
    locked ? linkButton(doc, 'Открыть «Код на экран»', '#lock', 'plain') : null);
  };
  const group = ({ id, title, ids }) => {
    const key = `features-${id}`;
    const on = ids.filter((x) => isOn(data, x) || (x === 'lock' && lock.on)).length;
    return el(doc, 'details', { class: 'card filters', id: `group-${id}`, ...(opened.has(key) ? { open: '' } : {}), toggle: (e) => opened[e.target.open ? 'add' : 'delete'](key) },
      el(doc, 'summary', {}, el(doc, 'span', { class: 'body' }, el(doc, 'h2', {}, title), el(doc, 'small', {}, `включено ${on} из ${ids.length}`))),
      el(doc, 'ul', { class: 'list features' }, ids.map((x) => row(FEATURES.find((f) => f.id === x)))));
  };
  return [
    card(doc, null, text(doc, 'Выключите то, чем не пользуетесь. Данные не удаляются: включите обратно, и всё будет на месте.')),
    ...GROUPS.map(group),
    card(doc, null, text(doc, 'Блоки главного экрана можно скрыть по отдельности.'), linkButton(doc, 'Настроить главный экран', '#order-overview', 'plain')),
  ];
}
