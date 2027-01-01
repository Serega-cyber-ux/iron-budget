// Экраны карточек из saving.js.
import { el } from './shell.js';
import { link } from './sections.js';
import { daysWord } from './pause.js';
import { beside, button, card, fact, linkButton, ring, scale, text, uiTile } from './ui.js';
import { chips, dateField, field, form, missing, pairs, select } from './forms.js';
import { accountChoices } from './edit.js';
import { CURRENCIES, formatMoney } from './money.js';
import { dayLabel, monthLabel, monthOf, shortDay } from './dates.js';
import { isOn } from './features.js';
import { setting } from './settings.js';
import { workPrice } from './buy.js';
import { LEVELS, steelState } from './steel.js';
import {
  WAITS, cushionState, fillPut, markOf, monthRest, putChoices, quietState, restState, saveCurrency, savePlan, saveSources, saveState, purse, setAside, usualSpend, wishReady, wishesOf,
} from './saving.js';

const money = { inputmode: 'decimal', placeholder: '0' };
const facts = (doc, ...rows) => el(doc, 'dl', { class: 'facts' }, rows);
const one = (doc, sign, href, ...parts) => el(doc, 'ul', { class: 'list' }, el(doc, 'li', {}, el(doc, 'a', { class: 'row', href }, beside(doc, uiTile(doc, sign), ...parts))));

// --- Откладывать каждый месяц ---

function saveNote(s) {
  if (!s.left) return '✓ В этом месяце отложено';
  const left = `осталось ${formatMoney(s.left, s.currency)}`;
  return `До ${shortDay(s.date)}, ${left}`;
}

// Сколько можно отложить — это деньги на счетах, а не только доход минус расход месяца
const restLine = (doc, rest, currency, id) => (rest === null ? null : el(doc, 'p', { id }, `Можно отложить: ${formatMoney(rest, currency)}`));
const overLine = (doc, s) => (s.over ? el(doc, 'p', { id: 'save-over', class: 'over' }, `Перерасход месяца: ${formatMoney(s.over)}`) : null);

// Для «Обзора» и «Бюджета»: что осталось от месяца после отложенного
export function restFacts(doc, data, month, period = null) {
  if (!isOn(data, 'save')) return null;
  const { rest, saved, invested } = monthRest(data, month, period);
  if (!savePlan(data) && !saved) return null;
  // Отложили больше, чем осталось от доходов месяца, — это прежние деньги, а не перерасход
  const over = rest + saved < 0;
  const sum = over ? -(rest + saved) : Math.abs(rest);
  const name = over ? 'Перерасход' : rest < 0 ? 'Отложено из прежних денег' : 'Остаток';
  return card(doc, null, facts(doc,
    invested ? fact(doc, 'Вложено', formatMoney(invested)) : null,
    fact(doc, 'Отложено', formatMoney(saved), 'month-saved'),
    el(doc, 'div', {}, el(doc, 'dt', {}, over || rest >= 0 ? `${name} ${period ? 'за эти дни' : 'месяца'}` : name), el(doc, 'dd', { id: 'month-rest', class: over ? 'over' : '' }, formatMoney(sum)))));
}

// Под остатком на «Обзоре»: отложенное отдельной строкой, как вложения
export function asideFacts(doc, data) {
  const { all, aside, free } = purse(data);
  if (!aside) return null;
  return setting(data, 'aside').whole
    ? facts(doc, fact(doc, 'Из них отложено', formatMoney(aside), 'aside'), fact(doc, 'Свободно', formatMoney(free), 'free'))
    : facts(doc, fact(doc, 'Отложено', formatMoney(aside), 'aside'), fact(doc, 'Всего на счетах', formatMoney(all), 'all-money'));
}

