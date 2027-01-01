import { rateNote } from './rates.js';
import { PINNED, el, icon } from './shell.js';
import { link } from './sections.js';
import { checkCategories, leftNow } from './check.js';
import { button, card, fact, linkButton, text, tile } from './ui.js';
import { COLORS, ICONS, UI_ICONS } from './icons.js';
import {
  noRate,
  accountChoices, accountOf, arrivesIn, autofill, categoryChoices, currencyFixed, frequentFirst, limitCategories, plansWith, usedBy, usesCurrency,
} from './edit.js';
import { addDays, dateWords } from './dates.js';
import { CURRENCIES, calc, formatMoney, isSumText, moneyInput } from './money.js';
import { canSplit, splitRest } from './split.js';
import { mainAccount, setting } from './settings.js';
import { accountBalances, isInvest, rateOf } from './stats.js';
import { averages } from './budget.js';
import { isOn } from './features.js';
import { joinTargets } from './join.js';
import { quickHint } from './quick.js';

// Само поле пишет дату на языке телефона (12/21/2026), поэтому поверх него — слова.
// Касание проходит сквозь них, и открывается обычный выбор даты.
export function dateField(doc, draft, name, label, today, attrs = {}) {
  const words = el(doc, 'span', { class: 'when', 'aria-hidden': 'true' }, dateWords(draft[name], today));
  const box = field(doc, draft, name, label, { ...attrs, type: 'date' }, () => words.replaceChildren(dateWords(draft[name], today)));
  const [title, input] = box.children;
  box.replaceChildren(title, el(doc, 'div', { class: 'date' }, input, words));
  return box;
}

export const TYPES = [['expense', 'Расход'], ['income', 'Доход'], ['transfer', 'Перевод']];
// «Возврат» нужен редко, поэтому виден рядом с доходом: деньги за покупку ищут именно там
const typesFor = (draft) => (['income', 'refund'].includes(draft.type) ? [...TYPES, ['refund', 'Возврат']] : TYPES);

export function field(doc, draft, name, label, attrs = {}, onInput) {
  const input = el(doc, 'input', {
    id: name, name, type: 'text', autocomplete: 'off', ...attrs,
    input: (e) => { draft[name] = e.target.value; onInput?.(); },
  });
  input.value = draft[name];
  return el(doc, 'label', { class: 'field' }, el(doc, 'span', {}, label), input);
}

// options: [значение, подпись] или [[…], подпись группы]
export function select(doc, draft, name, label, options, onChange) {
  const make = ([value, title]) => {
    if (Array.isArray(value)) return value.length ? el(doc, 'optgroup', { label: title }, value.map(make)) : null;
    const option = el(doc, 'option', { value }, title);
    if (value === draft[name]) option.setAttribute('selected', '');
    return option;
  };
  const box = el(doc, 'select', { id: name, name, change: (e) => { draft[name] = e.target.value; onChange?.(); } }, options.map(make));
  return el(doc, 'label', { class: 'field' }, el(doc, 'span', {}, label), box);
}

// Выбор одним касанием
// options: [значение, подпись, плитка]
export function chips(doc, draft, name, label, options, onChange, kind = '') {
  return el(doc, 'fieldset', { class: `chips ${kind}`.trim() }, el(doc, 'legend', {}, label), el(doc, 'div', {}, options.map(([value, title, picture]) => {
    const input = el(doc, 'input', { type: 'radio', name, value, id: `${name}-${value}`, change: () => { draft[name] = value; onChange?.(`${name}-${value}`); } });
    if (value === draft[name]) input.setAttribute('checked', '');
    // Подпись только для чтения вслух, если плитка говорит сама за себя
    if (picture && kind === 'signs') input.setAttribute('aria-label', title);
    return el(doc, 'label', {}, input, el(doc, 'span', {}, picture ?? null, kind === 'signs' ? null : title));
  })));
}

