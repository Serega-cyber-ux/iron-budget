// «Под себя»: курсы, оформление, порядок блоков, разделов, счетов и категорий.
import { el, icon } from './shell.js';
import { button, card, text } from './ui.js';
import { chips, field, form } from './forms.js';
import { SECTIONS } from './sections.js';
import { dayLabel } from './dates.js';
import { ACCENT, BLOCKS, CORNERS, SIZES, THEMES, setting } from './settings.js';

const ACCENTS = [[ACCENT, 'Красный'], ['#d9480f', 'Оранжевый'], ['#c99700', 'Золотой'], ['#2b8a3e', 'Зелёный'], ['#0c8599', 'Бирюзовый'],
  ['#1c6dd0', 'Синий'], ['#6741d9', 'Фиолетовый'], ['#c2255c', 'Розовый'], ['#868e96', 'Стальной']];

export function ratesForm(doc, { data, draft }, actions, page) {
  const { at } = setting(data, 'rates');
  const rate = (id, name) => field(doc, draft, id, name, { inputmode: 'decimal', placeholder: 'Не задан' });
  return [
    form(doc, draft, actions.onSaveRates, page.back,
      rate('USD', 'Сколько гривен стоит 1 $'),
      rate('EUR', 'Сколько гривен стоит 1 €')),
    card(doc, null,
      at ? text(doc, `Курс введён ${dayLabel(at)}.`) : null,
      text(doc, 'С курсом в операциях, платежах и долгах можно выбирать валюту. По нему пересчитываются остаток и новые записи. Старые операции остаются по своему курсу.')),
  ];
}

export function lookForm(doc, { draft }, actions, page) {
  const colors = chips(doc, draft, 'accent', 'Главный цвет', ACCENTS, actions.onDraftLook);
  colors.setAttribute('class', 'chips colors');
  // Цвет кнопки — через свойство: стили в разметке запрещены политикой страницы
  for (const label of colors.children[1].children) {
    const [input, swatch] = label.children;
    const [value, name] = ACCENTS.find(([id]) => input.getAttribute('value') === id);
    input.setAttribute('aria-label', name);
    swatch.style.setProperty('--swatch', value);
    swatch.replaceChildren();
  }
  return [
    form(doc, draft, actions.onSaveLook, page.back,
      chips(doc, draft, 'theme', 'Тема', THEMES, actions.onDraftLook),
      draft.theme === 'own' ? field(doc, draft, 'background', 'Цвет фона', { type: 'color' }, actions.onPreview) : null,
      colors,
      field(doc, draft, 'accent', 'Свой главный цвет', { type: 'color', id: 'accent-own' }, actions.onPreview),
      chips(doc, draft, 'size', 'Размер текста', SIZES, actions.onDraftLook),
      chips(doc, draft, 'corners', 'Углы', CORNERS, actions.onDraftLook)),
    card(doc, null,
      text(doc, 'Изменения видны сразу, но останутся только после «Сохранить».'),
      button(doc, 'Вернуть обычное оформление', actions.onDefaultLook, 'plain')),
  ];
}

// Что переставляем и что из этого можно скрыть
export function arrangeItems(data, what) {
  if (what === 'overview') return BLOCKS;
  if (what === 'nav') return SECTIONS.map((s) => ({ ...s, title: s.label ?? s.title }));
  const list = what === 'accounts' ? data.accounts : data.categories.filter((c) => c.type === what);
  return list.map((x) => ({ id: x.id, title: x.name, fixed: true }));
}

const NOTES = {
  overview: 'Снимите отметку, чтобы убрать блок с главного экрана.',
  nav: 'Убранный раздел останется в «Ещё».',
};

export function arrangeForm(doc, { data, draft }, actions, page) {
  const items = new Map(arrangeItems(data, page.arrange).map((x) => [x.id, x]));
  const step = (id, by, name, d) => {
    const b = el(doc, 'button', { class: 'step', type: 'button', id: `${by < 0 ? 'up' : 'down'}-${id}`, 'aria-label': name, click: () => actions.onMove(id, by) }, icon(doc, d));
    if (!draft.order[draft.order.indexOf(id) + by]) b.setAttribute('disabled', '');
    return b;
  };
  const name = ({ id, title, fixed }) => {
    if (fixed) return el(doc, 'span', {}, title);
    const box = el(doc, 'input', { type: 'checkbox', id: `show-${id}`, change: (e) => {
      draft.hidden = e.target.checked ? draft.hidden.filter((x) => x !== id) : [...draft.hidden, id];
    } });
    if (!draft.hidden.includes(id)) box.setAttribute('checked', '');
    return el(doc, 'label', {}, box, el(doc, 'span', {}, title));
  };
  return [
    form(doc, draft, actions.onSaveOrder, page.back,
      NOTES[page.arrange] ? text(doc, NOTES[page.arrange]) : null,
      el(doc, 'ul', { class: 'list' }, draft.order.map((id) => items.get(id)).map((x) => el(doc, 'li', { class: 'arrange' },
        name(x),
        step(x.id, -1, `Выше: ${x.title}`, 'M5 15l7-7 7 7'),
        step(x.id, 1, `Ниже: ${x.title}`, 'M5 9l7 7 7-7'))))),
    NOTES[page.arrange] ? card(doc, null, button(doc, 'Вернуть как было вначале', actions.onDefaultOrder, 'plain')) : null,
  ];
}