// Что считать остатком, каждый решает сам; меняется сразу, без «Сохранить»
export function asideChoice(doc, data, actions) {
  if (!isOn(data, 'save') || (!savePlan(data) && !setAside(data))) return null;
  const draft = { whole: setting(data, 'aside').whole ? 'all' : 'free' };
  return card(doc, null,
    chips(doc, draft, 'whole', 'Что показывать в «Остатке»', [['free', 'Только свободные'], ['all', 'Вместе с отложенным']], () => actions.onAsideWhole(draft.whole === 'all')),
    text(doc, 'Тратить отложенное приложение не предлагает в любом случае.'));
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
      s.saved / s.plan.amount, saveNote(s), s.left ? '' : 'done')),
    s.missed ? el(doc, 'small', { class: 'near', id: 'save-missed' }, `⚠ Срок был ${shortDay(s.missed.date)}, не отложено ${formatMoney(s.missed.left, s.currency)}`) : null,
    overLine(doc, s),
    restLine(doc, s.rest, s.currency, 'save-rest'),
    facts(doc, fact(doc, 'Месяцев подряд', String(s.streak), 'save-streak'), fact(doc, 'За год', formatMoney(s.year, s.currency), 'save-year')),
    s.ending ? el(doc, 'p', { id: 'save-ending' }, `Месяц заканчивается — отложить ${formatMoney(Math.min(s.left, s.rest), s.currency)}?`) : null,
    linkButton(doc, 'Отложить из остатка', '#put'),
    linkButton(doc, 'Настроить план', '#saving', 'plain'));
}

const whereTo = (s) => (s.account ? `Запишется перевод на счёт «${s.name}». Переводы, сделанные без этой кнопки, тоже считаются.`
  : `Деньги останутся на счетах, но больше не будут считаться свободными${s.goal ? ` и прибавятся к цели «${s.name}»` : ''}. Удалить запись можно в «Операциях».`);

export function putPage(doc, { data, draft, today }, actions, page) {
  const s = saveState(data, today);
  if (!s) return [card(doc, null, text(doc, 'Сначала решите, сколько откладывать в месяц.'), linkButton(doc, 'Задать сумму', '#saving'))];
  const { rest, left, currency } = putChoices(data, draft, today);
  const choices = [rest > 0 ? ['rest', 'Весь остаток'] : null, left > 0 ? ['plan', `План: ${formatMoney(left, currency)}`] : null, ['own', 'Своя сумма']].filter(Boolean);
  const restNow = () => {
    const month = monthOf(draft.date || today);
    const { rest: sum, have, aside, end, less } = putChoices(data, draft, today);
    if (sum === null) return [];
    const past = month < monthOf(today);
    const from = s.account && data.accounts.find((a) => a.id === s.plan.accountId)?.name;
    return [
      past ? el(doc, 'p', { id: 'put-rest' }, `${monthLabel(month)}: можно отложить ${formatMoney(sum, currency)}`) : restLine(doc, sum, currency, 'put-rest'),
      past || aside || less ? facts(doc,
        fact(doc, `${from ? `На счёте «${from}»` : 'На счетах'} ${past ? `на ${shortDay(end)}` : 'сейчас'}`, formatMoney(have, currency), 'put-have'),
        aside ? fact(doc, 'Уже отложено', formatMoney(aside, currency), 'put-aside') : null) : null,
      less && !past ? text(doc, 'Траты, записанные на будущее, уже вычтены.') : null,
      less && past ? text(doc, 'С тех пор денег стало меньше, поэтому можно отложить только то, что свободно сейчас.') : null,
    ].filter(Boolean);
  };
  const restBox = el(doc, 'div', { class: 'stack' }, restNow());
  // Поле под пальцем не перерисовываем: iPhone закрыл бы клавиатуру или выбор даты
  const reset = () => {
    draft.agreed = '';
    box.querySelector('[type=submit]').replaceChildren('Отложить');
  };
  const typed = () => {
    draft.how = 'own';
    doc.getElementById('how-own').checked = true;
    reset();
  };
  const dated = () => {
    fillPut(data, draft, today);
    reset();
    restBox.replaceChildren(...restNow());
    doc.getElementById('put-amount').value = draft.amount;
  };
  const box = form(doc, Object.assign(draft, { submit: draft.agreed ? 'Всё равно отложить' : 'Отложить' }), actions.onPut, page.back,
    restBox,
    chips(doc, draft, 'how', 'Сколько', choices, (id) => actions.onPutHow(id)),
    field(doc, draft, 'amount', `Сумма, ${CURRENCIES[currency]}`, { ...money, id: 'put-amount' }, typed),
    dateField(doc, draft, 'date', 'Дата', today, { id: 'put-date', change: dated }),
    text(doc, whereTo(s)));
  return [box];
}

export function markPage(doc, { data, item }, actions) {
  const mark = markOf(data, item);
  if (!mark) return missing(doc);
  const goal = data.goals.find((g) => g.id === mark.goalId);
  return [card(doc, null,
    el(doc, 'p', { class: 'sum' }, formatMoney(mark.amount, mark.currency)),
    text(doc, `${dayLabel(mark.date)}${goal ? `, цель «${goal.name}»` : ''}. Если удалить, сумма вернётся в остаток месяца${goal ? ' и вычтется из цели' : ''}.`),
    button(doc, 'Удалить', () => actions.onRemoveMark(mark), 'plain'))];
}

