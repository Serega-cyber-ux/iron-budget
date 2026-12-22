import { VERSION } from './version.js';
import { el, icon } from './shell.js';
import { offlineLabel, hasUpdate } from './offline.js';
import { formatMoney } from './money.js';
import { dayLabel, dayOf, monthLabel, monthOf, shortDay, toDate } from './dates.js';
import {
  accountBalances, balance, byCategory, byDay, comparison, daily as spentByDay, inMonth, isFiltered, limits,
  monthFacts, months, search, summary, totals,
} from './stats.js';
import { allowance, limitState } from './budget.js';
import { dayChart } from './chart.js';
import { link } from './sections.js';
import { button, card, linkButton, text } from './ui.js';
import { accountForm, accountList, categoryForm, categoryList, limitsForm, operationForm, select, TYPES } from './forms.js';

const fact = (doc, name, value, id) => el(doc, 'div', {}, el(doc, 'dt', {}, name), el(doc, 'dd', id ? { id } : {}, value));

function bar(doc, share) {
  const fill = el(doc, 'i');
  fill.style.width = `${Math.min(100, Math.max(0, share * 100))}%`;
  return el(doc, 'div', { class: 'bar', 'aria-hidden': 'true' }, fill);
}

const scale = (doc, name, value, share, note) => [
  el(doc, 'div', { class: 'line' }, el(doc, 'span', {}, name), el(doc, 'b', {}, value)),
  bar(doc, share),
  el(doc, 'small', {}, note),
];
const row = (doc, ...parts) => el(doc, 'li', { class: 'row' }, scale(doc, ...parts));

function monthSwitch(doc, { data, month, today }, { onMonth }) {
  const all = [...new Set([...months(data, today), month])].sort();
  const at = all.indexOf(month);
  const step = (to, label, d) => {
    const b = el(doc, 'button', { class: 'step', type: 'button', 'aria-label': label, click: () => onMonth(to) }, icon(doc, d));
    if (!to) b.setAttribute('disabled', '');
    return b;
  };
  return el(doc, 'div', { class: 'month' },
    step(all[at - 1], 'Предыдущий месяц', 'M15 5l-7 7 7 7'),
    el(doc, 'b', { id: 'month', 'aria-live': 'polite' }, monthLabel(month)),
    step(all[at + 1], 'Следующий месяц', 'M9 5l7 7-7 7'));
}

const nothing = (doc, state, section) => (state.data.operations.length || balance(state.data) ? null : card(doc, 'Пока пусто',
  text(doc, section.empty),
  linkButton(doc, 'Добавить операцию', '#add'),
  linkButton(doc, 'Загрузить из файла', '#more', 'plain')));

function accounts(doc, data) {
  const left = accountBalances(data);
  const shown = data.accounts.filter((a) => !a.archived || left.get(a.id));
  return shown.length < 2 ? null : el(doc, 'dl', { class: 'facts' }, shown.map((a) => fact(doc, a.name, formatMoney(left.get(a.id)))));
}

const lower = (s) => s.toLowerCase();

function change(doc, now, before, id) {
  if (!now && !before) return null;
  if (!before) return el(doc, 'small', { id }, 'было 0');
  const percent = Math.round(((now - before) / before) * 100);
  const sign = percent > 0 ? '↑ ' : percent < 0 ? '↓ ' : '';
  return el(doc, 'small', { id }, `${sign}${Math.abs(percent)}% · было ${formatMoney(before)}`);
}

