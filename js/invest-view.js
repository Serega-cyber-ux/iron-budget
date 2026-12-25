// Карточка «Инвестиции» и страница, где прошлые траты становятся вложениями.
import { rateNote } from './rates.js';
import { el } from './shell.js';
import { link } from './sections.js';
import { button, card, fact, linkButton, text, tile } from './ui.js';
import { chips, field, form, select } from './forms.js';
import { CURRENCIES, formatMoney } from './money.js';
import { balance, rateOf } from './stats.js';
import { dayLabel } from './dates.js';
import { isOn } from './features.js';
import { investAccounts, investCategories, investPreview, investState } from './invest.js';

const money = { inputmode: 'decimal', placeholder: '0' };

function gainNote({ paid, gain, account }) {
  const spent = `вложено ${formatMoney(paid, account.currency)}`;
  if (!gain) return spent;
  const share = paid > 0 ? `, ${gain > 0 ? '+' : '−'}${Math.abs(Math.round((gain / paid) * 1000) / 10).toLocaleString('ru-RU')}%` : '';
  return `${spent} · ${formatMoney(gain, account.currency, { plus: true })}${share}`;
}

export function investCard(doc, { data }) {
  const { list, total, unknown } = investState(data);
  if (!list.length) {
    return card(doc, 'Инвестиции',
      text(doc, 'Купили валюту, акции или крипту? Эти деньги не потрачены, они просто лежат в другом месте.'),
      linkButton(doc, 'Учесть вложения', '#invest', 'plain'));
  }
  return el(doc, 'section', { class: 'card', id: 'invest-card' }, el(doc, 'h2', {}, 'Инвестиции'),
    el(doc, 'p', { class: 'sum', id: 'invest-total' }, formatMoney(total)),
    unknown ? text(doc, '⚠ Не для всех счетов задан курс, поэтому сумма неполная.') : null,
    el(doc, 'ul', { class: 'list' }, list.map((x) => el(doc, 'li', {}, el(doc, 'a', { class: 'op', href: '#invest' },
      tile(doc, x.account),
      el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, x.account.name), el(doc, 'small', {}, gainNote(x))),
      el(doc, 'div', { class: 'amount' }, el(doc, 'b', {}, formatMoney(x.worth, x.account.currency))))))),
    linkButton(doc, 'Обновить стоимость', '#invest', 'plain'));
}

// Под общим остатком: сколько вложено и сколько всего вместе
export function investLine(doc, data) {
  const { list, total } = investState(data);
  if (!list.length) return null;
  return el(doc, 'dl', { class: 'facts' }, fact(doc, 'Вложено', formatMoney(total), 'invested'), fact(doc, 'Всего с вложениями', formatMoney(balance(data) + total), 'wealth'));
}

export function investPage(doc, state, actions, page) {
  const { data, draft } = state;
  const { list } = investState(data);
  const categories = investCategories(data);
  const p = investPreview(data, draft);
  const box = (id, on, change) => {
    const input = el(doc, 'input', { type: 'checkbox', id, change });
    if (on) input.setAttribute('checked', '');
    return input;
  };
  const row = (o) => el(doc, 'li', {}, el(doc, 'label', { class: 'switch' },
    box(`take-${o.id}`, draft.take.includes(o.id), (e) => {
      draft.take = e.target.checked ? [...draft.take, o.id] : draft.take.filter((id) => id !== o.id);
      actions.onDraftChange(`take-${o.id}`);
    }),
    el(doc, 'span', {}, `${dayLabel(o.date)}: ${formatMoney(o.amount, o.currency)}`, o.note ? el(doc, 'small', {}, o.note) : null)));
  const rate = p.currency !== 'UAH' && !rateOf(data, p.currency);
  return [
    ...list.map((x) => card(doc, x.account.name,
      text(doc, gainNote(x)),
      field(doc, draft.worth, x.account.id, `Сколько это стоит сейчас, ${CURRENCIES[x.account.currency]}`, { ...money, id: `worth-${x.account.id}` }),
      draft.worthError?.id === x.account.id ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.worthError.text) : null,
      button(doc, 'Обновить стоимость', () => actions.onWorth(x.account)),
      linkButton(doc, 'Настроить счёт', link('account', x.account.id), 'plain'))),
    categories.length ? form(doc, Object.assign(draft, { submit: 'Перенести во вложения' }), actions.onSaveInvest, page.back,
      el(doc, 'h2', {}, 'Перенести прошлые траты'),
      text(doc, 'Операции останутся на своих датах, но станут переводом на счёт вложений и уйдут из расходов.'),
      select(doc, draft, 'categoryId', 'Где они записаны', [['', 'Выберите категорию'], ...categories.map((c) => [c.id, c.name])], () => actions.onInvestCategory('categoryId')),
      p.ops.length ? el(doc, 'ul', { class: 'list' }, p.ops.map(row)) : null,
      p.ops.length ? el(doc, 'p', { id: 'invest-chosen' }, `Отмечено: ${p.chosen.length}, на ${formatMoney(p.total)}`) : null,
      investAccounts(data).length ? select(doc, draft, 'to', 'На какой счёт', [...investAccounts(data).map((a) => [a.id, a.name]), ['', 'Новый счёт']], () => actions.onInvestCategory('to')) : null,
      draft.to ? null : field(doc, draft, 'name', 'Название счёта'),
      draft.to || !isOn(data, 'currency') ? null : chips(doc, draft, 'currency', 'В чём лежат деньги', Object.entries(CURRENCIES), actions.onDraftChange),
      rate ? field(doc, draft, 'rate', `Курс: сколько гривен стоит 1 ${CURRENCIES[p.currency]}`, money) : null,
      rate && state.live ? el(doc, 'p', { id: 'rate-note', role: 'status' }, rateNote(state.live)) : null,
      p.exchanged.length ? field(doc, draft, 'units', `Сколько всего купили, ${CURRENCIES[p.currency]}`, { ...money, placeholder: p.guess ? `По курсу ${formatMoney(p.guess, p.currency)}` : 'Посчитаем по курсу' }) : null,
      draft.categoryId ? el(doc, 'label', { class: 'switch' }, box('keep', draft.keep, (e) => { draft.keep = e.target.checked; }), el(doc, 'span', {}, 'И дальше считать эту категорию вложением')) : null) : null,
    card(doc, null, text(doc, 'Новое вложение можно записать и переводом: «Добавить» → «Перевод» на этот счёт.'), linkButton(doc, 'Добавить счёт для вложений', link('account', 'new-invest'), 'plain')),
  ];
}