export function savePage(doc, state, actions, page) {
  const { data, draft, today } = state;
  const s = saveState(data, today);
  const sign = CURRENCIES[saveCurrency(data, draft)];
  const goals = isOn(data, 'goals') ? data.goals.filter((g) => !g.accountId) : [];
  return [
    s ? card(doc, saveNote(s),
      overLine(doc, s),
      restLine(doc, s.rest, s.currency, 'save-rest'),
      linkButton(doc, 'Отложить из остатка', '#put'),
      text(doc, whereTo(s))) : null,
    form(doc, draft, actions.onSaveSaving, page.back,
      field(doc, draft, 'amount', `Сколько откладывать в месяц, ${sign}`, money),
      select(doc, draft, 'day', 'Какого числа напомнить', Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1)])),
      select(doc, draft, 'to', 'Куда', [['', 'Просто отмечать, деньги остаются на счёте'],
        [accountChoices(data, savePlan(data)?.toAccountId).map((a) => [`a:${a.id}`, a.name]), 'Переводом на счёт'],
        [goals.map((g) => [`g:${g.id}`, g.name]), 'В цель']], () => actions.onDraftChange('to')),
      draft.to.startsWith('a:') ? select(doc, draft, 'accountId', 'С какого счёта', [['', 'Выберите'], ...pairs(saveSources(data, draft))]) : null),
    asideChoice(doc, data, actions),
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
      el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, w.name), el(doc, 'small', {}, [wishNote(w, today), w.state === 'open' && workPrice(data, w.amount, today)].filter(Boolean).join(' · '))),
      el(doc, 'div', { class: 'amount' }, el(doc, 'b', {}, formatMoney(w.amount))))))) : null,
    linkButton(doc, 'Добавить желание', link('wish', 'new'), 'plain'),
    isOn(data, 'buy') ? linkButton(doc, 'Могу ли я это купить?', '#buy', 'plain') : null);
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
      workPrice(data, wish.amount, today) ? text(doc, `Это ${workPrice(data, wish.amount, today)}.`) : null,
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

export function quietCard(doc, { data, today }, actions) {
  const s = quietState(data, today);
  if (!s) return card(doc, 'Дни без трат', text(doc, 'Здесь будет видно, сколько дней в месяце прошло без расходов.'));
  return el(doc, 'section', { class: 'card', id: 'quiet-card' }, el(doc, 'h2', {}, 'Дни без трат'),
    el(doc, 'div', { class: 'quiet-days', 'aria-hidden': 'true' }, s.days.map((kind) => el(doc, 'i', { class: kind }))),
    facts(doc, fact(doc, 'В этом месяце', String(s.count), 'quiet-count'),
      s.before === null ? null : fact(doc, 'В прошлом месяце', String(s.before)),
      fact(doc, 'Подряд сейчас', String(s.streak), 'quiet-streak')),
    s.unknown ? text(doc, `Дней без записей: ${s.unknown}. Были ли в них траты, неизвестно, поэтому они не считаются.`) : null,
    s.done ? text(doc, '✓ Сегодня без трат') : s.today ? button(doc, 'Сегодня без трат', actions.onQuietDay, 'plain') : null);
}

// --- Закалка ---

export function steelCard(doc, { data, today }) {
  const s = steelState(data, today);
  return el(doc, 'section', { class: 'card', id: 'steel-card' },
    el(doc, 'div', { class: 'gauge' },
      el(doc, 'div', {}, el(doc, 'h2', {}, 'Закалка'), el(doc, 'p', { class: 'big', id: 'steel-level' }, s.level.name)),
      ring(doc, s.share, 'steel')),
    text(doc, `Дней учёта: ${s.days}. ${s.next ? `До уровня «${s.next.name}» — ещё ${daysWord(s.left)}.` : 'Это высший уровень.'}`),
    el(doc, 'details', { class: 'filters' }, el(doc, 'summary', {}, 'Все уровни'),
      facts(doc, ...LEVELS.map((l, i) => fact(doc, `${i <= s.at ? '✓ ' : ''}${l.name}`, l.from ? daysWord(l.from) : 'начало'))),
      text(doc, 'День засчитывается, если в нём есть запись или отметка «Сегодня без трат». Пропуски уровень не снижают.')));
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