function overview(doc, state, actions, section) {
  const none = nothing(doc, state, section);
  if (none) return [none];
  const { data, month, today } = state;
  const ops = inMonth(data, month);
  const now = totals(ops);
  const versus = comparison(data, month, today);
  const [thisTime, lastTime] = [totals(versus.now), totals(versus.before)];
  const facts = monthFacts(data, month, today);
  const days = spentByDay(data, month);
  const list = (title, type, total) => {
    const rows = byCategory(data, ops, type);
    const before = new Map(byCategory(data, versus.before, type).map((x) => [x.category.id, x.total]));
    return rows.length ? card(doc, title, el(doc, 'ul', { class: 'list' }, rows.map((r) => {
      const percent = Math.round((r.total / total) * 100);
      return el(doc, 'li', {}, el(doc, 'a', { class: 'row', href: '#operations', click: () => actions.onFilter({ type, categoryId: r.category.id }) },
        scale(doc, r.category.name, formatMoney(r.total), r.total / total,
          `${percent || '< 1'}% · было ${formatMoney(before.get(r.category.id) ?? 0)}`)));
    }))) : null;
  };
  const period = versus.full
    ? lower(monthLabel(versus.previous))
    : `1–${versus.last} ${shortDay(`${versus.previous}-01`).split(' ')[1]}`;
  return [
    state.backupDue ? card(doc, 'Пора сохранить копию',
      text(doc, 'Прошло больше недели, а новые записи есть только на этом устройстве.'),
      button(doc, 'Сохранить в файл', actions.onExport)) : null,
    card(doc, 'Остаток', el(doc, 'p', { class: 'big', id: 'balance' }, formatMoney(balance(data))),
      accounts(doc, data)),
    monthSwitch(doc, state, actions),
    el(doc, 'div', { class: 'tiles' },
      card(doc, 'Доход', el(doc, 'p', { class: 'sum', id: 'income' }, formatMoney(now.income)), change(doc, thisTime.income, lastTime.income, 'income-change')),
      card(doc, 'Расход', el(doc, 'p', { class: 'sum', id: 'expense' }, formatMoney(now.expense)), change(doc, thisTime.expense, lastTime.expense, 'expense-change'))),
    el(doc, 'p', { class: 'hint', id: 'versus' }, `«Было» — это ${period}.`),
    month === monthOf(today) ? daily(doc, data, today) : null,
    warnings(doc, data, month),
    now.expense ? card(doc, 'Расходы по дням', dayChart(doc, days, month,
      month === monthOf(today) ? dayOf(today) - 1 : days.indexOf(Math.max(...days)))) : null,
    list('Расходы по категориям', 'expense', now.expense),
    list('Доходы по источникам', 'income', now.income),
    facts.top.length ? card(doc, 'Крупные траты', el(doc, 'ul', { class: 'list' }, facts.top.map(operationRow(doc, data, true)))) : null,
    card(doc, 'Итоги месяца', el(doc, 'dl', { class: 'facts' },
      fact(doc, 'Остаток на начало', formatMoney(facts.start)),
      fact(doc, 'Остаток на конец', formatMoney(facts.end)),
      facts.average === null ? null : fact(doc, 'Средний расход в день', formatMoney(facts.average), 'average'),
      fact(doc, 'Операций', String(ops.length)))),
  ];
}

function amountLabel(o) {
  if (!o.amount) return 'без суммы';
  if (o.type === 'transfer') return formatMoney(o.amount, o.currency);
  return formatMoney(o.type === 'expense' ? -o.amount : o.amount, o.currency, { plus: true });
}

function operationRow(doc, data, dated) {
  const names = new Map([...data.categories, ...data.accounts].map((x) => [x.id, x.name]));
  const several = data.accounts.length > 1;
  const title = (o) => (o.type === 'transfer' ? `${names.get(o.accountId)} → ${names.get(o.toAccountId)}` : names.get(o.categoryId));
  const details = (o) => [dated ? shortDay(o.date) : '', several && o.type !== 'transfer' ? names.get(o.accountId) : '', o.note].filter(Boolean).join(' · ');
  return (o) => el(doc, 'li', {}, el(doc, 'a', { class: 'op', href: link('edit', o.id) },
    el(doc, 'div', {}, el(doc, 'span', {}, title(o)), details(o) ? el(doc, 'small', {}, details(o)) : null),
    el(doc, 'div', { class: 'amount' },
      el(doc, 'b', { class: o.type }, amountLabel(o)),
      o.currency !== 'UAH' ? el(doc, 'small', {}, `в отчётах ${formatMoney(o.base)}`) : null)));
}

const PAGE = 200; // сколько операций показывать сразу

