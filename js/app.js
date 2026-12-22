import { routeFromHash } from './sections.js';
import { renderMessage, renderNav } from './shell.js';
import { renderSection } from './views.js';
import { startOffline } from './offline.js';
import { startViewportGuard } from './viewport.js';
import { createStore, idbStorage, KEY } from './store.js';
import { DataError, fromBackup, toBackup } from './data.js';
import { saveFile } from './file.js';
import { dayLabel, monthOf, toDate } from './dates.js';
import { formatMoney, moneyInput } from './money.js';
import { inMonth, limits, noFilter } from './stats.js';
import {
  addToGoal, buildDebt, buildGoal, buildPayment, buildRepay, debtDraft, goalDraft, paymentDraft, recordPayment, skipPayment,
} from './plans.js';
import { averages, limitState, suggestLimit } from './budget.js';
import {
  FormError, accountChoices, accountDraft, buildAccount, buildCategory, buildLimits, buildOperation,
  categoryDraft, limitsDraft, operationDraft, positive, put, putLimits, remove,
} from './edit.js';

const content = document.getElementById('content');
const messageBox = document.getElementById('message');
const nav = document.getElementById('nav');
const store = createStore({ local: safeLocalStorage(), idb: idbStorage(window.indexedDB) });
const today = () => toDate(new Date());

const view = {
  offline: { supported: true, version: null },
  month: monthOf(today()),
  pending: null,
  message: null, // { text, action, run }
  filter: noFilter(), // поиск и фильтры в «Операциях»
  drafts: {}, // незаконченный ввод по адресу страницы
  busy: false,
};

function safeLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // хранилище понятно сообщит об ошибке при сохранении
  }
}

const DRAFTS = {
  add: () => operationDraft(store.data, null, today()),
  edit: (id) => {
    const original = store.data.operations.find((o) => o.id === id);
    return original && operationDraft(store.data, original);
  },
  limits: () => limitsDraft(store.data),
  goal: (id) => goalDraft(find('goals', id)),
  payment: (id) => paymentDraft(store.data, find('payments', id), today()),
  debt: (id) => debtDraft(find('debts', id), today()),
  account: (id) => accountDraft(store.data.accounts.find((a) => a.id === id)),
  category: (id) => categoryDraft(store.data.categories.find((c) => c.id === id), id === 'new-income' ? 'income' : 'expense'),
};

const route = () => routeFromHash(location.hash);
const draftKey = ({ page, item }) => `${page.id}/${item}`;
const draftOf = (r) => (DRAFTS[r.page.id] ? (view.drafts[draftKey(r)] ??= DRAFTS[r.page.id](r.item)) : null);

function render() {
  const r = route();
  renderNav(document, nav, r.tab);
  renderMessage(document, messageBox, view.message, () => run(view.message.run));
  renderSection(document, content, r.page, {
    ...view,
    data: store.data,
    previous: store.previous,
    lastChange: store.lastChange,
    backupDue: store.backupDue,
    today: today(),
    item: r.item,
    draft: draftOf(r),
  }, actions);
  document.title = `${r.page.title} — Iron Budget`;
}

function toTop() {
  content.scrollTop = 0;
  const target = route().page.id === 'add' ? document.getElementById('amount') : content;
  target.focus({ preventScroll: true });
}

// Переход со страницы ввода: «назад» в неё уже не вернёт
function go(page) {
  history.replaceState(null, '', `#${page}`);
}

// Выполняет действие и показывает итог или причину отказа.
// Второе касание, пока идёт первое, ничего не делает.
async function run(action) {
  if (view.busy) return;
  view.busy = true;
  const before = location.hash;
  try {
    view.message = (await action()) ?? null;
  } catch (e) {
    if (!(e instanceof DataError)) console.error(e);
    view.message = { text: `Не получилось: ${e instanceof DataError ? e.message : 'неизвестная ошибка'}. Ваши данные не изменились.` };
  } finally {
    view.busy = false;
  }
  render();
  if (location.hash !== before) toTop();
}

// Просим браузер не удалять данные при нехватке места
const askToKeep = () => { navigator.storage?.persist?.().catch(() => {}); };

const undoable = (text) => ({ text, action: 'Отменить', run: undo });

async function undo() {
  const entry = await store.undo();
  view.drafts = {};
  return {
    text: `Отменено: ${entry.label}`,
    action: 'Вернуть',
    run: async () => {
      await store.redo(entry);
      return undoable(entry.label);
    },
  };
}

