import { VERSION } from './version.js';
import { el, icon } from './shell.js';
import { offlineLabel, hasUpdate } from './offline.js';
import { formatMoney } from './money.js';
import { dayLabel, monthLabel, monthOf, toDate } from './dates.js';
import { byCategory, byDay, inMonth, limits, months, summary, totals } from './stats.js';

const card = (doc, title, ...children) => el(doc, 'section', { class: 'card' }, title && el(doc, 'h2', {}, title), ...children);
const text = (doc, value) => el(doc, 'p', {}, value);
const button = (doc, label, click, kind = '') => el(doc, 'button', { class: `button ${kind}`.trim(), type: 'button', click }, label);
const fact = (doc, name, value, id) => el(doc, 'div', {}, el(doc, 'dt', {}, name), el(doc, 'dd', id ? { id } : {}, value));

function bar(doc, share) {
  const fill = el(doc, 'i');
  fill.style.width = `${Math.min(100, Math.max(0, share * 100))}%`;
  return el(doc, 'div', { class: 'bar', 'aria-hidden': 'true' }, fill);
}

const row = (doc, name, value, share, note) => el(doc, 'li', { class: 'row' },
  el(doc, 'div', { class: 'line' }, el(doc, 'span', {}, name), el(doc, 'b', {}, value)),
  bar(doc, share),
  note && el(doc, 'small', {}, note));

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

const nothing = (doc, state, section) => (state.data.operations.length ? null : card(doc, 'Пока пусто',
  text(doc, section.empty),
  el(doc, 'p', {}, 'Загрузить данные из файла можно в разделе ', el(doc, 'a', { href: '#more' }, 'Ещё'), '.')));

function overview(doc, state, actions, section) {
  const none = nothing(doc, state, section);
  if (none) return [none];
  const ops = inMonth(state.data, state.month);
  const now = totals(ops);
  const list = (title, type, total) => {
    const rows = byCategory(state.data, ops, type);
    return rows.length ? card(doc, title, el(doc, 'ul', { class: 'list' }, rows.map((r) => {
      const percent = Math.round((r.total / total) * 100);
      return row(doc, r.category.name, formatMoney(r.total), r.total / total, `${percent || '< 1'}%`);
    }))) : null;
  };
  return [
    card(doc, 'Остаток', el(doc, 'p', { class: 'big', id: 'balance' }, formatMoney(totals(state.data.operations).balance)),
      text(doc, 'За всё время')),
    monthSwitch(doc, state, actions),
    el(doc, 'div', { class: 'tiles' },
      card(doc, 'Доход', el(doc, 'p', { class: 'sum', id: 'income' }, formatMoney(now.income))),
      card(doc, 'Расход', el(doc, 'p', { class: 'sum', id: 'expense' }, formatMoney(now.expense)))),
    list('Расходы по категориям', 'expense', now.expense),
    list('Доходы по источникам', 'income', now.income),
  ];
}

function amountLabel(o) {
  if (!o.amount) return 'без суммы';
  return formatMoney(o.type === 'expense' ? -o.amount : o.amount, o.currency, { plus: true });
}

function operations(doc, state, actions, section) {
  const none = nothing(doc, state, section);
  if (none) return [none];
  const names = new Map(state.data.categories.map((c) => [c.id, c.name]));
  const ops = inMonth(state.data, state.month);
  return [
    monthSwitch(doc, state, actions),
    ops.length ? null : card(doc, null, text(doc, 'В этом месяце операций нет.')),
    ...byDay(ops).map(([date, list]) => card(doc, dayLabel(date), el(doc, 'ul', { class: 'list' }, list.map((o) => el(doc, 'li', { class: 'op' },
      el(doc, 'div', {}, el(doc, 'span', {}, names.get(o.categoryId)), o.note && el(doc, 'small', {}, o.note)),
      el(doc, 'div', { class: 'amount' },
        el(doc, 'b', { class: o.type }, amountLabel(o)),
        o.currency !== 'UAH' ? el(doc, 'small', {}, `в отчётах ${formatMoney(o.base)}`) : null)))))),
  ];
}

function budget(doc, state, actions, section) {
  const list = limits(state.data, inMonth(state.data, state.month));
  if (!list.length) return [card(doc, 'Лимитов пока нет', text(doc, section.empty))];
  const limit = list.reduce((s, x) => s + x.category.limit, 0);
  const spent = list.reduce((s, x) => s + x.spent, 0);
  const note = (left) => (left < 0 ? `Превышен на ${formatMoney(-left)}` : `Осталось ${formatMoney(left)}`);
  return [
    monthSwitch(doc, state, actions),
    card(doc, 'Лимиты на месяц', el(doc, 'ul', { class: 'list' },
      row(doc, 'Всего', `${formatMoney(spent)} из ${formatMoney(limit)}`, spent / limit, note(limit - spent)),
      list.map((x) => row(doc, x.category.name, `${formatMoney(x.spent)} из ${formatMoney(x.category.limit)}`, x.spent / x.category.limit, note(x.left)))),
    text(doc, 'Категории без лимита сюда не входят.')),
  ];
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
    backup(doc, state, actions),
    card(doc, 'О приложении', el(doc, 'dl', { class: 'facts' },
      fact(doc, 'Версия', VERSION, 'version'),
      fact(doc, 'Работа без интернета', offlineLabel(state.offline), 'offline'))),
    card(doc, 'Ваши данные', text(doc, 'Приложение ничего не отправляет в интернет.')),
  ];
}

const VIEWS = { overview, operations, budget, more };
const empty = (doc, state, actions, section) => [card(doc, 'Пока пусто', text(doc, section.empty))];

export function renderSection(doc, content, section, state, actions) {
  content.replaceChildren(el(doc, 'div', { class: 'page' },
    el(doc, 'p', { class: 'brand' }, 'Iron Budget'),
    el(doc, 'h1', {}, section.title),
    state.message ? el(doc, 'section', { class: 'card', id: 'message', role: 'status' }, el(doc, 'p', { class: 'strong' }, state.message)) : null,
    hasUpdate(state.offline, VERSION) ? el(doc, 'section', { class: 'card', id: 'update' },
      el(doc, 'h2', {}, 'Обновление загружено'),
      text(doc, 'Новая версия включится сама при следующем запуске.'),
      button(doc, 'Обновить сейчас', actions.onUpdate)) : null,
    (VIEWS[section.id] ?? empty)(doc, state, actions, section)));
}