function operations(doc, state, actions, section) {
  const none = nothing(doc, state, section);
  if (none) return [none];
  const { data, filter } = state;
  const line = operationRow(doc, data);
  const results = el(doc, 'div', { id: 'results' });
  const months = monthSwitch(doc, state, actions);
  const reset = button(doc, 'Сбросить поиск и фильтры', () => actions.onFilter({}), 'plain');
  let limit = PAGE;

  // Обновляется только список: поле поиска не теряет ввод и клавиатуру
  function fill() {
    const found = search(data, state.month, filter);
    const active = isFiltered(filter);
    const all = filter.period === 'all';
    const sums = totals(found);
    months.hidden = all;
    reset.hidden = !active;
    const everywhere = !found.length && active && !all ? search(data, state.month, { ...filter, period: 'all' }).length : 0;
    const shown = byDay(found).flatMap(([date, list]) => list.map((o) => [date, o])).slice(0, limit);
    const days = new Map();
    for (const [date, o] of shown) days.set(date, [...(days.get(date) ?? []), o]);
    results.replaceChildren(...[
      active && found.length ? el(doc, 'p', { class: 'hint', id: 'found', role: 'status' },
        [`Найдено: ${found.length}`, sums.expense ? `расход ${formatMoney(sums.expense)}` : '', sums.income ? `доход ${formatMoney(sums.income)}` : ''].filter(Boolean).join(' · ')) : null,
      found.length ? null : card(doc, null,
        text(doc, !active ? 'В этом месяце операций нет.' : all ? 'Ничего не найдено.' : 'В этом месяце ничего не найдено.'),
        everywhere ? button(doc, `Показать за всё время: ${everywhere}`, () => actions.onFilter({ ...filter, period: 'all' }), 'plain') : null),
      ...[...days].map(([date, list]) => card(doc, dayLabel(date), el(doc, 'ul', { class: 'list' }, list.map(line)))),
      found.length > limit ? button(doc, 'Показать ещё', () => { limit += PAGE; fill(); }, 'plain') : null,
    ].filter(Boolean));
  }
  const refill = () => { limit = PAGE; fill(); };

  const query = el(doc, 'input', { id: 'search', type: 'search', enterkeyhint: 'search', autocomplete: 'off', placeholder: 'Поиск', 'aria-label': 'Поиск операций',
    input: (e) => { filter.text = e.target.value; refill(); } });
  query.value = filter.text;
  const group = (type) => data.categories.filter((c) => c.type === type).map((c) => [c.id, c.name]);
  const filters = el(doc, 'details', { class: 'filters' }, el(doc, 'summary', {}, 'Фильтры'),
    select(doc, filter, 'period', 'Период', [['month', 'Выбранный месяц'], ['all', 'Всё время']], refill),
    select(doc, filter, 'type', 'Вид', [['', 'Все'], ...TYPES], refill),
    select(doc, filter, 'categoryId', 'Категория', [['', 'Все'], [group('expense'), 'Расходы'], [group('income'), 'Доходы']], refill),
    data.accounts.length > 1 ? select(doc, filter, 'accountId', 'Счёт', [['', 'Все'], ...data.accounts.map((a) => [a.id, a.name])], refill) : null);
  if (filter.type || filter.categoryId || filter.accountId || filter.period === 'all') filters.setAttribute('open', '');
  fill();
  return [el(doc, 'section', { class: 'card search' }, query, filters, reset), months, results];
}

const STATES = {
  over: (x) => `⚠ Превышен на ${formatMoney(-x.left)}`,
  near: (x) => `⚠ Почти исчерпан, осталось ${formatMoney(x.left)}`,
  ok: (x) => `Осталось ${formatMoney(x.left)}`,
};
const limitRow = (doc, x) => row(doc, x.category.name, `${formatMoney(x.spent)} из ${formatMoney(x.category.limit)}`,
  x.spent / x.category.limit, STATES[limitState(x)](x));

function daily(doc, data, today) {
  const a = allowance(data, today);
  if (!a) return null;
  return card(doc, a.today < 0 ? 'Сегодня сверх нормы' : 'Сегодня ещё можно',
    el(doc, 'p', { class: 'big', id: 'allowance' }, formatMoney(Math.abs(a.today))),
    text(doc, `Норма на день ${formatMoney(a.norm)}, сегодня потрачено ${formatMoney(a.spentToday)}.`),
    a.next === null ? null : text(doc, `Если сегодня больше не тратить, дальше — по ${formatMoney(a.next)} в день, дней: ${a.days - 1}.`),
    a.byMoney ? text(doc, 'Денег на счетах меньше, чем осталось по лимитам, поэтому считаем от остатка.') : null);
}

