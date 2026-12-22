// Кнопки шаблонов и страница, где их настраивают.
import { el } from './shell.js';
import { link } from './sections.js';
import { button, card, linkButton, text, tile, uiTile } from './ui.js';
import { chips, currencyChips, field, form, missing, pairs, select, TYPES, withTiles } from './forms.js';
import { accountChoices, accountOf, categoryChoices } from './edit.js';
import { CURRENCIES, formatMoney } from './money.js';
import { knownName } from './icons.js';
import { isOn } from './features.js';
import { EXAMPLES, templatesOf } from './templates.js';

const picture = (doc, data, t) => {
  if (t.type === 'transfer') return uiTile(doc, 'transfer');
  const category = data.categories.find((c) => c.id === t.categoryId);
  return tile(doc, category && !knownName(t.name) ? category : { name: t.name });
};
const sum = (t) => (t.amount ? formatMoney(t.amount, t.currency, { plus: t.type === 'income' }) : 'спросит сумму');

// Одно нажатие — одна запись за сегодня
export function templatesCard(doc, { data }, actions) {
  const list = isOn(data, 'templates') ? templatesOf(data) : [];
  return list.length ? el(doc, 'section', { class: 'card', id: 'templates' },
    el(doc, 'div', { class: 'head' }, el(doc, 'h2', {}, 'Шаблоны'), el(doc, 'a', { class: 'tune', href: '#templates' }, 'Настроить')),
    el(doc, 'div', { class: 'templates' }, list.map((t) => el(doc, 'button', { type: 'button', 'data-template': t.id, click: () => actions.onTemplate(t) },
      picture(doc, data, t), el(doc, 'span', {}, t.name, el(doc, 'small', {}, sum(t))))))) : null;
}

export function templateList(doc, { data }) {
  const list = templatesOf(data);
  const taken = new Set(list.map((t) => t.name.toLowerCase()));
  const ideas = EXAMPLES.filter((x) => !taken.has(x.toLowerCase()));
  return [
    card(doc, null,
      text(doc, 'Нажатие на шаблон сразу записывает операцию за сегодня, её можно отменить. Кнопки шаблонов — на главном экране и в «Добавить».'),
      list.length ? el(doc, 'ul', { class: 'list' }, list.map((t) => el(doc, 'li', {}, el(doc, 'a', { class: 'op', href: link('template', t.id) },
        picture(doc, data, t), el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, t.name)), el(doc, 'div', { class: 'amount' }, sum(t)))))) : null,
      linkButton(doc, 'Добавить шаблон', link('template', 'new')),
      list.length > 1 ? linkButton(doc, 'Изменить порядок', '#order-templates', 'plain') : null),
    ideas.length ? card(doc, 'Частые', el(doc, 'ul', { class: 'list menu' }, ideas.map((name) => el(doc, 'li', {},
      el(doc, 'a', { class: 'op', href: link('template', `like-${name}`) }, tile(doc, { name }), el(doc, 'span', { class: 'body' }, name)))))) : null,
    card(doc, null, text(doc, 'Шаблон можно сделать и из записи: откройте её и нажмите «Сделать шаблоном».')),
  ];
}

export function templateForm(doc, state, actions, page) {
  const { data, draft } = state;
  if (!draft) return missing(doc);
  const original = templatesOf(data).find((t) => t.id === state.item);
  const transfer = draft.type === 'transfer';
  return [
    form(doc, draft, actions.onSaveTemplate, page.back,
      field(doc, draft, 'name', 'Название', { maxlength: '40' }),
      chips(doc, draft, 'type', 'Вид', TYPES, actions.onDraftType, 'segments'),
      field(doc, draft, 'amount', `Сумма, ${CURRENCIES[draft.currency]}. Пусто — спросит при записи`, { inputmode: 'decimal', placeholder: 'Спросить' }),
      transfer ? null : currencyChips(doc, data, draft, actions, accountOf(data, draft.accountId)),
      transfer ? null : chips(doc, draft, 'categoryId', 'Категория', withTiles(doc, categoryChoices(data, draft.type, original?.categoryId))),
      select(doc, draft, 'accountId', transfer ? 'Со счёта' : 'Счёт', pairs(accountChoices(data, original?.accountId)), () => actions.onDraftAccount()),
      transfer ? select(doc, draft, 'toAccountId', 'На счёт', [['', 'Выберите'], ...pairs(accountChoices(data, original?.toAccountId))]) : null,
      field(doc, draft, 'note', 'Комментарий', { enterkeyhint: 'done' })),
    original ? card(doc, null, button(doc, 'Удалить шаблон', () => actions.onRemoveTemplate(original), 'plain')) : null,
  ];
}
