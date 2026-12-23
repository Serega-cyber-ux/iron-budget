// Экраны карточек из saving.js.
import { el } from './shell.js';
import { link } from './sections.js';
import { beside, button, card, fact, linkButton, scale, text, uiTile } from './ui.js';
import { chips, dateField, field, form, missing, pairs, select } from './forms.js';
import { accountChoices } from './edit.js';
import { CURRENCIES, formatMoney } from './money.js';
import { dayLabel, monthLabel, shortDay } from './dates.js';
import { isOn } from './features.js';
import {
  WAITS, cushionState, quietState, restState, saveCurrency, savePlan, saveSources, saveState, usualSpend, wishReady, wishesOf,
} from './saving.js';

const money = { inputmode: 'decimal', placeholder: '0' };
const problem = (doc, draft) => (draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null);
const facts = (doc, ...rows) => el(doc, 'dl', { class: 'facts' }, rows);
const one = (doc, sign, href, ...parts) => el(doc, 'ul', { class: 'list' }, el(doc, 'li', {}, el(doc, 'a', { class: 'row', href }, beside(doc, uiTile(doc, sign), ...parts))));

// --- Откладывать каждый месяц ---

function saveNote(s) {
  if (!s.left) return '✓ В этом месяце отложено';
  const left = `осталось ${formatMoney(s.left, s.currency)}`;
  return s.late ? `⚠ Срок был ${shortDay(s.date)}, ${left}` : `До ${shortDay(s.date)}, ${left}`;
}

export function saveCard(doc, { data, today }, actions, empty = true) {
  const s = saveState(data, today);
  if (!s) {
    return empty ? card(doc, 'Откладывать каждый месяц',
      text(doc, 'Решите, сколько откладывать, и записывайте это одним нажатием.'),
      linkButton(doc, 'Задать сумму', '#saving', 'plain')) : null;
  }
  return el(doc, 'section', { class: 'card', id: 'saving-card' }, el(doc, 'h2', {}, 'Откладывать каждый месяц'),
    one(doc, 'save', '#saving', ...scale(doc, s.account || s.goal ? s.name : 'В этом месяце', `${formatMoney(s.saved, s.currency)} из ${formatMoney(s.plan.amount, s.currency)}`,
      s.saved / s.plan.amount, saveNote(s), s.left ? (s.late ? 'near' : '') : 'done')),
    facts(doc, fact(doc, 'Месяцев подряд', String(s.streak), 'save-streak'), fact(doc, 'За год', formatMoney(s.year, s.currency), 'save-year')),
    s.left ? button(doc, `Отложить ${formatMoney(s.left, s.currency)}`, actions.onPutAside) : null,
    linkButton(doc, s.left ? 'Другая сумма' : 'Отложить ещё', '#saving', 'plain'));
}

export function savePage(doc, state, actions, page) {
  const { data, draft, today } = state;
  const s = saveState(data, today);
  const sign = CURRENCIES[saveCurrency(data, draft)];
  const goals = isOn(data, 'goals') ? data.goals.filter((g) => !g.accountId) : [];
  return [
    s ? card(doc, saveNote(s),
      field(doc, draft.add, 'amount', `Сколько отложить, ${CURRENCIES[s.currency]}`, { ...money, id: 'put-amount' }),
      dateField(doc, draft.add, 'date', 'Дата', today, { id: 'put-date' }),
      problem(doc, draft.add),
      button(doc, 'Отложить', actions.onPutOther),
      text(doc, s.account ? `Запишется перевод на счёт «${s.name}». Переводы, сделанные без этой кнопки, тоже считаются.` : `Это только отметка${s.goal ? `, она прибавится к цели «${s.name}»` : ''}. Остаток на счетах не меняется.`)) : null,
    form(doc, draft, actions.onSaveSaving, page.back,
      field(doc, draft, 'amount', `Сколько откладывать в месяц, ${sign}`, money),
      select(doc, draft, 'day', 'До какого числа', Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1)])),
      select(doc, draft, 'to', 'Куда', [['', 'Просто отмечать'],
        [accountChoices(data, savePlan(data)?.toAccountId).map((a) => [`a:${a.id}`, a.name]), 'Переводом на счёт'],
        [goals.map((g) => [`g:${g.id}`, g.name]), 'В цель']], () => actions.onDraftChange('to')),
      draft.to.startsWith('a:') ? select(doc, draft, 'accountId', 'С какого счёта', [['', 'Выберите'], ...pairs(saveSources(data, draft))]) : null),
    s?.list.length ? card(doc, 'Отложено', el(doc, 'ul', { class: 'list' }, s.list.slice(0, 24).map((x) => el(doc, 'li', { class: 'back-row' },
      el(doc, 'span', {}, `${dayLabel(x.date)}: ${formatMoney(x.amount, s.currency)}`),
      x.mark ? button(doc, 'Удалить', () => actions.onRemoveMark(x), 'plain') : linkButton(doc, 'Открыть', link('edit', x.id), 'plain'))))) : null,
    s ? card(doc, null, button(doc, 'Больше не откладывать', actions.onStopSaving, 'plain'), text(doc, 'Уже отложенное останется.')) : null,
  ];
}