// Значок и цвет счёта или категории; пока не выбраны — как подобралось по названию
function signs(doc, draft, actions) {
  return el(doc, 'details', { class: 'filters', ...(draft.signs ? { open: '' } : {}), toggle: (e) => { draft.signs = e.target.open; } },
    el(doc, 'summary', {}, 'Значок и цвет'),
    chips(doc, draft, 'icon', 'Значок', [['', 'Подобрать по названию', tile(doc, { name: draft.name, color: draft.color })],
      ...[...ICONS].map(([id, x]) => [id, x.name, tile(doc, { icon: id, color: draft.color })])], actions.onDraftChange, 'signs'),
    chips(doc, draft, 'color', 'Цвет', [['', 'Обычный', tile(doc, { name: draft.name, icon: draft.icon })],
      ...COLORS.map(([color, title]) => [color, title, tile(doc, { name: draft.name, icon: draft.icon, color })])], actions.onDraftChange, 'signs'));
}

const CURRENCY = Object.entries(CURRENCIES);

// Выбор валюты; со счёта в валюте можно платить только в ней
export function currencyChips(doc, data, draft, actions, account) {
  if (!usesCurrency(data, draft) || (account && account.currency !== 'UAH' && account.currency === draft.currency)) return null;
  return chips(doc, draft, 'currency', 'Валюта', CURRENCY, actions.onDraftCurrency);
}

export function form(doc, draft, onSave, back, ...children) {
  return el(doc, 'form', { class: 'card', novalidate: '', submit: (e) => { e.preventDefault(); onSave(); } },
    ...children,
    draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null,
    el(doc, 'button', { class: 'button', type: 'submit' }, draft.submit ?? 'Сохранить'),
    linkButton(doc, 'Отмена', `#${back}`, 'plain'));
}

export const missing = (doc) => [card(doc, 'Запись не найдена', text(doc, 'Возможно, она удалена.'))];
export const withTiles = (doc, list) => list.map((x) => [x.id, x.name, tile(doc, x)]);
export const pairs = (list) => list.map((x) => [x.id, x.name]);

// Строка быстрого ввода: заполняет форму, сама ничего не записывает
// Форма, у которой «Сохранить» закреплена под прокруткой (см. renderSaveBar)
const pinnedForm = (doc, draft, onSave, back, ...children) => el(doc, 'form', { class: 'card', id: PINNED, novalidate: '', submit: (e) => { e.preventDefault(); onSave(); } },
  ...children,
  draft.error && !draft.errorAt ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null,
  linkButton(doc, 'Отмена', `#${back}`, 'plain'));

// Ответ на вопрос или несколько записей сразу: видно, что будет записано, решает человек
function offerBox(doc, data, x, actions) {
  const all = x.type === 'income' ? 'income' : 'expense';
  const accounts = accountChoices(data).filter((a) => a.kind !== 'invest' && a.id !== x.not && (!x.currency || a.currency === x.currency));
  const answer = x.kind === 'answer';
  return el(doc, 'div', { id: 'offer', role: 'group', 'aria-label': x.title },
    el(doc, 'p', { role: 'status' }, el(doc, 'b', {}, x.title)),
    answer ? el(doc, 'dl', { class: 'facts' }, x.facts.map(([label, value]) => fact(doc, label, value)))
      : x.lines.map((line) => el(doc, 'p', { class: 'hint' }, line)),
    answer && x.note ? el(doc, 'p', { class: 'hint' }, x.note) : null,
    x.help ? linkButton(doc, 'Что умеет строка', '#phrases', 'plain') : null,
    x.needName ? field(doc, x, 'offerName', 'Кто вернёт деньги', { enterkeyhint: 'done' }) : null,
    x.needGoal ? select(doc, x, 'offerGoal', 'На какую цель', [['', 'Выберите'], ...pairs(data.goals)], () => {}) : null,
    x.needCategory ? select(doc, x, 'offerCategory', 'Категория', [['', 'Выберите'], ...pairs(categoryChoices(data, all))], () => {}) : null,
    x.needTimes ? field(doc, x, 'offerTimes', 'На сколько платежей', { inputmode: 'numeric', enterkeyhint: 'done' }) : null,
    x.offerFirst !== undefined ? select(doc, x, 'offerFirst', 'Первый платёж', x.firsts, () => {}) : null,
    x.offerAccount !== undefined && accounts.length > 1 ? select(doc, x, 'offerAccount', x.accountLabel ?? (all === 'income' ? 'На счёт' : 'Со счёта'), pairs(accounts), () => {}) : null,
    x.error ? el(doc, 'p', { class: 'error', role: 'alert' }, x.error) : null,
    el(doc, 'div', { class: 'pair' },
      answer ? x.filter ? button(doc, 'Записи', actions.onOfferShow) : null : button(doc, x.submit, actions.onOffer),
      button(doc, answer ? 'Закрыть' : 'Отмена', actions.onOfferClose, 'plain')),
    x.form ? button(doc, 'Одной записью', actions.onOfferForm, 'plain') : null);
}