async function change(label, edit, page, more = () => '') {
  await store.change(label, edit);
  askToKeep();
  view.drafts = {};
  go(page);
  return { ...undoable(label), text: `${label}${more()}` };
}

// Проверяет форму; ошибку показывает рядом с кнопкой, введённое остаётся
// part — вторая форма на той же странице (возврат долга, взнос на цель)
function save(build, commit, part) {
  return run(async () => {
    const r = route();
    const draft = part ? draftOf(r)[part] : draftOf(r);
    let item;
    try {
      item = build(draft, r.item);
      draft.error = '';
    } catch (e) {
      if (!(e instanceof FormError)) throw e;
      draft.error = e.message;
      return null;
    }
    return commit(item, r);
  });
}

function describe(o) {
  const name = store.data.categories.find((c) => c.id === o.categoryId)?.name;
  return `${name ?? 'перевод'}, ${o.amount ? formatMoney(o.amount, o.currency) : 'без суммы'}, ${dayLabel(o.date)}`;
}

// Правка из карточки платежей: остаёмся на той же странице
const planChange = (label, edit, more) => change(label, edit, route().page.id, more);

// Сразу после траты: что стало с лимитом категории
function limitNews(o) {
  const x = o.type === 'expense' && limits(store.data, inMonth(store.data, monthOf(o.date))).find((l) => l.category.id === o.categoryId);
  if (!x || limitState(x) === 'ok') return '';
  return x.left < 0 ? `. ⚠ Лимит превышен на ${formatMoney(-x.left)}` : `. ⚠ До лимита ${formatMoney(x.left)}`;
}

const newId = () => crypto.randomUUID();
const find = (list, id) => store.data[list].find((x) => x.id === id);

