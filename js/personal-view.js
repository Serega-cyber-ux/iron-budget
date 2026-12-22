// «Под себя»: курсы, оформление, порядок блоков, разделов, счетов и категорий.
import { el, icon } from './shell.js';
import { button, card, linkButton, ring, scale, text } from './ui.js';
import { chips, field, form } from './forms.js';
import { SECTIONS } from './sections.js';
import { dayLabel } from './dates.js';
import { formatMoney } from './money.js';
import { palette } from './look.js';
import { TEMPLATES, isTemplate } from './themes.js';
import {
  ACCENT, BLOCKS, CARDS, CORNERS, DEFAULTS, DENSITIES, FONTS, FX, MOTIONS, SHADOWS, SIZES, THEMES, ownThemes, setting, withoutName,
} from './settings.js';

const ACCENTS = [[ACCENT, 'Красный'], ['#b51f2b', 'Тёмно-красный'], ['#d9480f', 'Оранжевый'], ['#c99700', 'Золотой'], ['#2b8a3e', 'Зелёный'], ['#0c8599', 'Бирюзовый'],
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

const TABS = [['templates', 'Шаблоны'], ['colors', 'Цвета'], ['back', 'Фон'], ['type', 'Текст'], ['shape', 'Форма'], ['own', 'Мои темы']];

// Маленький экран в цветах темы
function themeCard(doc, title, look, on, pick) {
  const { vars } = palette({ ...DEFAULTS.look, ...look });
  const card = el(doc, 'button', { class: 'theme', type: 'button', 'aria-pressed': String(on), click: pick },
    el(doc, 'span', { class: 'dots', 'aria-hidden': 'true' }, el(doc, 'i'), el(doc, 'i'), el(doc, 'i')),
    el(doc, 'b', {}, title));
  for (const [name, value] of Object.entries(vars)) if (name !== '--size' && name !== '--dur') card.style.setProperty(name, value);
  return card;
}

const TAB = {
  templates: (doc, { draft }, actions) => ['Тёмные', 'Светлые'].map((title, i) => card(doc, title, el(doc, 'div', { class: 'themes' },
    TEMPLATES.filter(([, , dark]) => dark === !i).map(([, name, , look]) => themeCard(doc, name, look, isTemplate(draft, look), () => actions.onTemplate(look)))))),

  colors(doc, { draft }, actions) {
    const colors = chips(doc, draft, 'accent', 'Главный цвет', ACCENTS, actions.onDraftLook, 'colors');
    // Цвет кнопки — через свойство: стили в разметке запрещены политикой страницы
    for (const label of colors.children[1].children) {
      const [input, swatch] = label.children;
      const [value, name] = ACCENTS.find(([id]) => input.getAttribute('value') === id);
      input.setAttribute('aria-label', name);
      swatch.style.setProperty('--swatch', value);
      swatch.replaceChildren();
    }
    const second = { kind: draft.accent2 ? 'own' : 'auto' };
    return card(doc, null,
      colors,
      field(doc, draft, 'accent', 'Свой главный цвет', { type: 'color', id: 'accent-own' }, actions.onPreview),
      chips(doc, second, 'kind', 'Второй цвет', [['auto', 'Подобрать к главному'], ['own', 'Свой']], (id) => actions.onSecondColor(second.kind === 'own', id)),
      draft.accent2 ? field(doc, draft, 'accent2', 'Свой второй цвет', { type: 'color' }, actions.onPreview) : null);
  },

  back: (doc, { draft }, actions) => card(doc, null,
    chips(doc, draft, 'theme', 'Тема', THEMES, actions.onDraftLook),
    draft.theme === 'own' ? field(doc, draft, 'background', 'Цвет фона', { type: 'color' }, actions.onPreview) : null,
    chips(doc, draft, 'fx', 'Рисунок', FX, actions.onDraftLook)),

  type: (doc, { draft }, actions) => card(doc, null,
    field(doc, draft, 'name', 'Как к вам обращаться', { maxlength: '30', placeholder: 'Имя для главного экрана' }),
    chips(doc, draft, 'size', 'Размер текста', SIZES, actions.onDraftLook),
    chips(doc, draft, 'head', 'Шрифт заголовков и сумм', FONTS, actions.onDraftLook),
    chips(doc, draft, 'font', 'Шрифт текста', FONTS, actions.onDraftLook)),

  shape: (doc, { draft }, actions) => card(doc, null,
    chips(doc, draft, 'corners', 'Углы', CORNERS, actions.onDraftLook),
    chips(doc, draft, 'cards', 'Карточки', CARDS, actions.onDraftLook),
    chips(doc, draft, 'shadow', 'Тень', SHADOWS, actions.onDraftLook),
    chips(doc, draft, 'density', 'Отступы', DENSITIES, actions.onDraftLook),
    chips(doc, draft, 'motion', 'Анимации', MOTIONS, actions.onDraftLook)),

  own(doc, { data, draft }, actions) {
    const list = ownThemes(data);
    return [
      list.length ? card(doc, null, el(doc, 'div', { class: 'themes' }, list.map((t) => el(doc, 'div', {},
        themeCard(doc, t.name, t.look, isTemplate(draft, withoutName(t.look)), () => actions.onTemplate(withoutName(t.look))),
        button(doc, 'Удалить', () => actions.onRemoveTheme(t), 'plain'))))) : null,
      card(doc, 'Сохранить то, что сейчас',
        field(doc, draft, 'themeName', 'Название темы', { maxlength: '30' }),
        draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null,
        button(doc, 'Сохранить как свою тему', actions.onSaveTheme, 'plain')),
    ];
  },
};

export function lookForm(doc, state, actions, page) {
  const { draft, lookTab } = state;
  return el(doc, 'form', { novalidate: '', submit: (e) => { e.preventDefault(); actions.onSaveLook(); } },
    el(doc, 'div', { class: 'tabs', id: 'tabs' }, TABS.map(([id, title]) => el(doc, 'button', {
      type: 'button', id: `tab-${id}`, 'aria-pressed': String(id === lookTab), click: () => actions.onLookTab(id),
    }, title))),
    card(doc, null, el(doc, 'div', { class: 'gauge' },
      el(doc, 'div', {}, el(doc, 'h2', {}, 'Так это выглядит'), el(doc, 'p', { class: 'big' }, formatMoney(1250000)),
        scale(doc, 'Продукты', formatMoney(320000), 0.64, 'Осталось 1 800 ₴')),
      ring(doc, 0.64, 'accounts'))),
    TAB[lookTab](doc, state, actions),
    card(doc, null, text(doc, 'Изменения видны сразу, но останутся только после «Сохранить».'),
      button(doc, 'Вернуть обычное оформление', actions.onDefaultLook, 'plain')),
    el(doc, 'div', { class: 'acts' },
      linkButton(doc, 'Отмена', `#${page.back}`, 'plain'),
      el(doc, 'button', { class: 'button', type: 'submit' }, 'Сохранить')));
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
    return el(doc, 'label', { class: 'switch' }, box, el(doc, 'span', {}, title));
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