export function quickBar(doc, { data, quick = { text: '', error: '' } }, actions) {
  if (!isOn(data, 'quick')) return null;
  const line = field(doc, quick, 'text', 'Быстрый ввод', { id: 'quick', enterkeyhint: 'go', maxlength: '200', placeholder: 'Например, такси 240 вчера' });
  return el(doc, 'form', { class: 'card quick', novalidate: '', submit: (e) => { e.preventDefault(); actions.onQuick(); } },
    el(doc, 'div', {}, line, el(doc, 'a', { class: 'quick-help', id: 'quick-help', href: '#phrases' }, 'Что умеет?'), el(doc, 'button', { class: 'button', type: 'submit', 'aria-label': 'Разобрать строку' }, icon(doc, 'M9 6l6 6-6 6'))),
    quick.error ? el(doc, 'p', { class: 'error', role: 'alert' }, quick.error) : null,
    quick.offer ? offerBox(doc, data, quick.offer, actions) : null,
    quick.ask ? el(doc, 'div', { id: 'pay-with', role: 'group', 'aria-label': 'Чем платите чаще?' },
      el(doc, 'p', { class: 'hint', role: 'status' }, 'Чем платите чаще? Запомню и дальше буду записывать сразу.'),
      el(doc, 'div', { class: 'examples' }, quick.ask.map((a) => button(doc, a.name, () => actions.onPayWith(a.id), 'plain'))),
      el(doc, 'div', { class: 'small-links' }, button(doc, 'Открыть форму', () => actions.onPayWith(null), 'quiet'))) : null,
    quick.voice ? el(doc, 'p', { class: 'hint', id: 'voice-hint', role: 'status' }, 'Нажмите микрофон на клавиатуре и скажите, например: «такси двести сорок вчера». Потом — стрелку.') : null);
}

// Другие способы: каждый — отдельная функция, выключенные не видны
export function quickTools(doc, { data }, actions) {
  const make = (tag, id, sign, title, attrs) => el(doc, tag, { class: 'tool', id, ...attrs }, icon(doc, UI_ICONS[sign]), el(doc, 'span', {}, title));
  const list = [
    isOn(data, 'voice') && make('button', 'tool-voice', 'voice', 'Голосом', { type: 'button', click: actions.onVoice }),
    isOn(data, 'receipt') && receiptButton(doc, actions, (input) => el(doc, 'label', { class: 'tool', id: 'tool-receipt' }, icon(doc, UI_ICONS.receipt), el(doc, 'span', {}, 'По чеку'), input)),
    isOn(data, 'buy') && make('a', 'tool-buy', 'ask', 'Могу купить?', { href: '#buy' }),
  ].filter(Boolean);
  return list.length ? el(doc, 'div', { class: 'tools' }, list) : null;
}
const receiptButton = (doc, actions, wrap) => wrap(el(doc, 'input', { type: 'file', id: 'receipt', accept: 'image/*', 'aria-label': 'Фото QR-кода с чека', change: (e) => actions.onReceipt(e.target.files[0]) }));

// На «Добавить» главное — форма, строка свёрнута. Кто убрал её с «Обзора», видит её здесь открытой
function quickFold(doc, state, actions) {
  const bar = quickBar(doc, state, actions);
  if (!bar) return null;
  const { data, draft, quick = {} } = state;
  const open = draft.quickOpen ?? Boolean(quick.error || (quick.text && !draft.from) || setting(data, 'overview').hidden.includes('quick'));
  return el(doc, 'details', { class: 'filters quick-fold', ...(open ? { open: '' } : {}), toggle: (e) => { draft.quickOpen = e.target.open; } },
    el(doc, 'summary', {}, ['Записать одной строкой', isOn(data, 'voice') && 'голосом', isOn(data, 'receipt') && 'по чеку'].filter(Boolean).join(', ')), bar, quickTools(doc, state, actions));
}