function budget(doc, state, actions, section) {
  const { data, month, today } = state;
  const list = limits(data, inMonth(data, month));
  if (!list.length) return [card(doc, 'Лимитов пока нет', text(doc, section.empty), linkButton(doc, 'Задать лимиты', '#limits'))];
  const limit = list.reduce((s, x) => s + x.category.limit, 0);
  const spent = list.reduce((s, x) => s + x.spent, 0);
  return [
    monthSwitch(doc, state, actions),
    month === monthOf(today) ? daily(doc, data, today) : null,
    card(doc, 'Лимиты на месяц', el(doc, 'ul', { class: 'list' },
      limitRow(doc, { category: { name: 'Всего', limit }, spent, left: limit - spent }),
      list.map((x) => limitRow(doc, x))),
    text(doc, 'Категории без лимита сюда не входят.'),
    linkButton(doc, 'Изменить лимиты', '#limits', 'plain')),
  ];
}

// В «Обзоре» — только то, что требует внимания
function warnings(doc, data, month) {
  const list = limits(data, inMonth(data, month)).filter((x) => limitState(x) !== 'ok');
  return list.length ? card(doc, 'Следите за лимитами', el(doc, 'ul', { class: 'list', id: 'warnings' }, list.map((x) => limitRow(doc, x)))) : null;
}

function describe(doc, data) {
  const s = summary(data);
  return el(doc, 'dl', { class: 'facts' },
    fact(doc, 'Операций', String(s.count)),
    s.count ? fact(doc, 'Первая', dayLabel(s.from)) : null,
    s.count ? fact(doc, 'Последняя', dayLabel(s.to)) : null,
    fact(doc, 'Остаток', formatMoney(s.balance)));
}

function backup(doc, state, actions) {
  if (state.pending) {
    return card(doc, 'Загрузить этот файл?',
      describe(doc, state.pending),
      text(doc, state.data.operations.length
        ? `Сейчас в приложении операций: ${state.data.operations.length}. Они будут заменены, замену можно отменить.`
        : 'Сейчас в приложении операций нет.'),
      button(doc, 'Загрузить', actions.onImport),
      button(doc, 'Отмена', actions.onCancel, 'plain'));
  }
  const input = el(doc, 'input', { type: 'file', id: 'file', accept: '.json,application/json', change: (e) => actions.onFile(e.target.files[0]) });
  return card(doc, 'Резервная копия',
    text(doc, 'Данные хранятся только на этом устройстве. Сохраняйте копию в файл, например в «Файлы» или iCloud.'),
    button(doc, 'Сохранить в файл', actions.onExport),
    el(doc, 'label', { class: 'button plain' }, 'Загрузить из файла', input),
    state.previous ? button(doc, 'Вернуть прежние данные', actions.onRestore, 'plain') : null,
    state.previous ? text(doc, `Прежние данные: операций ${state.previous.data.operations.length}, заменены ${dayLabel(toDate(new Date(state.previous.savedAt)))}.`) : null);
}

function more(doc, state, actions) {
  return [
    card(doc, 'Настройка',
      linkButton(doc, 'Счета', '#accounts', 'plain'),
      linkButton(doc, 'Категории', '#categories', 'plain')),
    state.lastChange ? card(doc, 'Последнее изменение',
      text(doc, state.lastChange),
      button(doc, 'Отменить', actions.onUndo, 'plain')) : null,
    backup(doc, state, actions),
    card(doc, 'О приложении', el(doc, 'dl', { class: 'facts' },
      fact(doc, 'Версия', VERSION, 'version'),
      fact(doc, 'Работа без интернета', offlineLabel(state.offline), 'offline'))),
    card(doc, 'Ваши данные', text(doc, 'Приложение ничего не отправляет в интернет.')),
  ];
}

const VIEWS = {
  overview, operations, budget, more,
  add: operationForm,
  edit: operationForm,
  limits: limitsForm,
  accounts: accountList,
  account: accountForm,
  categories: categoryList,
  category: categoryForm,
};
const empty = (doc, state, actions, section) => [card(doc, 'Пока пусто', text(doc, section.empty))];

export function renderSection(doc, content, section, state, actions) {
  content.replaceChildren(el(doc, 'div', { class: 'page' },
    section.back ? el(doc, 'a', { class: 'back', href: `#${section.back}` }, '‹ Назад') : el(doc, 'p', { class: 'brand' }, 'Iron Budget'),
    el(doc, 'h1', {}, section.title),
    hasUpdate(state.offline, VERSION) ? el(doc, 'section', { class: 'card', id: 'update' },
      el(doc, 'h2', {}, 'Обновление загружено'),
      text(doc, 'Новая версия включится сама при следующем запуске.'),
      button(doc, 'Обновить сейчас', actions.onUpdate)) : null,
    (VIEWS[section.id] ?? empty)(doc, state, actions, section)));
}