const actions = {
  onUpdate: () => location.reload(),
  // Ссылка из «Обзора» сама откроет «Операции», там фильтр уже применится
  onFilter(filter) {
    view.filter = { ...noFilter(), ...filter };
    if (route().page.id === 'operations') render();
  },
  onMonth(month) {
    view.month = month;
    render();
  },

  onDraftType(focusId) {
    draftOf(route()).categoryId = '';
    render();
    document.getElementById(focusId).focus({ preventScroll: true });
  },
  onSaveOperation: () => save(
    (draft, id) => buildOperation(store.data, draft, find('operations', id), newId()),
    (o, r) => {
      view.month = monthOf(o.date);
      if (r.page.id === 'add') view.filter = noFilter(); // новая запись должна быть видна
      return change(`${r.page.id === 'add' ? 'Добавлено' : 'Изменено'}: ${describe(o)}`, put('operations', o), 'operations', () => limitNews(o));
    }),
  onDeleteOperation: () => run(() => {
    const o = find('operations', route().item);
    if (!o) throw new DataError('запись уже удалена');
    return change(`Удалено: ${describe(o)}`, remove('operations', o.id), 'operations');
  }),

  onSaveAccount: () => save(
    (draft, id) => buildAccount(store.data, draft, find('accounts', id), newId()),
    (a) => change(`Счёт «${a.name}» сохранён`, put('accounts', a), 'accounts')),
  onSaveCategory: () => save(
    (draft, id) => buildCategory(store.data, draft, find('categories', id), newId()),
    (c) => change(`Категория «${c.name}» сохранена`, put('categories', c), 'categories')),
  onSaveLimits: () => save(
    (draft) => buildLimits(store.data, draft),
    (byId) => change('Лимиты сохранены', putLimits(byId), 'budget')),
  onSuggestLimits() {
    const draft = draftOf(route());
    for (const [id, average] of averages(store.data, today()).byId) {
      if (id in draft.values) draft.values[id] = moneyInput(suggestLimit(average));
    }
    render();
  },
  // Поле, от которого зависят другие поля формы
  onDraftChange(focusId) {
    render();
    document.getElementById(focusId).focus({ preventScroll: true });
  },
  onSaveGoal: () => save(
    (draft, id) => buildGoal(store.data, draft, find('goals', id), newId()),
    (g) => change(`Цель «${g.name}» сохранена`, put('goals', g), 'goals')),
  onAddToGoal: (sign) => save(
    (draft, id) => ({ sum: positive(draft.amount), next: addToGoal(find('goals', id), sign * positive(draft.amount)) }),
    ({ sum, next }) => change(`«${next.name}»: ${sign > 0 ? 'отложено' : 'взято'} ${formatMoney(sum)}`, put('goals', next), 'goals'), 'add'),
  onSavePayment: () => save(
    (draft, id) => buildPayment(store.data, draft, find('payments', id), newId()),
    (p) => change(`Платёж «${p.name}» сохранён`, put('payments', p), 'goals')),
  onRecordPayment: (p) => run(() => {
    const { operation, edit } = recordPayment(p, today(), newId());
    return planChange(`Записано: ${p.name}, ${describe(operation)}`, edit, () => limitNews(operation));
  }),
  onSkipPayment: (p) => run(() => planChange(`Пропущено: ${p.name}, ${dayLabel(p.next)}`, skipPayment(p))),
  onSaveDebt: () => save(
    (draft, id) => buildDebt(draft, find('debts', id), newId()),
    (d) => change(`Долг «${d.name}» сохранён`, put('debts', d), 'goals')),
  onRepay: () => save(
    (draft, id) => buildRepay(store.data, draft, find('debts', id), newId(), newId()),
    ({ sum, debt, edit }) => change(`Возврат: ${debt.name}, ${formatMoney(sum)}`, edit, 'goals'), 'repay'),
  onRemoveRepay: (debt, part) => run(() => change(`Удалён возврат: ${debt.name}, ${formatMoney(part.amount)}`,
    put('debts', { ...debt, repaid: debt.repaid.filter((x) => x.id !== part.id) }), 'goals')),
  onPause: (p) => run(() => change(`Платёж «${p.name}» ${p.archived ? 'снова включён' : 'приостановлен'}`,
    put('payments', { ...p, archived: !p.archived }), 'goals')),
  onRemovePlan: (list, item) => run(() => change(`Удалено: «${item.name}»`, remove(list, item.id), 'goals')),

  onArchive: (list, item) => run(() => {
    if (!item.archived) keepOneAccount(list, item);
    const label = item.archived ? `«${item.name}» снова в выборе` : `«${item.name}»: скрыто из выбора`;
    return change(label, put(list, { ...item, archived: !item.archived }), list);
  }),
  onRemove: (list, item) => run(() => {
    keepOneAccount(list, item);
    return change(`Удалено: «${item.name}»`, remove(list, item.id), list);
  }),
  onUndo: () => run(undo),

  onFile: (file) => file && run(async () => {
    view.pending = null;
    view.pending = fromBackup(await file.text());
  }),
  onCancel: () => run(() => { view.pending = null; }),
  onImport: () => run(async () => {
    const next = view.pending;
    view.pending = null;
    await store.replace(next);
    askToKeep();
    view.filter = noFilter();
    view.drafts = {};
    return { text: `Загружено операций: ${next.operations.length}.` };
  }),
  onRestore: () => run(async () => {
    await store.restorePrevious();
    view.filter = noFilter();
    view.drafts = {};
    return { text: 'Прежние данные возвращены.' };
  }),
  onExport: () => run(async () => {
    const now = new Date();
    if (!(await saveFile(window, `iron-budget-${toDate(now)}.json`, toBackup(store.data, now)))) return null;
    await store.markBackup();
    return { text: 'Копия готова.' };
  }),
};

function keepOneAccount(list, item) {
  if (list === 'accounts' && !accountChoices(store.data).some((a) => a.id !== item.id)) {
    throw new DataError('нужен хотя бы один счёт');
  }
}

window.addEventListener('hashchange', () => {
  view.message = null;
  // Начатая новая операция остаётся, остальной незаконченный ввод сбрасывается
  const started = view.drafts['add/'];
  view.drafts = started && (started.amount || started.note) ? { 'add/': started } : {};
  render();
  toTop();
});

// Не перерисовываем под руками: ввод и клавиатура сбились бы
const refresh = () => {
  if (!DRAFTS[route().page.id] && document.activeElement?.id !== 'search') render();
};

// Данные изменились в другой вкладке
window.addEventListener('storage', (event) => {
  if (event.key === KEY) store.load().then(refresh);
});

const PROBLEMS = {
  broken: 'Сохранённые данные не читаются. Они отложены и не удалены. Загрузите резервную копию из файла.',
  unread: 'Хранилище устройства не ответило, поэтому данные не показаны. Они не удалены: закройте приложение и откройте снова.',
};
const problem = PROBLEMS[await store.load()];
if (problem) view.message = { text: problem };
render();
startViewportGuard(window);
startOffline(window, (state) => {
  if (state.supported === view.offline.supported && state.version === view.offline.version) return;
  view.offline = state;
  refresh();
});