// Посчитать прямо в поле: на цифровой клавиатуре iPhone знаков нет
const KEYS = [['+', 'Плюс'], ['−', 'Минус'], ['×', 'Умножить'], ['÷', 'Разделить'], ['=', 'Посчитать']];
function calcKeys(doc, draft, recount) {
  const result = el(doc, 'p', { class: 'hint at', id: 'sum-result', role: 'status' });
  const show = () => {
    const sum = isSumText(draft.amount) ? calc(draft.amount) : null;
    result.replaceChildren(sum > 0 ? `= ${formatMoney(sum, draft.currency)}` : '');
    if (sum > 0) result.removeAttribute('hidden');
    else result.setAttribute('hidden', '');
  };
  const press = (key) => {
    const input = doc.getElementById('amount');
    if (key === '=') {
      const sum = calc(draft.amount);
      if (!(sum > 0)) return;
      draft.amount = moneyInput(sum);
    } else if (/\d\s*$/.test(draft.amount)) draft.amount += key;
    else draft.amount = draft.amount.replace(/[+−×÷]\s*$/, key); // передумал: последний знак меняется
    input.value = draft.amount;
    input.focus({ preventScroll: true });
    recount();
    show();
  };
  show();
  // Клавиатура не должна прятаться от нажатия на знак
  const hold = (e) => e.preventDefault();
  return { show, nodes: [el(doc, 'div', { class: 'keys', role: 'group', 'aria-label': 'Калькулятор' }, KEYS.map(([key, name]) => el(doc, 'button', { type: 'button', 'aria-label': name, mousedown: hold, click: () => press(key) }, key))), result] };
}

function splitFields(doc, data, draft, actions, choices) {
  if (!canSplit(draft)) return null;
  const parts = draft.parts ?? [];
  if (!parts.length) return button(doc, 'Разделить чек по категориям', actions.onSplitAdd, 'plain small');
  const rest = el(doc, 'p', { class: 'hint', id: 'split-rest', role: 'status' });
  const show = () => {
    const left = splitRest(draft);
    const name = choices.find((c) => c.id === draft.categoryId)?.name ?? 'первую категорию';
    rest.replaceChildren(left === null ? 'Укажите всю сумму чека и сумму каждой части.' : left > 0 ? `Остаётся на «${name}»: ${formatMoney(left)}.` : `⚠ Части больше чека на ${formatMoney(-left)}.`);
  };
  show();
  draft.showRest = show;
  return el(doc, 'div', { class: 'warn', id: 'split' }, el(doc, 'h3', {}, 'Из них на другое'),
    parts.map((p, i) => el(doc, 'div', { class: 'split' },
      field(doc, p, 'amount', 'Сумма, ₴', { id: `part-${i}`, inputmode: 'decimal', placeholder: '0' }, show),
      select(doc, p, 'categoryId', 'Категория', [['', 'Выберите'], ...pairs(choices)], () => actions.onDraftChange(`part-category-${i}`)),
      button(doc, 'Убрать', () => actions.onSplitRemove(i), 'quiet'))).map((row, i) => { row.children[1].children[1].setAttribute('id', `part-category-${i}`); return row; }),
    rest, button(doc, 'Ещё часть', actions.onSplitAdd, 'plain small'));
}

// Частые дни — одним касанием, остальные — в календаре
function dayChips(doc, draft, today) {
  const days = [[today, 'Сегодня'], [addDays(today, -1), 'Вчера'], [addDays(today, -2), 'Позавчера']];
  const box = dateField(doc, draft, 'date', 'Дата', today);
  const row = el(doc, 'div', { class: 'day-chips', role: 'group', 'aria-label': 'Когда' }, days.map(([date, name]) => el(doc, 'button', { type: 'button', 'data-day': date, click: () => {
    const input = doc.getElementById('date');
    input.value = date;
    draft.date = date;
    doc.querySelector('.date .when').replaceChildren(dateWords(date, today));
    mark();
  } }, name)));
  const mark = () => { for (const b of row.children) b.setAttribute('aria-pressed', String(b.getAttribute('data-day') === draft.date)); };
  mark();
  box.addEventListener('input', () => mark());
  return [box, row];
}