// --- Подушка безопасности ---

const decimal = (n) => String(n).replace('.', ',');

export function cushionCard(doc, { data, today }) {
  const s = cushionState(data, today);
  const title = 'Подушка безопасности';
  if (!s) {
    return card(doc, title, text(doc, 'На сколько месяцев обычной жизни хватит отложенного, если доход пропадёт.'), linkButton(doc, 'Рассчитать', '#cushion', 'plain'));
  }
  if (!s.spend) {
    return card(doc, title, text(doc, `Отложено ${formatMoney(s.have)}. Чтобы посчитать месяцы, нужен хотя бы один законченный месяц с тратами или сумма, введённая вручную.`), linkButton(doc, 'Указать расход', '#cushion', 'plain'));
  }
  const plan = isOn(data, 'save') && savePlan(data);
  const monthly = plan && saveState(data, today).currency === 'UAH' ? plan.amount : 0;
  return el(doc, 'section', { class: 'card', id: 'cushion-card' }, el(doc, 'h2', {}, title),
    one(doc, 'shield', '#cushion', ...scale(doc, `Хватит на ${decimal(s.covers)} мес.`, `${formatMoney(s.have)} из ${formatMoney(s.target)}`, s.have / s.target,
      s.left ? `Цель — ${s.months} мес., осталось ${formatMoney(s.left)}` : `✓ Запас на ${s.months} мес. есть`, s.left ? '' : 'done')),
    text(doc, `Расход в месяц: ${formatMoney(s.spend)}${s.byHand ? '' : ', в среднем'}.${s.left && monthly ? ` Если откладывать сюда по ${formatMoney(monthly)}, ещё ${Math.ceil(s.left / monthly)} мес.` : ''}`));
}

export function cushionPage(doc, { data, draft, today }, actions, page) {
  const usual = usualSpend(data, today);
  const row = (a) => {
    const box = el(doc, 'input', { type: 'checkbox', id: `keep-${a.id}`, change: (e) => {
      draft.accounts = e.target.checked ? [...draft.accounts, a.id] : draft.accounts.filter((x) => x !== a.id);
    } });
    if (draft.accounts.includes(a.id)) box.setAttribute('checked', '');
    return el(doc, 'li', {}, el(doc, 'label', { class: 'switch' }, box, el(doc, 'span', {}, a.name)));
  };
  return [
    form(doc, draft, actions.onSaveCushion, page.back,
      text(doc, 'На каких счетах лежит запас'),
      el(doc, 'ul', { class: 'list' }, accountChoices(data).map(row)),
      chips(doc, draft, 'months', 'На сколько месяцев', [['1', '1'], ['3', '3'], ['6', '6'], ['12', '12']]),
      field(doc, draft, 'spend', 'Расход в месяц, ₴', { inputmode: 'decimal', placeholder: usual ? `В среднем ${formatMoney(usual)}` : 'Например, 20 000' }),
      text(doc, 'Оставьте пустым, и расход посчитается по последним трём месяцам.')),
    cushionState(data, today) ? card(doc, null, button(doc, 'Не считать подушку', actions.onStopCushion, 'plain')) : null,
  ];
}

// --- Хочу купить ---

function wishNote(w, today) {
  if (w.state === 'bought') return `✓ куплено ${dayLabel(w.at)}`;
  if (w.state === 'no') return `передумали ${dayLabel(w.at)}`;
  return wishReady(w) > today ? `подождать до ${dayLabel(wishReady(w))}` : 'можно решать';
}

