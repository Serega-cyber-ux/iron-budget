// «Под себя»: курсы, порядок блоков, разделов, счетов и категорий.
import { rateNote } from './rates.js';
import { el, icon } from './shell.js';
import { button, card, text } from './ui.js';
import { field, form } from './forms.js';
import { PLANS, SECTIONS } from './sections.js';
import { dayLabel } from './dates.js';
import { BLOCKS, setting } from './settings.js';
import { FEATURES, available } from './features.js';
import { templatesOf } from './templates.js';
import { asideChoice } from './saving-view.js';

export function ratesForm(doc, state, actions, page) {
  const { data, draft } = state;
  const { at } = setting(data, 'rates');
  const daily = el(doc, 'input', { type: 'checkbox', id: 'daily', change: (e) => { draft.daily = e.target.checked; } });
  if (draft.daily) daily.setAttribute('checked', '');
  const rate = (id, name) => field(doc, draft, id, name, { inputmode: 'decimal', placeholder: 'Не задан' });
  return [
    form(doc, draft, actions.onSaveRates, page.back,
      rate('USD', 'Сколько гривен стоит 1 $'),
      rate('EUR', 'Сколько гривен стоит 1 €'),
      state.live ? el(doc, 'p', { id: 'rate-note', role: 'status' }, rateNote(state.live)) : null,
      el(doc, 'label', { class: 'switch' }, daily, el(doc, 'span', {}, 'Обновлять каждый день', el(doc, 'small', {}, 'Вписанный вами курс завтра сменится на банковский')))),
    card(doc, null,
      at ? text(doc, `Сохранён курс на ${dayLabel(at)}.`) : null,
      text(doc, 'С курсом в операциях, платежах и долгах можно выбирать валюту. По нему пересчитываются остаток и новые записи. Старые операции остаются по своему курсу.')),
  ];
}

// Что переставляем и что из этого можно скрыть
export function arrangeItems(data, what) {
  if (what === 'overview') return BLOCKS;
  if (what === 'nav') return SECTIONS.map((s) => ({ ...s, title: s.label ?? s.title }));
  if (what === 'plans') return PLANS.map((id) => ({ id, title: id === 'goals' ? 'Накопления' : FEATURES.find((f) => f.id === id).title }));
  const list = what === 'templates' ? templatesOf(data) : what === 'accounts' ? data.accounts : data.categories.filter((c) => c.type === what);
  return list.map((x) => ({ id: x.id, title: x.name, fixed: true }));
}

const NOTES = {
  overview: 'Снимите отметку, чтобы убрать блок с главного экрана.',
  plans: 'Отметьте нужные карточки и расставьте их стрелками. Записи убранных карточек сохраняются.',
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
    const on = available(data, items.get(id));
    const box = el(doc, 'input', { type: 'checkbox', id: `show-${id}`, change: (e) => {
      draft.hidden = e.target.checked ? draft.hidden.filter((x) => x !== id) : [...draft.hidden, id];
    } });
    if (!draft.hidden.includes(id)) box.setAttribute('checked', '');
    return el(doc, 'label', { class: 'switch' }, box, el(doc, 'span', {}, title, on ? null : el(doc, 'small', {}, 'Функция выключена')));
  };
  return [
    page.arrange === 'overview' ? asideChoice(doc, data, actions) : null,
    form(doc, draft, actions.onSaveOrder, page.back,
      NOTES[page.arrange] ? text(doc, NOTES[page.arrange]) : null,
      el(doc, 'ul', { class: 'list' }, draft.order.map((id) => items.get(id)).map((x) => el(doc, 'li', { class: 'arrange' },
        name(x),
        step(x.id, -1, `Выше: ${x.title}`, 'M5 15l7-7 7 7'),
        step(x.id, 1, `Ниже: ${x.title}`, 'M5 9l7 7 7-7'))))),
    NOTES[page.arrange] ? card(doc, null, button(doc, 'Вернуть как было вначале', actions.onDefaultOrder, 'plain')) : null,
  ];
}