export function operationForm(doc, state, actions, page) {
  const { data, draft } = state;
  const original = page.id === 'edit' ? data.operations.find((o) => o.id === state.item) : null;
  if (page.id === 'edit' && !original) return missing(doc);
  const accounts = pairs(accountChoices(data, original?.accountId));
  const targets = pairs(accountChoices(data, original?.toAccountId));
  const transfer = draft.type === 'transfer';
  const debt = Boolean(original?.debt);
  const back = draft.type === 'refund';
  const kind = back ? 'expense' : draft.type;
  const invested = draft.type === 'expense' ? data.categories.filter((c) => c.intoId && !c.archived && accountOf(data, c.intoId)) : [];
  const foreign = draft.currency !== 'UAH';
  const account = accountOf(data, draft.accountId);
  const arrives = arrivesIn(data, draft);
  const toForeign = foreign && transfer && accountOf(data, draft.toAccountId)?.currency !== 'UAH';
  // Пересчитанные суммы сразу видны в своих полях
  let keys = null;
  const recount = () => {
    keys?.show();
    draft.showRest?.();
    autofill(data, draft, original);
    for (const name of ['base', 'toAmount']) {
      const input = doc.getElementById(name);
      if (input && input.value !== draft[name]) input.value = draft[name];
    }
  };
  const byHand = (name, flag) => () => { draft[flag] = !draft[name].trim(); recount(); };
  const money = { inputmode: 'decimal', placeholder: '0', class: 'money' };
  delete draft.showRest;
  keys = calcKeys(doc, draft, recount);
  const choices = frequentFirst(data, categoryChoices(data, kind, original?.refund ?? original?.categoryId).filter((c) => !back || !c.intoId), kind, state.today);
  // Ошибка — сразу под своим полем
  const at = (name, box) => (box && draft.error && draft.errorAt === name ? [box, el(doc, 'p', { class: 'error at', id: `${name}-error`, role: 'alert' }, draft.error)] : box || null);
  const rateless = foreign && !draft.base && !rateOf(data, draft.currency) && draft.errorAt !== 'base';
  return [
    original ? null : quickFold(doc, state, actions),
    pinnedForm(doc, draft, actions.onSaveOperation, page.back ?? 'operations',
      draft.hint || draft.from ? el(doc, 'p', { class: 'hint', id: 'quick-hint', role: 'status' }, draft.hint ?? quickHint(draft)) : null,
      draft.resumed ? el(doc, 'div', { class: 'warn', id: 'resumed' },
        el(doc, 'p', { role: 'status' }, 'Вы начали эту запись раньше и не сохранили.'),
        button(doc, 'Начать заново', actions.onFreshStart, 'plain')) : null,
      debt ? el(doc, 'p', { class: 'hint' }, 'Это деньги по долгу: остаток меняется, а расходом или доходом запись не считается. Сам долг — в «Планах».')
        : chips(doc, draft, 'type', 'Вид', typesFor(draft), actions.onDraftType, 'segments'),
      back ? el(doc, 'p', { class: 'hint', id: 'refund-note' }, 'Деньги за покупку вернулись: расход в этой категории станет меньше, а доход не изменится.') : null,
      at('amount', field(doc, draft, 'amount', `Сумма, ${CURRENCIES[draft.currency]}`, money, recount)),
      keys.nodes,
      transfer && !original ? null : currencyChips(doc, data, draft, actions, account),
      at('base', foreign && field(doc, draft, 'base', transfer && !toForeign ? 'Придёт на счёт, ₴' : 'Сумма в гривне для отчётов, ₴', { inputmode: 'decimal', placeholder: '0' }, byHand('base', 'baseAuto'))),
      rateless ? el(doc, 'p', { class: 'hint at', id: 'base-note' }, noRate(draft.currency)) : null,
      at('toAmount', arrives && field(doc, draft, 'toAmount', `Придёт на счёт, ${CURRENCIES[arrives]}`, { inputmode: 'decimal', placeholder: '0' }, byHand('toAmount', 'toAuto'))),
      at('categoryId', !transfer && !debt && chips(doc, draft, 'categoryId', back ? 'За что вернули' : 'Категория', withTiles(doc, choices), draft.parts?.length ? () => draft.showRest?.() : undefined)),
      original ? null : splitFields(doc, data, draft, actions, choices),
      transfer ? null : invested.map((c) => el(doc, 'p', { class: 'hint' }, `«${c.name}» запишется переводом на «${accountOf(data, c.intoId).name}», а не тратой.`)),
      at('accountId', select(doc, draft, 'accountId', transfer ? 'Со счёта' : 'Счёт', accounts, () => actions.onDraftAccount())),
      at('toAccountId', transfer && select(doc, draft, 'toAccountId', 'На счёт', [['', 'Выберите'], ...targets], () => actions.onDraftChange('toAccountId'))),
      at('date', dayChips(doc, draft, state.today)),
      field(doc, draft, 'note', 'Комментарий', { enterkeyhint: 'done' }),
      draft.doubt ? el(doc, 'div', { class: 'warn', id: 'doubt', role: 'alert' },
        el(doc, 'p', {}, `⚠ Проверьте. ${draft.doubt.list.join(' ')}`),
        button(doc, 'Всё верно, сохранить', () => actions.onSaveOperation(true), 'plain')) : null,
      original || draft.doubt ? null : button(doc, 'Сохранить и записать ещё', () => actions.onSaveOperation(false, true), 'plain')),
    original ? card(doc, null,
      debt || original.refund ? null : button(doc, 'Повторить сегодня', () => actions.onRepeat(original), 'plain'),
      !debt && !original.refund && isOn(data, 'templates') ? linkButton(doc, 'Сделать шаблоном', link('template', `from-${original.id}`), 'plain') : null,
      button(doc, 'Удалить операцию', actions.onDeleteOperation, 'plain')) : null,
  ];
}