export function wishCard(doc, { data, today }) {
  const list = wishesOf(data);
  const dropped = list.filter((w) => w.state === 'no').reduce((total, w) => total + w.amount, 0);
  return card(doc, 'Хочу купить',
    list.length ? null : text(doc, 'Запишите желание и дайте ему отлежаться. Если через месяц ещё хочется, покупайте.'),
    dropped ? text(doc, `Передумали и не потратили: ${formatMoney(dropped)}`) : null,
    list.length ? el(doc, 'ul', { class: 'list' }, list.map((w) => el(doc, 'li', {}, el(doc, 'a', { class: 'op', href: link('wish', w.id) },
      uiTile(doc, 'wish'),
      el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, w.name), el(doc, 'small', {}, wishNote(w, today))),
      el(doc, 'div', { class: 'amount' }, el(doc, 'b', {}, formatMoney(w.amount))))))) : null,
    linkButton(doc, 'Добавить желание', link('wish', 'new'), 'plain'));
}

export function wishPage(doc, state, actions, page) {
  const { data, draft, today } = state;
  const wish = wishesOf(data).find((w) => w.id === state.item);
  if (!wish && state.item !== 'new') return missing(doc);
  const open = wish?.state === 'open';
  return [
    open ? card(doc, wishReady(wish) > today ? `Подождать до ${dayLabel(wishReady(wish))}` : 'Можно решать',
      el(doc, 'div', { class: 'pair' },
        button(doc, 'Купить', () => actions.onBuyWish(wish)),
        button(doc, 'Передумать', () => actions.onWish(wish, 'no'), 'plain')),
      isOn(data, 'goals') ? button(doc, 'Копить на это', () => actions.onWishGoal(wish), 'plain') : null,
      text(doc, '«Купить» откроет заполненную форму расхода.')) : null,
    wish && !open ? card(doc, wish.state === 'no' ? 'Передумали' : 'Куплено', button(doc, 'Вернуть в список', () => actions.onWish(wish, 'open'), 'plain')) : null,
    form(doc, draft, actions.onSaveWish, page.back,
      field(doc, draft, 'name', 'Что хочется'),
      field(doc, draft, 'amount', 'Сколько стоит, ₴', money),
      chips(doc, draft, 'wait', 'Сколько подождать', WAITS)),
    wish ? card(doc, null, button(doc, 'Удалить', () => actions.onRemovePlan('settings', wish), 'plain')) : null,
  ];
}

// --- Дни без трат ---

export function quietCard(doc, { data, today }) {
  const s = quietState(data, today);
  if (!s) return card(doc, 'Дни без трат', text(doc, 'Здесь будет видно, сколько дней в месяце прошло без расходов.'));
  return el(doc, 'section', { class: 'card', id: 'quiet-card' }, el(doc, 'h2', {}, 'Дни без трат'),
    el(doc, 'div', { class: 'quiet-days', 'aria-hidden': 'true' }, s.days.map((kind) => el(doc, 'i', { class: kind }))),
    facts(doc, fact(doc, 'В этом месяце', String(s.count), 'quiet-count'),
      s.before === null ? null : fact(doc, 'В прошлом месяце', String(s.before)),
      fact(doc, 'Подряд сейчас', String(s.streak), 'quiet-streak')),
    s.today ? text(doc, 'Сегодня трат пока нет.') : null);
}

// --- Сколько остаётся ---

export function restCard(doc, { data, today }) {
  const s = restState(data, today);
  if (!s) return card(doc, 'Сколько остаётся', text(doc, 'Доход минус расход по месяцам. Появится, когда закончится первый месяц с доходом.'));
  return el(doc, 'section', { class: 'card', id: 'rest-card' }, el(doc, 'h2', {}, 'Сколько остаётся'),
    text(doc, `В среднем ${formatMoney(s.average)} в месяц, это ${s.share}% дохода.`),
    el(doc, 'ul', { class: 'list' }, s.list.map((x) => el(doc, 'li', {}, el(doc, 'div', { class: 'row' },
      el(doc, 'div', { class: 'body' }, ...scale(doc, monthLabel(x.month), formatMoney(x.rest), x.rest / x.income, x.rest < 0 ? '⚠ потрачено больше, чем пришло' : `${x.share}% дохода${x.invested > 0 ? ` · вложено ${formatMoney(x.invested)}` : ''}`, x.rest < 0 ? 'near' : '')))))),
    isOn(data, 'invest') && s.list.some((x) => x.rest < 0) ? linkButton(doc, 'Деньги ушли во вложения?', '#invest', 'plain') : null);
}