const DAYS = Array.from({ length: 31 }, (_, i) => [String(i + 1), i ? `С ${i + 1}-го числа` : 'С 1-го числа, обычный месяц']);

export function limitsForm(doc, state, actions, page) {
  const { data, draft } = state;
  const usual = averages(data, state.today);
  return [
    card(doc, 'Подсказать лимиты',
      field(doc, draft, 'income', 'Доход в месяц, ₴', { inputmode: 'decimal', placeholder: 'Например, 30 000' }),
      draft.hintError ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.hintError) : null,
      draft.hint ? el(doc, 'p', { id: 'hint', role: 'status' }, draft.hint) : null,
      button(doc, 'Посчитать от дохода', actions.onSuggestIncome, 'plain'),
      usual.months ? text(doc, `Или начните со среднего расхода (прошлых месяцев с тратами: ${usual.months}, вверх до 50 ₴), а потом поправьте.`) : null,
      usual.months ? button(doc, 'Подставить средний расход', actions.onSuggestLimits, 'plain') : null),
    form(doc, draft, actions.onSaveLimits, page.back,
      field(doc, draft, 'total', 'Всего на месяц, ₴', { inputmode: 'decimal', placeholder: 'Без общего лимита' }),
      text(doc, 'Одно число на все траты. Можно задать только его, а категории не трогать.'),
      el(doc, 'h2', {}, 'По категориям'),
      limitCategories(data).map((c) => field(doc, draft.values, c.id,
        usual.byId.has(c.id) ? `${c.name} · в среднем ${formatMoney(usual.byId.get(c.id))}` : c.name,
        { inputmode: 'decimal', placeholder: 'Без лимита' })),
      el(doc, 'h2', {}, 'Как считать месяц'),
      select(doc, draft, 'day', 'Начало месяца', DAYS),
      text(doc, 'Можно поставить день зарплаты: тогда сумма на день считается до следующей. В «Обзоре» и «Операциях» месяцы остаются обычными.'),
      chips(doc, draft, 'carry', 'Переносить остаток на следующий месяц', [['off', 'Нет'], ['on', 'Да']]),
      text(doc, 'Не потратили лимит — остаток прибавится к следующему месяцу, один раз. Перерасход не вычитается.')),
  ];
}

function manage(doc, state, actions, list, item) {
  const used = usedBy(state.data, item.id);
  const plans = plansWith(state.data, item.id);
  return card(doc, null,
    text(doc, used || plans
      ? `Операций: ${used}${plans ? `, целей, платежей и шаблонов: ${plans}` : ''}. Поэтому удалить нельзя, можно скрыть из выбора: записи останутся.`
      : 'Операций нет, можно удалить.'),
    button(doc, item.archived ? 'Показывать в выборе' : 'Скрыть из выбора', () => actions.onArchive(list, item), 'plain'),
    used || plans ? null : button(doc, 'Удалить', () => actions.onRemove(list, item), 'plain'));
}

export function accountForm(doc, state, actions, page) {
  const { data, draft } = state;
  const original = data.accounts.find((a) => a.id === state.item);
  if (!original && !state.item.startsWith('new')) return missing(doc);
  const fixed = original && currencyFixed(data, original.id);
  return [
    form(doc, state.draft, actions.onSaveAccount, page.back,
      field(doc, state.draft, 'name', 'Название'),
      fixed || (draft.currency === 'UAH' && !isOn(data, 'currency')) ? null : chips(doc, draft, 'currency', 'Валюта счёта', CURRENCY, actions.onDraftCurrency),
      draft.currency !== 'UAH' && !rateOf(data, draft.currency)
        ? field(doc, draft, 'rate', `Курс: сколько гривен стоит 1 ${CURRENCIES[draft.currency]}`, { inputmode: 'decimal', placeholder: '0' }) : null,
      state.live && draft.currency !== 'UAH' && !rateOf(data, draft.currency) ? el(doc, 'p', { id: 'rate-note', role: 'status' }, rateNote(state.live)) : null,
      field(doc, draft, 'start', `Сколько было до первой записи, ${CURRENCIES[draft.currency]}`, { placeholder: '0' }),
      !isOn(data, 'invest') && !draft.kind ? null : chips(doc, draft, 'kind', 'Что здесь лежит', [['', 'Деньги на жизнь'], ['invest', 'Вложения']]),
      draft.kind ? text(doc, 'Вложения не входят в «Остаток», они показаны под ним отдельно.') : null,
      signs(doc, draft, actions)),
    original && !isInvest(original) ? card(doc, null, linkButton(doc, 'Сверить остаток', link('check', original.id), 'plain')) : null,
    original ? manage(doc, state, actions, 'accounts', original) : null,
  ];
}

export function checkForm(doc, state, actions, page) {
  const { data, draft } = state;
  const account = data.accounts.find((a) => a.id === state.item);
  if (!account || isInvest(account)) return missing(doc);
  const others = accountChoices(data).filter((a) => !isInvest(a) && a !== account);
  const only = ['', 'Не записывать, только поправить остаток'];
  const where = (type) => [only, ...pairs(checkCategories(data, type))];
  return [form(doc, draft, actions.onSaveCheck, page.back,
    el(doc, 'dl', { class: 'facts' }, fact(doc, `«${account.name}» по записям`, formatMoney(leftNow(data, account.id, state.today), account.currency), 'check-left')),
    field(doc, draft, 'have', `Сколько на самом деле, ${CURRENCIES[account.currency]}`, { inputmode: 'decimal', placeholder: '0' }),
    select(doc, draft, 'less', 'Если денег меньше, записать в расход', where('expense')),
    select(doc, draft, 'more', 'Если больше, записать в доход', where('income'))),
  others.length ? card(doc, 'Другой счёт', el(doc, 'div', { class: 'pair' }, others.map((a) => linkButton(doc, a.name, link('check', a.id), 'plain')))) : null,
  card(doc, null, text(doc, 'Посчитайте наличные или посмотрите остаток в банке. Приложение само найдёт разницу, прежние записи не изменятся.'))];
}

// Две похожие категории в одну: записи сохраняются, лишняя исчезает
function joinCard(doc, { data, draft }, actions, category) {
  const targets = joinTargets(data, category);
  if (!targets.length || !(usedBy(data, category.id) || plansWith(data, category.id))) return null;
  draft.joinTo ??= '';
  return el(doc, 'details', { class: 'card filters', id: 'join', ...(draft.joinError || draft.joinOpen ? { open: '' } : {}) }, el(doc, 'summary', {}, 'Объединить с другой'),
    text(doc, `Все записи, платежи и шаблоны «${category.name}» перейдут в выбранную категорию, а «${category.name}» исчезнет. Суммы не изменятся, лимит останется у выбранной.`),
    select(doc, draft, 'joinTo', 'Перенести в', [['', 'Выберите'], ...pairs(targets)], () => { draft.joinError = ''; draft.joinOpen = true; actions.onDraftChange('joinTo'); }),
    draft.joinError ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.joinError) : null,
    button(doc, 'Объединить', () => actions.onJoinCategory(category, draft)));
}

export function categoryForm(doc, state, actions, page) {
  const original = state.data.categories.find((c) => c.id === state.item);
  if (!original && !state.item.startsWith('new-')) return missing(doc);
  const into = state.data.accounts.filter(isInvest);
  return [
    form(doc, state.draft, actions.onSaveCategory, page.back,
      field(doc, state.draft, 'name', state.draft.type === 'income' ? 'Источник дохода' : 'Категория расхода'),
      state.draft.type === 'expense' && isOn(state.data, 'budget') ? field(doc, state.draft, 'limit', 'Лимит на месяц, ₴', { inputmode: 'decimal', placeholder: 'Без лимита' }) : null,
      state.draft.type === 'expense' && (into.length || original?.intoId) ? select(doc, state.draft, 'intoId', 'Это трата или вложение', [['', 'Обычная трата'], ...into.map((a) => [a.id, `Перевод на «${a.name}»`])]) : null,
      signs(doc, state.draft, actions)),
    original ? joinCard(doc, state, actions, original) : null,
    original ? manage(doc, state, actions, 'categories', original) : null,
  ];
}

const choice = (doc, page, item, value) => el(doc, 'li', {}, el(doc, 'a', { class: 'op', href: link(page, item.id) },
  tile(doc, item),
  el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, item.name), item.archived ? el(doc, 'small', {}, 'Скрыто из выбора') : null),
  value ? el(doc, 'div', { class: 'amount' }, value) : null));

export function accountList(doc, { data }, actions) {
  const left = accountBalances(data);
  const usable = accountChoices(data).filter((a) => !isInvest(a));
  const chosen = { main: mainAccount(data)?.id ?? '' };
  return [usable.length > 1 ? card(doc, 'Основной счёт',
    text(doc, 'Чем платите чаще. Он уже выбран в новой записи, а быстрый ввод записывает на него сразу, без формы.'),
    select(doc, chosen, 'main', 'Счёт', [['', 'Как в последней записи'], ...pairs(usable)], () => actions.onMain(chosen.main))) : null, card(doc, null,
    el(doc, 'ul', { class: 'list' }, data.accounts.map((a) => choice(doc, 'account', a, formatMoney(left.get(a.id) + (a.gain ?? 0), a.currency)))),
    linkButton(doc, 'Добавить счёт', link('account', 'new')),
    data.accounts.length > 1 ? linkButton(doc, 'Изменить порядок', '#order-accounts', 'plain') : null)];
}

export function categoryList(doc, { data }) {
  const list = (type, title, add) => card(doc, title,
    el(doc, 'ul', { class: 'list' }, data.categories.filter((c) => c.type === type)
      .map((c) => choice(doc, 'category', c, c.limit && isOn(data, 'budget') ? `лимит ${formatMoney(c.limit)}` : null))),
    linkButton(doc, add, link('category', `new-${type}`)),
    linkButton(doc, 'Изменить порядок', `#order-${type}`, 'plain'));
  return [list('expense', 'Расходы', 'Добавить категорию'), list('income', 'Доходы', 'Добавить источник')];
}
