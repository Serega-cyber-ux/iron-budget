import { calm, pauseDates, markQuiet, pauseNow, sawPause } from './pause.js';
import { doubtKey, doubts } from './doubt.js';
import { BANK_KEY, HOME_KEY, homeHint, wantsBank } from './home.js';
import { buildSplit, emptyPart, isSplit } from './split.js';
import { buildWork, buyDraft } from './buy.js';
import { levelUp } from './steel.js';
import { parseReceipt, readReceipt } from './receipt.js';
import { demoStorage, inDemo, memoryIdb, setDemo } from './demo.js';
import { closeWeek } from './week.js';
import { routeFromHash } from './sections.js';
import { PINNED, renderSaveBar, renderMessage, renderNav } from './shell.js';
import { renderSection } from './views.js';
import { restart, startOffline } from './offline.js';
import { screenInfo, startKeyboardWatch, startViewportGuard } from './viewport.js';
import { createStore, idbStorage, KEY } from './store.js';
import { DataError, readBackup, toBackup } from './data.js';
import { difference, merge } from './merge.js';
import { DEFAULTS, TEMPLATE, THEME, WISH, arrange, arranged, mainAccount, putSetting, setting, visible } from './settings.js';
import { analyzeStyle, applyLook, cleanOverrides, contrast, derivePalette, readThemeCode, systemDark, themeCode, tokens } from './look.js';
import { PALETTES, PRESETS } from './themes.js';
import { VERSION } from './version.js';
import { active, isOn, newcomer, sectionsOf, switched } from './features.js';
import { parseQuick, payWith } from './quick.js';
import { parseDebt } from './lend.js';
import { nameOfCurrency, parseExchange } from './exchange.js';
import { parseAsk, unclear } from './ask.js';
import { parseOffer, parseSeveral } from './offer.js';
import { peopleOf, personDraft, settle } from './person.js';
import { joinCategory } from './join.js';
import { sawRise } from './price.js';
import { buildTemplate, draftLike, templateDraft, templatesOf, useTemplate } from './templates.js';
import { arrangeItems } from './personal-view.js';
import { START_KEY, buildStart, nextStep, startDraft } from './start-view.js';
import { applyReview, bankAccount, closeGap, decode, readStatement, review } from './bank.js';
import { createCloud } from './cloud.js';
import { createMono } from './mono.js';
import { createRates, dailyDue, dailyRates, fillRates, rateFields, rateNote } from './rates.js';
import { createLock } from './lock.js';
import { buildLock, createLockScreen, lockDraft } from './lock-view.js';
import { MIN_PASSWORD, seal, unseal } from './sync.js';
import { saveFile } from './file.js';
import { buildTable, tableDraft } from './table.js';
import { createPush, serverAddress } from './push.js';
import { reminders } from './remind.js';
import { PLANS } from './sections.js';
import {
  buildCushion, buildPut, buildSave, buildWish, cushionDraft, fillPut, putDraft, removeMark, saveDraft, wishDraft, wishesOf,
} from './saving.js';
import { buildInvest, investDraft, pickCategory, putWorth } from './invest.js';
import { dayLabel, monthOf, toDate } from './dates.js';
import { calc, formatMoney, moneyInput } from './money.js';
import { categoryOf, isInvest, balance, months, noFilter } from './stats.js';
import { closeMonth } from './month-end.js';
import { savedMarks } from './saving.js';
import {
  addToGoal, closeEarly, buildDebt, buildGoal, buildLoan, buildPayment, buildRepay, removeDebt, debtDraft, goalDraft, repayOperation, paymentDraft, recordPayment, skipPayment,
} from './plans.js';
import { buildCheck, checkDraft } from './check.js';
import { budgetLimits, buildPlan, incomeOf, limitTotal, periodOf, planDraft, suggestFromIncome, withLimits } from './period.js';
import { allowance, averages, limitState, partial, suggestLimit } from './budget.js';
import {
  FormError, accountChoices, accountDraft, accountOf, autofill, buildAccount, buildAccountRate, buildCategory, buildLimits, buildOperation,
  buildRates, categoryDraft, limitsDraft, operationDraft, positive, put, putLimits, ratesDraft, remove,
} from './edit.js';

const SWIPE_KEY = 'iron-budget:swipe'; // про смахивание уже знают
const touch = window.matchMedia('(pointer: coarse)').matches;
const UPDATED_KEY = 'iron-budget:updated';
const FOLD_KEY = 'iron-budget:folded'; // «Итоги месяца» свёрнуты на этом устройстве
const content = document.getElementById('content');
const messageBox = document.getElementById('message');
const nav = document.getElementById('nav');
const saveBar = document.getElementById('save-bar');
const shell = document.getElementById('shell');
// В примере всё живёт в памяти: до настоящих записей, кода и подключений он не дотягивается
const demo = inDemo(window);
const local = demo ? demoStorage(toDate(new Date())) : safeLocalStorage();
const lock = createLock({ local });
// Замок откладывает запись на миг, и при закрытии она может не успеть. Поэтому он нужен,
// только когда открыта ещё одна вкладка: вкладки здороваются при запуске
let neighbours = false;
const channel = !demo && window.BroadcastChannel ? new BroadcastChannel('iron-budget') : null;
channel?.addEventListener('message', ({ data }) => {
  neighbours = true;
  if (data === 'hi') channel.postMessage('here');
});
channel?.postMessage('hi');
const store = createStore({ local, idb: demo ? memoryIdb() : idbStorage(window.indexedDB), locks: () => (neighbours ? navigator.locks : null) });
const push = createPush({ win: window, local, list: (settings, now) => (isOn(store.data, 'push') ? reminders(active(store.data), settings, now) : []) });
const mono = createMono({ win: window, local });
const live = createRates({ win: window });
const cloud = createCloud({ win: window, local, store: {
  get data() { return store.data; },
  get changes() { return store.changes; },
  async absorb(...args) {
    const before = store.undoCount;
    const changed = await store.absorb(...args);
    // Кнопка «Отменить» могла относиться к правке, которую уже не отменить
    if (changed && store.undoCount !== before) view.message = null;
    return changed;
  },
} });
const today = () => toDate(new Date());

function noCloud() {
  return { open: false, url: '', how: 'create', code: '', error: '', shown: false, wipe: false, check: null };
}
const wide = window.matchMedia('(min-width: 1200px)'); // «Обзор» в две колонки

function isFolded() {
  try { return Boolean(local.getItem(FOLD_KEY)); } catch { return false; }
}

const view = {
  folded: isFolded(),
  offline: { supported: true, version: null },
  month: monthOf(today()),
  chosen: null, // прошлый месяц, который человек сам открыл
  pending: null,
  message: null, // { text, action, run }
  filter: noFilter(), // поиск и фильтры в «Операциях»
  pick: null, // отмеченные записи, когда выбирают несколько
  bank: { plan: null, token: '', error: '', setup: null }, // просмотр выписки и подключение к банку
  quick: { text: '', error: '' }, // строка быстрого ввода
  drafts: {}, // незаконченный ввод по адресу страницы
  busy: false,
  lookTab: 'templates',
  lookMode: 'all', // какие шаблоны показывать
  lookAll: false, // раскрыты ли все темы
  opened: new Set(), // раскрытые части «Ещё»
  lookUndo: [], // шаги на странице оформления
  styleFound: '',
  themeForm: { name: '', code: '' },
  year: { at: '', what: 'expense', month: null }, // что открыто в статистике за год
  cloud: noCloud(), // форма автоматической синхронизации
  sync: { password: '', visible: false, pending: null }, // пароль живёт, пока приложение открыто
};
// То, что показываем: счета и категории в порядке, выбранном человеком
const shown = () => arranged(store.data);

function safeLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // хранилище понятно сообщит об ошибке при сохранении
  }
}

const OWN_ORDER = ['overview', 'nav']; // хранят ещё и скрытое
function usualIncome() {
  const income = incomeOf(store.data, today());
  return income ? moneyInput(income) : '';
}
const DRAFTS = {
  add: () => operationDraft(shown(), null, today()),
  edit: (id) => {
    const original = store.data.operations.find((o) => o.id === id);
    return original && operationDraft(store.data, original);
  },
  start: () => startDraft(store.data),
  limits: () => ({ ...limitsDraft(store.data), ...planDraft(store.data), income: usualIncome() }),
  goal: (id) => goalDraft(find('goals', id)),
  payment: (id) => paymentDraft(shown(), find('payments', id), today(), id === 'new-once' ? 'once' : undefined),
  person: (key) => personDraft(store.data, peopleOf(store.data).find((p) => p.key === key), today()),
  debt: (id) => debtDraft(find('debts', id), today(), shown()),
  account: (id) => ({ ...accountDraft(store.data.accounts.find((a) => a.id === id)), ...(id === 'new-invest' ? { kind: 'invest' } : {}) }),
  check: () => checkDraft(shown()),
  category: (id) => categoryDraft(store.data.categories.find((c) => c.id === id), id === 'new-income' ? 'income' : 'expense'),
  saving: () => saveDraft(store.data, today()),
  put: () => putDraft(store.data, today()),
  cushion: () => cushionDraft(store.data),
  invest: () => investDraft(store.data),
  buy: () => buyDraft(store.data, today()),
  wish: (id) => wishDraft(wishesOf(store.data).find((w) => w.id === id)),
  template: (item) => templateDraft(shown(), item, today()),
  table: () => tableDraft(view.month, today()),
  rates: () => ratesDraft(store.data),
  look: () => setting(store.data, 'look'),
  lock: lockDraft,
  push: () => ({ url: '', submit: 'Подключить', ...push.settings }),
  ...Object.fromEntries(['accounts', 'expense', 'income', 'templates', 'overview', 'nav', 'plans'].map((what) => [`order-${what}`, () => orderDraft(what)])),
};

// У карточек раздела «Планы» отметка — это сама функция
const plansOff = () => setting(store.data, 'features').off.filter((id) => PLANS.includes(id));
function orderDraft(what, saved = OWN_ORDER.includes(what) ? setting(store.data, what) : { order: setting(store.data, 'order')[what], hidden: what === 'plans' ? plansOff() : [] }) {
  return { order: arrange(arrangeItems(store.data, what), saved.order).map((x) => x.id), hidden: [...saved.hidden] };
}

const route = () => routeFromHash(location.hash);
const draftKey = ({ page, item }) => `${page.id}/${item}`;
let nextDraft = null;
// Заготовку для следующей страницы берём сразу: иначе форма на миг показалась бы пустой
const draftOf = (r) => (DRAFTS[r.page.id] ? (view.drafts[draftKey(r)] ??= nextDraft?.[draftKey(r)] ?? DRAFTS[r.page.id](r.item)) : null);

// На странице оформления сразу виден черновик, на остальных — сохранённое
function dress() {
  const r = route();
  applyLook(window, r.page.id === 'look' ? draftOf(r) : setting(store.data, 'look'));
}

// Появление — только при переходе. Если экран перерисовался посреди появления, оно продолжается с того же места.
let place = null;
let entered = 0;
let enterKind = '';
function entrance(r) {
  const now = performance.now();
  const next = { key: `${location.hash} ${view.month}`, id: r.page.id, deep: Boolean(r.page.back) };
  if (place?.key !== next.key) {
    enterKind = !place || place.id === next.id || place.deep === next.deep ? 'rise' : next.deep ? 'forward' : 'back-in';
    entered = now;
    place = next;
  }
  const since = now - entered;
  document.documentElement.style.setProperty('--since', `${-Math.round(since)}ms`);
  return since < 1200 ? `enter ${enterKind}` : '';
}

let lastSaved = null; // только что записанная операция коротко подсвечивается
function highlight() {
  if (!lastSaved) return;
  content.querySelector(`[data-op="${CSS.escape(lastSaved)}"]`)?.classList.add('fresh');
  if (route().page.id === 'operations') lastSaved = null;
}

// Поля курса на открытой странице заполняем сегодняшним курсом
function liveRates() {
  const r = route();
  const draft = draftOf(r);
  const fields = rateFields(store.data, r.page.id, draft);
  if (!fields.length) return;
  const changed = fillRates(draft, fields, live.rates);
  const note = document.getElementById('rate-note');
  if (note) note.textContent = rateNote(live);
  // Меняем только сами поля: перерисовка сбила бы клавиатуру
  for (const name of changed) {
    const input = document.getElementById(name);
    if (input) input.value = draft[name];
  }
  if (live.due) live.load().then(liveRates);
}

function render() {
  dress();
  if (lockScreen.asking) return; // под экраном с кодом ничего не рисуем
  const r = route();
  const sections = sectionsOf(store.data);
  const page = sections.find((s) => s.id === r.page.id) ?? r.page;
  renderNav(document, nav, r.tab, visible(sections, setting(store.data, 'nav')));
  renderMessage(document, messageBox, view.message, () => run(view.message.run), () => view.message.onMore());
  renderSection(document, content, page, {
    ...view,
    enter: entrance(r),
    dark: systemDark(window),
    screen: () => screenInfo(window),
    hour: new Date().getHours(),
    data: shown(),
    lock,
    push,
    fresh: store.fresh,
    demo,
    swipeHint: touch && !seen(SWIPE_KEY),
    home: seen(HOME_KEY) ? null : homeHint(window),
    bankOffer: !mono.on && !seen(BANK_KEY) && wantsBank(store.data, today()),
    folded: view.folded,
    wide: wide.matches,
    mono,
    live,
    cloud,
    cloudForm: view.cloud,
    previous: store.previous,
    lastChange: store.lastChange,
    backupDue: store.backupDue,
    lastBackup: store.lastBackup,
    today: today(),
    item: r.item,
    draft: draftOf(r),
  }, actions);
  renderSaveBar(document, saveBar, Boolean(document.getElementById(PINNED)));
  highlight();
  liveRates();
  document.title = `${page.title} — Iron Budget`;
}

function toTop() {
  content.scrollTop = 0;
  const r = route();
  // После быстрого ввода сумма уже есть: клавиатура закрыла бы форму, которую нужно проверить
  const draft = r.page.id === 'add' ? draftOf(r) : null;
  const ready = draft && (draft.from || draft.hint) && draft.amount;
  const empty = draft && (!ready ? 'amount' : draft.currency !== 'UAH' && !draft.base ? 'base' : '');
  const target = (empty && document.getElementById(empty)) || content;
  target.focus({ preventScroll: true });
}

// Начали исправлять — красная подпись больше не нужна. Ошибка под полем гаснет от правки этого поля
function calmError({ target }) {
  const box = target.closest('form, section');
  if (!box) return;
  const draft = draftOf(route());
  const owners = [draft, draft?.add, draft?.repay, draft?.limits, draft?.work, view.quick, view.themeForm, view.bank, view.bank.setup, view.cloud].filter(Boolean);
  for (const note of box.querySelectorAll('.error[role="alert"]')) {
    const place = note.id.endsWith('-error') ? note.id.slice(0, -'-error'.length) : '';
    if (place && ![target.id, target.name].includes(place)) continue;
    for (const owner of owners) {
      for (const key of ['error', 'hintError', 'codeError']) if (owner[key] && owner[key] === note.textContent) { owner[key] = ''; note.remove(); }
    }
  }
}
for (const type of ['input', 'change']) content.addEventListener(type, calmError);

// Ошибка могла остаться за краем экрана: показываем её вместе с полем
function showProblem() {
  const r = route();
  document.getElementById('doubt')?.scrollIntoView({ block: 'center' });
  const at = document.getElementById(PINNED) && draftOf(r)?.error && draftOf(r).errorAt;
  if (!at) return;
  const field = document.getElementById(at);
  if (field?.matches('input[type="text"]')) field.focus({ preventScroll: true });
  document.getElementById(`${at}-error`)?.scrollIntoView({ block: 'center' });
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
  const { data } = store;
  try {
    view.message = (await action()) ?? null;
  } catch (e) {
    if (!(e instanceof DataError)) console.error(e);
    view.message = { text: `Не получилось: ${e instanceof DataError ? e.message : 'неизвестная ошибка'}. Ваши данные не изменились.` };
  } finally {
    view.busy = false;
  }
  // Удалили последнюю запись месяца — не оставляем человека в пустом 2030 году
  if (store.data !== data && !months({ operations: [...store.data.operations, ...savedMarks(store.data)] }, today()).includes(view.month)) {
    view.month = monthOf(today());
    view.chosen = null;
  }
  render();
  if (location.hash !== before) toTop();
  else showProblem();
  if (store.data !== data) {
    trusted = true;
    updateReminders();
  }
}

// Если данные не прочитались, список напоминаний на сервере не трогаем: пустой стёр бы его
let trusted = false;
function updateReminders() {
  if (trusted && !demo) push.sync().catch(() => {}); // причина сохранится и видна в «Уведомлениях»
}

// Просим браузер не удалять данные при нехватке места
const askToKeep = () => { navigator.storage?.persist?.().catch(() => {}); };

const undoable = (text) => ({ text, action: 'Отменить', run: undo });

// Начатое на странице оформления остаётся, если отмена касалась другого
async function keepingLook(edit) {
  const before = JSON.stringify(setting(store.data, 'look'));
  const result = await edit();
  const started = view.drafts['look/'];
  const same = before === JSON.stringify(setting(store.data, 'look'));
  view.drafts = started && same ? { 'look/': started } : {};
  if (route().page.id !== 'add') view.quick = { text: '', error: '' };
  return result;
}

async function undo() {
  const entry = await keepingLook(() => store.undo());
  return {
    text: `Отменено: ${entry.label}`,
    action: 'Вернуть',
    run: async () => {
      await keepingLook(() => store.redo(entry));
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
const HOME = { edit: 'operations', account: 'accounts', check: 'accounts', category: 'categories', goal: 'goals', payment: 'payments', debt: 'debts', template: 'settings', wish: 'settings' };
// Открытую запись успели удалить: сохранение не должно её воскресить
const gone = ({ page, item }) => Boolean(HOME[page.id] && item) && !/^(new(-|$)|like-|from-)/.test(item) && !find(HOME[page.id], item);

function save(build, commit, part) {
  return run(async () => {
    const r = route();
    const draft = part ? draftOf(r)[part] : draftOf(r);
    let item;
    try {
      if (gone(r)) throw new FormError('Эту запись уже удалили в другой вкладке или на другом устройстве.');
      item = build(draft, r.item);
      Object.assign(draft, { error: '', errorAt: '' });
    } catch (e) {
      if (!(e instanceof FormError)) throw e;
      Object.assign(draft, { error: e.message, errorAt: e.at });
      return null;
    }
    return commit(item, r);
  });
}

function describe(o) {
  const name = store.data.categories.find((c) => c.id === categoryOf(o))?.name;
  return `${o.debt ? 'долг' : o.refund ? `возврат «${name}»` : name ?? 'перевод'}, ${o.amount ? formatMoney(o.amount, o.currency) : 'без суммы'}, ${dayLabel(o.date)}`;
}

// Правка из карточки платежей: остаёмся на той же странице
const planChange = (label, edit, more) => change(label, edit, route().page.id, more);

// Сразу после траты: что стало с лимитом категории
function limitNews(o) {
  const x = isOn(store.data, 'budget') && o.type === 'expense' && !o.debt && [
    ...budgetLimits(store.data, periodOf(store.data, o.date)).filter((l) => l.category.id === o.categoryId),
    ...[limitTotal(store.data, periodOf(store.data, o.date))].filter((l) => l?.whole),
  ].find((l) => limitState(l) !== 'ok');
  if (!x) return '';
  return x.left < 0 ? `. ⚠ Лимит превышен на ${formatMoney(-x.left)}` : `. ⚠ До лимита ${formatMoney(x.left)}`;
}

// И главное — сколько ещё можно сегодня
function todayNews(o) {
  if (!isOn(store.data, 'budget') || o.type !== 'expense' || o.debt || o.date > today() || o.date < periodOf(store.data, today()).from) return '';
  const a = allowance(store.data, today());
  if (!a) return '';
  const some = partial(store.data, today());
  if (some && !some.limited.has(o.categoryId)) return '. Категория без лимита, в сумму на день не входит';
  return `. ${a.today < 0 ? 'Сегодня сверх нормы' : 'Сегодня ещё можно'} ${formatMoney(Math.abs(a.today))}${some ? ` (${some.words})` : ''}`;
}
const news = (o) => limitNews(o) + todayNews(o) + steelNews(o);
function steelNews(o) {
  if (!isOn(store.data, 'steel')) return '';
  const level = levelUp(remove('operations', o.id)(store.data), store.data, today());
  return level ? `. Новый уровень закалки: «${level}»!` : '';
}

// Подсказки, закрытые на этом устройстве
const seen = (key) => { try { return Boolean(local.getItem(key)); } catch { return false; } };
const close = (key) => { try { local.setItem(key, '1'); } catch { /* покажется ещё раз */ } render(); };

// Загруженная копия не должна сразу смешаться с тем, что на сервере
function pauseCloud() {
  if (!cloud.on) return '';
  const { code } = cloud;
  cloud.off();
  view.cloud = { ...noCloud(), open: true, how: 'join', code };
  return ' Автоматическая синхронизация выключена, чтобы загруженное не смешалось с другими устройствами. Включить её снова можно в «Синхронизации», код уже вписан.';
}

// Синхронизация идёт, только пока приложение открыто
async function syncCloud(force = false) {
  if (document.visibilityState !== 'visible' || !trusted || !cloud.on || !isOn(store.data, 'sync')) return;
  if (!force && view.busy) return;
  const before = [cloud.error, cloud.at].join();
  if (await cloud.step(force)) {
    updateReminders();
    refresh();
  } else if (route().id === 'sync' && [cloud.error, cloud.at].join() !== before) refresh();
}

const noBank = () => ({ plan: null, token: '', error: '', setup: null });
const monoSetup = () => ({
  map: Object.fromEntries(mono.accounts.map((a, i, all) => [a.id, a.to || (all.findIndex((x) => x.currency === a.currency) === i ? bankAccount(store.data, a.currency) ?? '' : '')])),
  since: 'today', error: '',
});

// Полученное из банка: новое записываем сразу, похожее на ручные записи — спрашиваем
async function takeFromBank(items, { to }) {
  if (view.busy || !trusted) throw new DataError('приложение было занято, повторю через минуту');
  if (!store.data.accounts.some((a) => a.id === to)) throw new DataError('счёт для этой карты удалён, выберите другой в «Изменить карты»');
  const { rows } = review(shown(), store.changes, items, to);
  const fresh = rows.filter((r) => r.status === 'new');
  const twins = rows.filter((r) => r.status === 'twin').map((r) => ({ ...r.item, to }));
  if (twins.length) {
    const old = mono.ask;
    mono.keepAsking([...old, ...twins.filter((x) => !old.some((y) => y.id === x.id))]);
  }
  // Пока ответа нет, та же операция не должна прийти второй раз как новая
  const asked = new Set(mono.ask.map((x) => x.id));
  const add = fresh.filter((r) => !asked.has(r.operation.id));
  if (!add.length) return;
  view.busy = true;
  try {
    const label = `Из monobank добавлено операций: ${add.length}`;
    await store.change(label, (data) => applyReview(data, { rows: add.filter((r) => !data.operations.some((o) => o.id === r.operation.id)) }));
    // Прежняя кнопка «Отменить» относилась бы уже не к той правке
    view.message = undoable(label);
    renderMessage(document, messageBox, view.message, () => run(view.message.run));
  } finally {
    view.busy = false;
  }
  updateReminders();
}

// Банк спрашиваем, только пока приложение открыто
// Сохранённый курс — раз в день сегодняшний. Начатую форму не перерисовываем
async function askRates() {
  if (document.visibilityState !== 'visible' || !trusted || view.busy || !navigator.onLine || !dailyDue(store.data, today())) return;
  if (live.due) await live.load();
  if (live.state !== 'ok') return;
  if (await store.quiet(dailyRates(live.rates, today())).catch(() => false)) refresh();
}

async function askBank() {
  if (document.visibilityState !== 'visible' || !trusted || view.busy || !mono.on || !isOn(store.data, 'bank')) return;
  const before = mono.error;
  if (await mono.step(takeFromBank) || mono.error !== before) refresh();
}

// Сверяет загруженное с записями и показывает перед сохранением
function showBank(items, currency, accountId = bankAccount(store.data, currency)) {
  if (!accountId) throw new DataError(`нет счёта в валюте ${currency}. Создайте его в «Ещё» → «Счета»`);
  view.bank = { ...noBank(), items, currency, accountId, fix: false, plan: review(shown(), store.changes, items, accountId) };
}

// Заполненная форма новой операции
function openAdd(draft) {
  view.drafts['add/'] = draft;
  if (route().page.id !== 'add') {
    draft.fresh = true;
    location.hash = 'add'; // дальше — как при обычном переходе
    return;
  }
  view.message = null;
  render();
  toTop();
}

// Долг из строки «дал в долг Саше 500»: форма долга или возврата, уже заполненная
let nextFocus = ''; // куда поставить курсор на следующей странице
function openDebt({ debt, draft }) {
  const key = `debt/${debt?.id ?? 'new'}`;
  nextDraft = { [key]: draft };
  view.quick = { text: '', error: '' };
  location.hash = `debt/${encodeURIComponent(debt?.id ?? 'new')}`;
}

// Ответ на вопрос или запись из нескольких частей — тут же, под строкой
function showOffer(offer) {
  view.message = null;
  view.quick = { text: view.quick.text, error: '', offer };
  document.activeElement?.blur(); // клавиатура закрыла бы кнопки
  render();
  document.getElementById('offer')?.scrollIntoView({ block: 'nearest' });
}

// «Купил 50 долларов»: форма обмена, а если счёта в валюте ещё нет — предлагаем его завести
function openExchange({ draft, need: currency }) {
  if (draft) return openAdd(draft);
  view.message = {
    text: `Это обмен, а не трата: деньги остаются вашими. Чтобы записать, нужен счёт, где лежат ${nameOfCurrency(currency)}.`,
    action: 'Добавить счёт',
    run: () => {
      const title = nameOfCurrency(currency);
      nextDraft = { 'account/new': { ...accountDraft(), name: title[0].toUpperCase() + title.slice(1), currency } };
      location.hash = 'account/new';
      return null;
    },
  };
  return render();
}

function ready(draft) {
  autofill(store.data, draft);
  return draft.sure && (draft.currency === 'UAH' || Boolean(draft.base)) && !doubts(store.data, buildOperation(store.data, draft, null, newId()), null, today()).length;
}

// Строка понята полностью: записываем сразу и остаёмся на месте, начатая форма не теряется
const editButton = (o) => ({ more: 'Изменить', onMore: () => { location.hash = `edit/${o.id}`; } });

// main — счёт, которым чаще платят: только что выбрали
async function saveQuick(draft, main = null) {
  const o = buildOperation(store.data, draft, null, newId());
  const name = (list, id) => find(list, id).name;
  await store.change(`Добавлено: ${describe(o)}`, (data) => put('operations', o)(main ? putSetting('main', { accountId: main })(data) : data));
  askToKeep();
  lastSaved = o.id;
  view.quick = { text: '', error: '' };
  view.filter = noFilter();
  return {
    ...undoable(`Записано: ${o.refund ? 'возврат ' : ''}${formatMoney(o.amount, o.currency)}, ${name('categories', categoryOf(o))}, ${name('accounts', o.accountId)}, ${dayLabel(o.date)}${news(o)}${main ? `. Основной счёт — «${name('accounts', main)}», поменять можно в «Счетах»` : ''}`),
    ...editButton(o),
  };
}

// Новая запись должна быть видна в «Операциях». «Обзор» остаётся на месяце, который выбрал человек
function showMonth(operation) {
  view.chosen = null;
  if (route().page.id !== 'overview') view.month = monthOf(operation.date);
}

const newId = () => crypto.randomUUID();
const find = (list, id) => store.data[list].find((x) => x.id === id);

const actions = {
  onUpdate() {
    document.getElementById('updating').removeAttribute('hidden');
    try { sessionStorage.setItem(UPDATED_KEY, VERSION); } catch { /* просто не скажем, что обновилось */ }
    // Сначала показываем экран обновления, потом перезапускаем
    requestAnimationFrame(() => setTimeout(() => restart(window), 50));
  },
  // Ссылка из «Обзора» сама откроет «Операции», там фильтр уже применится
  onFilter(filter) {
    view.filter = { ...noFilter(), ...filter };
    if (route().page.id === 'operations') render();
  },
  onYear(patch) {
    Object.assign(view.year, patch);
    render();
  },
  onFold(folded) {
    view.folded = folded;
    try { if (folded) local.setItem(FOLD_KEY, '1'); else local.removeItem(FOLD_KEY); } catch { /* до перезапуска запомнится и так */ }
  },
  onYearMonth: (month) => { view.year.month = month; },
  onMonth(month) {
    view.month = month;
    view.chosen = month === monthOf(today()) ? null : month;
    render();
  },

  // Перерыв в записях: карточка исчезает, когда вопрос решён, а не когда на неё нажали
  onPauseAdd: (pause) => run(async () => {
    openAdd({ ...operationDraft(shown(), null, today()), pause: true, date: pause.from, hint: `Дни без записей: ${pauseDates(pause)}. Проверьте дату.` });
    return null;
  }),
  onPauseCheck: () => run(async () => {
    const list = accountChoices(shown()).filter((a) => !isInvest(a));
    const used = list.find((a) => a.id === store.data.operations.at(-1)?.accountId) ?? list[0];
    location.hash = used ? `check/${encodeURIComponent(used.id)}` : 'accounts';
    return null;
  }),
  onPauseCalm: (pause) => run(() => planChange(`${pauseDates(pause)}: трат не было`, calm(pause, today()))),
  onQuietDay: () => run(() => planChange('Сегодня без трат', markQuiet(today()))),
  onPauseHide: () => run(() => planChange('Вопрос о перерыве скрыт', sawPause(today()))),
  onMonthClose: () => run(() => planChange('Итог месяца закрыт', closeMonth(today()))),
  onMonthOpen(month) {
    view.month = month;
    view.chosen = month;
    location.hash = 'reports';
  },
  onWeekClose: () => run(() => planChange('Итог недели закрыт', closeWeek(today()))),

  // Разбирает строку и открывает заполненную форму
  onQuick() {
    // «Готово» на клавиатуре в поле с именем — это «Записать», а не новый разбор строки
    if (view.quick.offer && ['offerName', 'offerTimes'].includes(document.activeElement?.id)) return actions.onOffer();
    const draft = parseQuick(shown(), view.quick.text, today());
    view.quick.error = draft ? '' : 'Напишите, на что и сколько, например: кофе 85.';
    if (!draft) {
      render();
      document.getElementById('quick').focus({ preventScroll: true });
      return;
    }
    const offer = parseAsk(shown(), view.quick.text, today()) ?? parseOffer(shown(), view.quick.text, today());
    if (offer) return showOffer(offer);
    const exchange = parseExchange(shown(), view.quick.text, today());
    if (exchange) return openExchange(exchange);
    const debt = parseDebt(shown(), view.quick.text, today());
    if (debt) return openDebt(debt);
    const puzzled = unclear(shown(), view.quick.text, today());
    if (puzzled) return showOffer(puzzled);
    const several = parseSeveral(shown(), view.quick.text, today());
    if (several) return showOffer(several);
    if (ready(draft)) return run(() => saveQuick(draft));
    // Строка понятна, но запись странная: вопрос виден сразу, а не после «Сохранить»
    if (draft.sure && (draft.currency === 'UAH' || Boolean(draft.base))) {
      const o = buildOperation(store.data, draft, null, newId());
      const list = doubts(store.data, o, null, today());
      if (list.length) {
        const here = route().page.id === 'add';
        nextFocus = here ? '' : 'doubt';
        openAdd({ ...draft, doubt: { key: doubtKey(o), list } });
        if (here) document.getElementById('doubt')?.scrollIntoView({ block: 'center' });
        return;
      }
    }
    const ask = payWith(shown(), view.quick.text, today());
    if (!ask.length) return openAdd(draft);
    view.quick.ask = ask;
    view.quick.offer = null;
    document.activeElement?.blur(); // клавиатура закрыла бы кнопки
    render();
    document.getElementById('pay-with').scrollIntoView({ block: 'nearest' });
  },
  onOffer: () => run(async () => {
    const { offer } = view.quick;
    if (offer.create) {
      nextDraft = { 'goal/new': { ...goalDraft(), ...offer.create } };
      view.quick = { text: '', error: '' };
      location.hash = 'goal/new';
      return null;
    }
    try {
      const { label, edit, operation } = offer.build(shown(), offer, newId);
      await store.change(label, edit);
      askToKeep();
      lastSaved = operation?.id ?? null;
      view.quick = { text: '', error: '' };
      view.filter = noFilter();
      return { ...undoable(label), text: `${label}${operation ? news(operation) : ''}` };
    } catch (e) {
      if (!(e instanceof FormError)) throw e;
      offer.error = e.message;
      return null;
    }
  }),
  // «Одной записью»: обычная форма, как раньше
  onOfferForm() {
    openAdd(parseQuick(shown(), view.quick.text, today()));
  },
  onOfferClose() {
    view.quick = { text: '', error: '' };
    render();
  },
  onOfferShow() {
    const { filter } = view.quick.offer;
    view.quick = { text: '', error: '' };
    view.filter = { ...noFilter(), ...filter };
    if (route().page.id === 'operations') return render();
    location.hash = 'operations';
    return undefined;
  },
  onRise: (x, update) => run(() => planChange(update ? `Платёж «${x.name}»: теперь ${formatMoney(x.now, x.currency)}` : `«${x.name}»: новая цена учтена`,
    (data) => sawRise(x)(update ? put('payments', { ...x.payment, amount: x.now })(data) : data))),
  // Ответ на «Чем платите чаще?»; null — открыть форму. Строку могли поправить, поэтому читаем её заново
  onPayWith(id) {
    view.quick.ask = null;
    if (!id) return openAdd(parseQuick(shown(), view.quick.text, today()) ?? operationDraft(shown(), null, today()));
    const draft = parseQuick(putSetting('main', { accountId: id })(shown()), view.quick.text, today());
    if (!draft) return actions.onQuick();
    return ready(draft) ? run(() => saveQuick(draft, id)) : openAdd(draft);
  },
  onStartDraw(focusId) {
    render();
    document.getElementById(focusId)?.focus({ preventScroll: true });
  },
  onStartBack() {
    const draft = draftOf(route());
    Object.assign(draft, draft.step ? { step: draft.step - 1, error: '' } : { stage: 'pick', error: '' });
    render();
    toTop();
  },
  onStartStage(stage) {
    Object.assign(draftOf(route()), { stage, error: '' });
    render();
    toTop();
  },
  onStartNext() {
    const draft = draftOf(route());
    try {
      const done = nextStep(store.data, draft);
      draft.error = '';
      if (done) {
        const edit = buildStart(store.data, draft, today());
        run(async () => ({ ...await change('Начальная настройка', edit, 'overview'), text: 'Готово. Начальная настройка сохранена.' }));
        return;
      }
    } catch (e) {
      if (!(e instanceof FormError)) throw e;
      draft.error = e.message;
      render();
      return;
    }
    render();
    toTop();
  },
  onDemo() {
    try { setDemo(window, true); } catch { view.message = { text: 'Пример не открылся: браузер запретил временное хранилище.' }; return render(); }
    go('overview');
    location.reload();
  },
  onVoice() {
    view.quick.voice = true;
    render();
    document.getElementById('quick').focus();
  },
  onReceipt: (file) => file && run(async () => {
    try {
      const { amount, date, dated } = parseReceipt(await readReceipt(window, file), today());
      const started = route().page.id === 'add' ? draftOf(route()) : operationDraft(shown(), null, today());
      openAdd({ ...started, type: 'expense', debt: undefined, currency: 'UAH', amount: moneyInput(amount), date, error: '',
        accountId: accountChoices(shown()).find((a) => a.id === started.accountId && a.currency === 'UAH' && !isInvest(a))?.id ?? accountChoices(shown()).find((a) => a.currency === 'UAH' && !isInvest(a))?.id ?? '',
        categoryId: started.type === 'expense' ? started.categoryId : '',
        hint: `Из чека: ${formatMoney(amount)}, ${dated ? dayLabel(date) : 'дату в коде не нашёл, поставил сегодня'}. Выберите категорию и сохраните.` });
      return null;
    } catch (e) {
      if (!(e instanceof FormError)) throw e;
      return { text: e.message };
    }
  }),
  onBuyRecord() {
    const { name, amount, categoryId } = draftOf(route());
    openAdd({ ...operationDraft(shown(), null, today()), type: 'expense', currency: 'UAH', accountId: accountChoices(shown()).find((a) => a.currency === 'UAH' && !isInvest(a) && a.id === mainAccount(store.data)?.id)?.id ?? accountChoices(shown()).find((a) => a.currency === 'UAH' && !isInvest(a))?.id ?? '',
      amount: moneyInput(calc(amount)), note: name.trim(), ...(categoryId ? { categoryId } : {}), hint: categoryId ? 'Проверьте и сохраните расход.' : 'Проверьте сумму, выберите категорию и сохраните расход.' });
  },
  onBuyWait: () => save(
    (draft) => ({ id: `${WISH}${newId()}`, value: buildWish({ name: draft.name, amount: draft.amount, wait: '30' }, null, today()) }),
    ({ id, value }) => change(`«${value.name}» — в списке желаний на 30 дней`, putSetting(id, value), 'goals')),
  onWork: () => save((draft) => buildWork(draft), (value) => change('Цена в днях работы настроена', putSetting('work', value), 'buy'), 'work'),
  onStartJoin() {
    view.cloud = { ...noCloud(), open: true, how: 'join' };
    location.hash = 'sync';
  },
  onStartSkip() {
    try { local.setItem(START_KEY, 'skip'); } catch { /* спросим ещё раз при следующем запуске */ }
    run(async () => {
      if (store.fresh) await store.quiet(newcomer);
      location.hash = 'overview';
      return null;
    });
  },
  onRepeat(operation) {
    openAdd({ ...draftLike(shown(), operation, today()), again: true, hint: 'Копия записи с сегодняшней датой. Проверьте и сохраните.' });
  },
  onTemplate(template) {
    const { operation, draft } = useTemplate(shown(), template, today(), newId());
    if (draft) return openAdd(draft);
    return run(async () => {
      const started = view.drafts['add/'];
      showMonth(operation);
      view.filter = noFilter();
      lastSaved = operation.id;
      const like = (o) => ['type', 'date', 'amount', 'currency', 'accountId', 'toAccountId', 'categoryId', 'note'].every((k) => o[k] === operation[k]);
      const times = store.data.operations.filter(like).length + 1;
      const label = `Добавлено: ${template.name}, ${describe(operation)}`;
      const message = await change(label, put('operations', operation), route().page.id, () => news(operation));
      if (times > 1) message.text = `⚠ ${times}-й раз за сегодня. ${message.text}`; // нажали нечаянно или правда второй кофе
      if (started) view.drafts['add/'] = started; // начатая запись ни при чём
      return message;
    });
  },
  onSaveTemplate: () => save(
    (draft, id) => {
      const original = templatesOf(store.data).find((t) => t.id === id);
      return { id: original?.id ?? `${TEMPLATE}${newId()}`, value: buildTemplate(store.data, draft, original, Date.now()) };
    },
    ({ id, value }) => change(`Шаблон «${value.name}» сохранён`, putSetting(id, value), 'templates')),
  onRemoveTemplate: (t) => run(() => change(`Удалён шаблон «${t.name}»`, remove('settings', t.id), 'templates')),
  onDraftType(focusId) {
    const draft = draftOf(route());
    draft.categoryId = '';
    if (draft.type === 'transfer') draft.currency = accountOf(store.data, draft.accountId)?.currency ?? 'UAH';
    recount(draft);
    render();
    document.getElementById(focusId).focus({ preventScroll: true });
  },
  // Валюта следует за счётом
  onDraftAccount() {
    const draft = draftOf(route());
    draft.currency = accountOf(store.data, draft.accountId).currency;
    recount(draft, true);
    actions.onDraftChange('accountId');
  },
  onDraftCurrency(focusId) {
    recount(draftOf(route()), true);
    actions.onDraftChange(focusId);
  },
  onHomeSeen: () => close(HOME_KEY),
  onBankOffer: () => close(BANK_KEY),
  // Пример со страницы «Что умеет строка»: ставим в строку, записывает человек
  onPhrase(line) {
    view.quick = { text: line, error: '' };
    location.hash = setting(store.data, 'overview').hidden.includes('quick') ? 'add' : 'overview';
    nextFocus = 'quick';
  },
  onExample(line) {
    view.quick = { text: line, error: '' };
    render();
    const input = document.getElementById('quick');
    input.focus();
    input.setSelectionRange(line.search(/\d/), line.length); // сумму сразу можно заменить
  },
  onMain: (id) => run(() => change(id ? `Основной счёт: «${find('accounts', id).name}»` : 'Основной счёт не выбран', putSetting('main', { accountId: id || null }), 'accounts')),
  onSplitAdd() {
    const draft = draftOf(route());
    draft.parts = [...(draft.parts ?? []), emptyPart()];
    render();
    document.getElementById(`part-${draft.parts.length - 1}`).focus({ preventScroll: true });
  },
  onSplitRemove(i) {
    const draft = draftOf(route());
    draft.parts = draft.parts.filter((_, n) => n !== i);
    render();
  },
  onFreshStart() {
    delete view.drafts['add/'];
    view.quick = { text: '', error: '' };
    render();
    toTop();
  },
  // yes — «Всё верно» в ответ на вопрос о странной сумме или дате
  // more — сразу открыть следующую форму с той же датой и счётом
  onSaveOperation: (yes = false, more = false) => save(
    (draft, id) => {
      if (!yes) draft.more = more;
      const original = find('operations', id);
      const o = buildOperation(store.data, draft, original, newId());
      const asked = yes && draft.doubt?.key === doubtKey(o);
      const list = asked ? [] : doubts(store.data, o, original, today(), draft.again);
      draft.doubt = list.length ? { key: doubtKey(o), list } : null;
      const parts = !original && isSplit(draft) ? buildSplit(store.data, draft, newId) : null;
      if (list.length) throw new FormError('', 'doubt');
      return { o, parts, next: draft.more };
    },
    async ({ o, parts, next }, r) => {
      showMonth(o);
      lastSaved = parts ? parts[0].id : o.id;
      if (r.page.id === 'add') {
        view.filter = noFilter(); // новая запись должна быть видна
        view.quick = { text: '', error: '' };
      }
      // Дописал траты после перерыва — вопрос о нём решён
      const settle = r.page.id === 'add' && view.drafts['add/']?.pause ? sawPause(today()) : (data) => data;
      const message = await change(`${r.page.id === 'add' ? 'Добавлено' : 'Изменено'}: ${parts ? `чек на части (${parts.length}), ${formatMoney(o.amount)}, ${dayLabel(o.date)}` : describe(o)}`,
        (data) => settle((parts ?? [o]).reduce((d, x) => put('operations', x)(d), data)), next ? 'add' : 'operations',
        () => (parts ? parts.map(limitNews).join('') + todayNews(o) : news(o)));
      if (next) {
        view.drafts['add/'] = { ...operationDraft(shown(), null, today()), date: o.date, type: o.type === 'income' ? 'income' : 'expense', accountId: o.accountId, currency: accountOf(store.data, o.accountId).currency };
        requestAnimationFrame(toTop);
      }
      return message;
    }),
  onPick(on) {
    view.pick = on ? new Set() : null;
    render();
  },
  onPickDelete: (list) => run(() => {
    view.pick = null;
    const ids = new Set(list.map((o) => o.id));
    return change(`Удалено записей: ${ids.size}`, (data) => ({ ...data, operations: data.operations.filter((o) => !ids.has(o.id)) }), 'operations');
  }),
  onPickCategory: (list, categoryId) => run(() => {
    view.pick = null;
    const ids = new Set(list.map((o) => o.id));
    return change(`Категория «${find('categories', categoryId).name}», записей: ${ids.size}`, (data) => ({ ...data, operations: data.operations.map((o) => (ids.has(o.id) ? { ...o, [o.refund ? 'refund' : 'categoryId']: categoryId } : o)) }), 'operations');
  }),
  onSwipe(id, side) {
    try { local.setItem(SWIPE_KEY, '1'); } catch { /* подскажем ещё раз */ }
    const o = find('operations', id);
    if (!o) return;
    if (side === 'delete') run(() => change(`Удалено: ${describe(o)}`, remove('operations', id), 'operations'));
    else if (o.debt) { view.message = { text: 'Запись о долге не повторяется. Новый долг добавьте в «Планах».' }; render(); }
    else if (o.refund) { view.message = { text: 'Возврат не повторяется. Новый запишите строкой, например «возврат куртка 1200».' }; render(); }
    else actions.onRepeat(o);
  },
  onDeleteOperation: () => run(() => {
    const o = find('operations', route().item);
    if (!o) throw new DataError('запись уже удалена');
    return change(`Удалено: ${describe(o)}`, remove('operations', o.id), 'operations');
  }),

  onSaveAccount: () => save(
    (draft, id) => {
      const account = buildAccount(store.data, draft, find('accounts', id), newId());
      return { account, rate: buildAccountRate(store.data, account, draft, today()) };
    },
    ({ account, rate }) => change(`Счёт «${account.name}» сохранён`, (data) => rate(put('accounts', account)(data)), 'accounts')),
  onSaveCategory: () => save(
    (draft, id) => buildCategory(store.data, draft, find('categories', id), newId()),
    (c) => change(`Категория «${c.name}» сохранена`, withLimits(put('categories', c), today()), 'categories')),
  onSaveLimits: () => save(
    (draft) => ({ byId: buildLimits(store.data, draft), plan: buildPlan(store.data, draft, today()) }),
    ({ byId, plan }) => change('Лимиты сохранены', withLimits((data) => (plan ? putSetting('budget', plan) : (x) => x)(putLimits(byId)(data)), today()), 'budget')),
  onSuggestIncome() {
    const draft = draftOf(route());
    const income = calc(draft.income);
    const s = income > 0 ? suggestFromIncome(store.data, income, today()) : null;
    Object.assign(draft, { hint: '', hintError: s ? '' : income > 0 ? 'Откладывать решили больше, чем приходит. Проверьте доход.' : 'Укажите доход числом, например 30000.' });
    if (s) {
      draft.total = moneyInput(s.total);
      for (const id of Object.keys(draft.values)) if (s.byId.has(id)) draft.values[id] = moneyInput(s.byId.get(id));
      draft.hint = `Всего на месяц — ${formatMoney(s.total)}: из дохода вычли ${formatMoney(s.aside)}, ${s.byPlan ? 'это ваш план откладывать' : 'десятую часть, чтобы отложить'}.${s.byId.size ? s.cut ? ' Категории — по обычным тратам, но урезаны: сейчас вы тратите больше.' : ' Категории — по вашим обычным тратам.' : ''} Поправьте, если нужно, и сохраните.`;
    }
    render();
  },
  onSuggestLimits() {
    const draft = draftOf(route());
    for (const [id, average] of averages(store.data, today()).byId) {
      if (id in draft.values) draft.values[id] = moneyInput(suggestLimit(average));
    }
    render();
  },
  // Поле, от которого зависят другие поля формы
  onDraftChange(focusId) {
    const draft = draftOf(route());
    if (draft && 'baseAuto' in draft) recount(draft);
    render();
    document.getElementById(focusId).focus({ preventScroll: true });
  },
  onSaveGoal: () => save(
    (draft, id) => buildGoal(store.data, draft, find('goals', id), newId()),
    (g) => change(`Цель «${g.name}» сохранена`, put('goals', g), 'goals')),
  onAddToGoal: (sign) => save(
    (draft, id) => ({ sum: positive(draft.amount), next: addToGoal(find('goals', id), sign * positive(draft.amount), today()) }),
    ({ sum, next }) => change(`«${next.name}»: ${sign > 0 ? 'отложено' : 'взято'} ${formatMoney(sum, next.currency)}`, put('goals', next), 'goals'), 'add'),
  onSavePayment: () => save(
    (draft, id) => buildPayment(store.data, draft, find('payments', id), newId()),
    (p) => change(`Платёж «${p.name}» сохранён`, put('payments', p), 'goals')),
  onRecordPayment: (p) => run(async () => {
    const { operation, edit } = recordPayment(p, today(), newId(), store.data);
    const message = await planChange(`Записано: ${p.name}, ${describe(operation)}`, edit, () => limitNews(operation));
    return { ...message, ...editButton(operation) }; // заплатить могли другую сумму
  }),
  onSkipPayment: (p) => run(() => planChange(`Пропущено: ${p.name}, ${dayLabel(p.next)}`, skipPayment(p))),
  onSaveDebt: () => save(
    (draft, id) => buildLoan(store.data, draft, buildDebt(draft, find('debts', id), newId()), newId(), draft.when ?? today()),
    ({ debt, edit }) => change(`Долг «${debt.name}» сохранён`, edit, 'goals')),
  onRemoveDebt: (debt, whole) => run(() => change(`Удалено: «${debt.name}»`, removeDebt(debt, whole), 'goals')),
  onRepay: () => save(
    (draft, id) => buildRepay(store.data, draft, find('debts', id), newId(), newId()),
    ({ sum, debt, edit }) => change(`Возврат: ${debt.name}, ${formatMoney(sum, debt.currency)}`, edit, 'goals'), 'repay'),
  onSettle: () => save(
    (draft, key) => {
      const person = peopleOf(store.data).find((p) => p.key === key);
      if (!person) throw new FormError('Эти долги уже закрыты.');
      return settle(store.data, person, draft, newId);
    },
    ({ label, edit }) => change(label, edit, 'goals')),
  onCloseEarly: (p) => run(() => {
    const { operation, edit } = closeEarly(p, today(), newId(), store.data);
    return change(`«${p.name}» закрыто: ${describe(operation)}`, edit, 'goals', () => limitNews(operation));
  }),
  onNotSmall: (r) => run(() => planChange(`«${r.name}» убрано из мелочи`, (data) => putSetting('small', { no: [...setting(data, 'small').no, r.key] })(data))),
  onSmallBack: () => run(() => planChange('Список мелочи снова полный', putSetting('small', { no: [] }))),
  onAskRepay(id) {
    draftOf(route()).repay.removing = id;
    render();
  },
  onRemoveRepay: (debt, part, whole) => run(() => {
    const operation = whole && repayOperation(store.data, debt, part);
    const without = put('debts', { ...debt, repaid: debt.repaid.filter((x) => x.id !== part.id) });
    return change(`Удалён возврат: ${debt.name}, ${formatMoney(part.amount, debt.currency)}`,
      (data) => (operation ? remove('operations', operation.id)(without(data)) : without(data)), 'goals');
  }),
  onAddRegular: (x) => run(() => planChange(`Платёж «${x.payment.name}» добавлен`, put('payments', { id: newId(), ...x.payment }))),
  onNotRegular: (x) => run(() => planChange(`«${x.payment.name}» больше не предлагаем`, putSetting('regular', { no: [...setting(store.data, 'regular').no, x.key] }))),
  onSaveCheck: () => save(
    (draft, id) => buildCheck(store.data, draft, find('accounts', id), newId(), today()),
    async ({ label, edit }) => {
      const paused = pauseNow(store.data, today());
      if (edit) return change(label, paused ? (data) => sawPause(today())(edit(data)) : edit, 'accounts');
      if (paused) await store.quiet(sawPause(today()));
      view.drafts = {};
      go('accounts');
      return { text: label };
    }),
  onPause: (p) => run(() => change(`Платёж «${p.name}» ${p.archived ? 'снова включён' : 'приостановлен'}`,
    put('payments', { ...p, archived: !p.archived }), 'goals')),
  onSaveSaving: () => save(
    (draft) => buildSave(store.data, draft, today()),
    (plan) => change('План откладывать сохранён', putSetting('save', plan), 'goals')),
  onPutHow(focusId) {
    fillPut(shown(), draftOf(route()), today());
    actions.onDraftChange(focusId);
    if (focusId === 'how-own') document.getElementById('put-amount').focus({ preventScroll: true });
  },
  onPut: () => save(
    (draft) => buildPut(store.data, draft, newId(), today()),
    ({ amount, currency, edit }) => change(`Отложено ${formatMoney(amount, currency)}`, edit, 'goals')),
  onRemoveMark: (mark) => run(() => change(`Удалена отметка: ${formatMoney(mark.amount, mark.currency)}, ${dayLabel(mark.date)}`, removeMark(mark), route().page.id === 'mark' ? 'operations' : 'saving')),
  // Порядок блоков и введённое на странице остаются как были
  onAsideWhole: (whole) => run(async () => {
    const label = whole ? 'В «Остатке» — вместе с отложенным' : 'В «Остатке» — только свободные';
    await store.change(label, putSetting('aside', { whole }));
    askToKeep();
    return undoable(label);
  }),
  onStopSaving: () => run(() => change('Больше не откладывать каждый месяц', remove('settings', 'save'), 'goals')),
  onInvestCategory(focusId) {
    pickCategory(store.data, draftOf(route()));
    actions.onDraftChange(focusId);
  },
  onSaveInvest: () => save(
    (draft) => buildInvest(store.data, draft, newId(), today()),
    ({ count, account, edit }) => change(`Перенесено во вложения операций: ${count}, счёт «${account.name}»`, edit, 'goals')),
  onWorth: (account) => run(() => {
    const draft = draftOf(route());
    draft.worthError = null;
    try {
      return change(`«${account.name}»: стоимость обновлена`, putWorth(account, draft.worth[account.id]), 'goals');
    } catch (e) {
      if (!(e instanceof FormError)) throw e;
      draft.worthError = { id: account.id, text: e.message };
      return null;
    }
  }),
  onSaveCushion: () => save(buildCushion, (plan) => change('Подушка безопасности сохранена', putSetting('cushion', plan), 'goals')),
  onStopCushion: () => run(() => change('Подушка безопасности убрана', remove('settings', 'cushion'), 'goals')),
  onSaveWish: () => save(
    (draft, id) => {
      const original = wishesOf(store.data).find((w) => w.id === id);
      return { id: original?.id ?? `${WISH}${newId()}`, value: buildWish(draft, original, today()) };
    },
    ({ id, value }) => change(`«${value.name}» сохранено`, putSetting(id, value), 'goals')),
  onWish: ({ id, ...wish }, state) => run(() => {
    const { at, ...value } = wish;
    return change(`«${wish.name}»: ${state === 'no' ? 'передумали' : 'снова в списке'}`, putSetting(id, state === 'open' ? { ...value, state } : { ...value, state, at: today() }), 'goals');
  }),
  onBuyWish: ({ id, ...wish }) => run(async () => {
    const message = await change(`«${wish.name}»: куплено`, putSetting(id, { ...wish, state: 'bought', at: today() }), 'goals');
    openAdd({ ...operationDraft(shown(), null, today()), type: 'expense', currency: 'UAH', accountId: accountChoices(shown()).find((a) => a.currency === 'UAH')?.id ?? '',
      amount: moneyInput(wish.amount), note: wish.name, hint: 'Проверьте сумму, выберите категорию и сохраните расход.' });
    return message;
  }),
  onWishGoal: (wish) => run(() => change(`Теперь это цель: «${wish.name}»`,
    (data) => remove('settings', wish.id)(put('goals', { id: newId(), name: wish.name, target: wish.amount, saved: 0, accountId: null, date: null })(data)), 'goals')),
  onRemovePlan: (list, item) => run(() => change(`Удалено: «${item.name}»`, remove(list, item.id), 'goals')),

  onJoinCategory: (category, draft) => run(() => {
    const target = find('categories', draft.joinTo);
    if (!target) {
      draft.joinError = 'Выберите, с какой категорией объединить.';
      return null;
    }
    return change(`«${category.name}» теперь в «${target.name}»`, (data) => joinCategory(data, category.id, target.id), 'categories');
  }),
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

  async onFeature(feature, on) {
    const label = `${feature.title}: ${on ? 'включено' : 'выключено'}`;
    await run(async () => {
      if (feature.id === 'lock' && lock.on) throw new DataError('сначала снимите код');
      await store.change(label, putSetting('features', switched(store.data, feature.id, on)));
      askToKeep();
      return undoable(label);
    });
    document.getElementById(`feature-${feature.id}`)?.focus({ preventScroll: true });
  },

  onSaveRates: () => save(
    (draft) => buildRates(store.data, draft, today()),
    (rates) => change('Курсы сохранены', putSetting('rates', rates), 'more')),

  // Пока двигают ползунок или выбирают цвет, видно сразу, но шаг ещё не записан
  onLookTry(patch) {
    const look = draftOf(route());
    applyLook(window, { ...look, overrides: { ...look.overrides, ...patch } });
  },
  onLook(patch, focusId) {
    actions.onTheme({ overrides: cleanOverrides({ ...draftOf(route()).overrides, ...patch }) }, focusId);
  },
  onTheme(patch, focusId) {
    const draft = draftOf(route());
    view.lookUndo = [...view.lookUndo, { ...draft }].slice(-30);
    Object.assign(draft, patch);
    render();
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  },
  onLookUndo() {
    const { name, ...step } = view.lookUndo.pop();
    Object.assign(draftOf(route()), step);
    render();
  },
  onLookAll() {
    view.lookAll = !view.lookAll;
    render();
    document.getElementById('all-themes').focus({ preventScroll: true });
  },
  onLookMode(focusId) {
    view.lookMode = focusId.slice('mode-'.length);
    render();
    document.getElementById(focusId).focus({ preventScroll: true });
  },
  onLookTab(id) {
    view.lookTab = id;
    const { scrollLeft } = document.getElementById('tabs');
    render();
    document.getElementById('tabs').scrollLeft = scrollLeft;
    const tab = document.getElementById(`tab-${id}`);
    tab.focus({ preventScroll: true });
    tab.scrollIntoView({ block: 'nearest', inline: 'center' });
  },
  onDescribe(description) {
    const { preset, overrides, found } = analyzeStyle(description);
    if (!found.length) {
      view.styleFound = 'Не нашлось понятных признаков. Назовите цвет, настроение (тёмный, светлый, неон, роскошь, стекло), шрифт или анимацию.';
      draftOf(route()).description = description;
      render();
      return;
    }
    view.styleFound = `Учтено: ${found.join(', ')}.`;
    actions.onTheme({ ...(preset ? { preset } : {}), overrides, description });
  },
  onDerive(dark) {
    const { accent } = tokens(draftOf(route()), systemDark(window));
    actions.onLook({ ...derivePalette(accent, dark), shadow: dark ? 'medium' : 'soft' });
  },
  onRandomLook() {
    const any = (list) => list[Math.floor(Math.random() * list.length)];
    const [preset, { t }] = any(Object.entries(PRESETS));
    const pairs = PALETTES.filter(([a]) => contrast(a, t.bg) >= 3);
    const [accent, accent2] = any(pairs);
    actions.onTheme({ preset, overrides: {
      ...(Math.random() < 0.6 ? { accent, accent2 } : {}),
      ...(Math.random() < 0.5 ? { bgFx: any(['glow', 'aurora', 'grid', 'dots', 'gradient']), bgAmt: 0.25 } : {}),
    } });
  },
  onSaveTheme: () => run(async () => {
    const name = view.themeForm.name.trim();
    view.themeForm.error = name ? '' : 'Укажите название темы.';
    if (!name) return null;
    const { name: _, description, ...look } = draftOf(route());
    await store.change(`Тема «${name}» сохранена`, putSetting(`${THEME}${newId()}`, { name, look }));
    view.themeForm.name = '';
    return undoable(`Тема «${name}» сохранена`);
  }),
  onRemoveTheme: (theme) => run(async () => {
    const label = `Удалена тема «${theme.name}»`;
    await store.change(label, remove('settings', theme.id));
    return undoable(label);
  }),
  onCopyTheme: () => run(async () => {
    const code = themeCode(draftOf(route()));
    try {
      await navigator.clipboard.writeText(code);
      return { text: 'Код темы скопирован.' };
    } catch {
      view.themeForm.code = code;
      return { text: 'Скопируйте код из поля ниже.' };
    }
  }),
  onPasteTheme() {
    const look = readThemeCode(view.themeForm.code);
    view.themeForm.codeError = look ? '' : 'Это не похоже на код темы.';
    if (look) view.themeForm.code = '';
    if (look) actions.onTheme(look);
    else render();
  },

  onMove(id, by) {
    const { order } = draftOf(route());
    const at = order.indexOf(id);
    [order[at], order[at + by]] = [order[at + by], order[at]];
    render();
    // На краю кнопка гаснет — тогда выделяем соседнюю
    const [first, second] = by < 0 ? ['up', 'down'] : ['down', 'up'];
    const same = document.getElementById(`${first}-${id}`);
    (same.disabled ? document.getElementById(`${second}-${id}`) : same).focus();
  },
  onDefaultOrder() {
    const r = route();
    view.drafts[draftKey(r)] = orderDraft(r.page.arrange, DEFAULTS[r.page.arrange] ?? { order: [], hidden: [] });
    render();
  },
  onSaveOrder: () => save(
    ({ order, hidden }) => ({ order, hidden }),
    (value, r) => {
      const what = r.page.arrange;
      if (what === 'plans') {
        const off = [...setting(store.data, 'features').off.filter((id) => !PLANS.includes(id)), ...value.hidden];
        return change('Карточки сохранены', (data) => putSetting('features', { off })(putSetting('order', { ...setting(data, 'order'), plans: value.order })(data)), value.hidden.length < PLANS.length ? 'goals' : 'more');
      }
      return change(`Сохранено: ${r.page.title.toLowerCase()}`, OWN_ORDER.includes(what)
        ? putSetting(what, value)
        : putSetting('order', { ...setting(store.data, 'order'), [what]: value.order }), r.page.back);
    }),

  onSaveLock: () => save(buildLock, async (settings) => {
    if (!crypto.subtle) throw new DataError('этот браузер не поддерживает код');
    try {
      await lock.set(settings);
    } catch {
      throw new DataError('на устройстве не удалось сохранить код');
    }
    view.drafts = {};
    go('more');
    return { text: 'Код включён.' };
  }),
  onRemoveLock: () => run(async () => {
    const draft = draftOf(route());
    const result = await lock.enter(draft.current);
    if (result !== 'ok') {
      draft.error = result === 'wait' ? `Слишком много попыток. Подождите ${lock.wait} с.` : 'Код не подошёл.';
      return null;
    }
    lock.remove();
    view.drafts = {};
    go('more');
    return { text: 'Код выключен.' };
  }),
  onWholeMonth: () => run(() => planChange('Месяц считается целиком', (data) => putSetting('budget', { ...setting(data, 'budget'), start: null })(data))),
  onLockAfter(focusId) {
    lock.setAfter(document.getElementById(focusId).value);
  },

  onPushSetting(focusId) {
    const { url, submit, error, ...settings } = draftOf(route());
    push.save(settings);
    updateReminders();
    if (focusId) actions.onDraftChange(focusId);
  },
  onPushOn: () => save(
    (draft) => serverAddress(draft.url),
    async (url) => {
      if (!trusted) throw new DataError('сначала загрузите данные');
      await push.connect(url);
      return { text: 'Уведомления включены.', action: 'Проверить', run: testPush };
    }),
  onPushTest: () => run(testPush),
  onPushStatus: () => run(async () => ({ text: await push.status() })),
  onPushOff: () => run(async () => {
    await push.disconnect();
    return { text: 'Уведомления отключены.' };
  }),

  onSyncVisible() {
    view.sync.visible = !view.sync.visible;
    render();
  },
  onCloudOpen: () => run(() => { view.cloud.open = true; }),
  onCloudDraw: () => render(),
  onCloudShow: () => run(() => { view.cloud.shown = !view.cloud.shown; }),
  onCloudCopy: () => run(async () => {
    try {
      await navigator.clipboard.writeText(cloud.code);
    } catch {
      throw new DataError('скопировать не вышло, перепишите код вручную');
    }
    return { text: 'Код скопирован.' };
  }),
  onCloudStart: () => run(async () => {
    const f = view.cloud;
    f.error = '';
    try {
      // Пустому устройству сравнивать нечего, остальным сначала показываем, что изменится
      if (f.how === 'join' && !f.check && !store.fresh) {
        const next = store.preview(await cloud.look(f.url, f.code));
        f.check = { ...difference(store.data, next), before: balance(store.data), after: balance(next) };
        return null;
      }
      await (f.how === 'join' ? cloud.join(f.url, f.code) : cloud.create(f.url));
    } catch (e) {
      if (!(e instanceof FormError)) throw e;
      f.error = e.message;
      return null;
    }
    view.cloud = { ...noCloud(), shown: f.how !== 'join' };
    if (f.how === 'join') { view.filter = noFilter(); view.drafts = {}; }
    return { text: f.how === 'join' ? 'Данные объединены, дальше всё само.' : 'Синхронизация включена. Введите код на другом устройстве.' };
  }),
  onCloudCancel: () => run(() => { view.cloud.check = null; }),
  onCloudNow: () => run(() => {
    setTimeout(() => syncCloud(true));
    return { text: 'Сверяю.' };
  }),
  onCloudOff: () => run(() => {
    cloud.off();
    view.cloud = noCloud();
    return { text: 'Синхронизация на этом устройстве отключена. Записи остались.' };
  }),
  onCloudWipe: () => run(async () => {
    if (!view.cloud.wipe) { view.cloud.wipe = true; return null; }
    await cloud.wipe();
    view.cloud = noCloud();
    return { text: 'Данные с сервера удалены, на устройстве всё осталось.' };
  }),
  onSyncFile: (file) => file && run(async () => {
    checkPassword();
    const theirs = await unseal(await file.text(), view.sync.password);
    const mine = { data: store.data, changes: store.changes };
    const count = difference(store.data, merge(mine, theirs).data);
    if (!count.added && !count.changed && !count.removed) return { text: 'Новых записей в файле нет.' };
    view.sync.pending = { theirs, count };
    return null;
  }),
  onSyncCancel: () => run(() => { view.sync.pending = null; }),
  onSyncMerge: () => run(async () => {
    const { theirs } = view.sync.pending;
    view.sync.pending = null;
    await store.combine(theirs);
    askToKeep();
    view.filter = noFilter();
    view.drafts = {};
    return { text: 'Данные объединены. Теперь сохраните файл и откройте его на другом устройстве.' };
  }),
  onSyncSave: () => run(async () => {
    checkPassword();
    const text = await seal({ data: store.data, changes: store.changes }, view.sync.password, new Date());
    return give('iron-budget-sync.json', text, () => ({ text: 'Файл готов. Откройте его на другом устройстве.' }));
  }),

  onFile: (file) => file && run(async () => {
    view.pending = null;
    view.pending = readBackup(await file.text());
  }),
  onMonoConnect: () => run(async () => {
    try {
      await mono.connect(view.bank.token);
    } catch (e) {
      if (!(e instanceof FormError)) throw e;
      view.bank.error = e.message;
      return null;
    }
    view.bank = { ...noBank(), setup: monoSetup() };
    return { text: 'monobank подключён. Выберите, что загружать.' };
  }),
  onMonoSetup: () => run(() => { view.bank = { ...noBank(), setup: monoSetup() }; }),
  onMonoChoose() {
    const { setup } = view.bank;
    const chosen = Object.values(setup.map).filter(Boolean);
    setup.error = !chosen.length ? 'Выберите счёт хотя бы для одной карты.' : new Set(chosen).size < chosen.length ? 'Для каждой карты нужен свой счёт.' : '';
    if (setup.error) return render();
    return run(() => {
      const now = new Date();
      const since = setup.since === 'today' ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() : now.getTime() - 31 * 86400e3;
      mono.choose(setup.map, Math.floor(since / 1000));
      view.bank = noBank();
      setTimeout(askBank);
      return { text: 'Загрузка включена.' };
    });
  },
  onMonoNow: () => run(() => {
    mono.hurry();
    setTimeout(askBank);
    return { text: mono.wait ? `Банк разрешает один запрос в минуту. Проверю через ${Math.ceil(mono.wait / 1000)} с.` : 'Проверяю.' };
  }),
  onMonoOff: () => run(() => {
    mono.disconnect();
    view.bank = noBank();
    return { text: 'monobank отключён, ключ удалён с устройства. Загруженные операции остались.' };
  }),
  // Похожие могли прийти с нескольких карт: разбираем по одному счёту
  onMonoReview: () => run(() => {
    const [{ to }] = mono.ask;
    const mine = mono.ask.filter((x) => x.to === to);
    const plan = accountOf(store.data, to) ? review(shown(), store.changes, mine, to) : { rows: [] };
    if (!plan.rows.length) { mono.keepAsking(mono.ask.filter((x) => x.to !== to)); return; }
    view.bank = { ...noBank(), items: mine, accountId: to, currency: accountOf(store.data, to).currency, fix: false, asked: to, plan: { ...plan, balance: null } };
  }),
  onMonoGap: (a) => run(() => change('Остаток подогнан под банк', (data) => closeGap(data, { accountId: a.to, balance: a.balance }), 'bank')),
  onBankFile: (file) => file && run(async () => {
    const { currency, items } = readStatement(decode(new Uint8Array(await file.arrayBuffer())));
    if (!items.length) throw new DataError('в выписке нет операций');
    showBank(items, currency);
  }),
  onBankAccount: () => run(() => { showBank(view.bank.items, view.bank.currency, view.bank.accountId); }),
  // Та же категория — всем строкам с таким же описанием
  onBankCategory(row) {
    for (const r of view.bank.plan.rows) {
      if (r.operation.type === row.operation.type && Boolean(r.operation.refund) === Boolean(row.operation.refund) && r.operation.note === row.operation.note) Object.assign(Object.assign(r, { sure: true }).operation, { categoryId: row.operation.categoryId, ...(row.operation.refund ? { refund: row.operation.refund } : {}) });
    }
    render();
  },
  onBankDraw(focusId) {
    render();
    document.getElementById(focusId)?.focus({ preventScroll: true });
  },
  onBankCancel: () => run(() => { view.bank = noBank(); }),
  onBankSave: () => run(async () => {
    const { plan, fix } = view.bank;
    const count = plan.rows.filter((r) => r.take).length;
    const message = await change(`Из monobank добавлено операций: ${count}`, (data) => {
      const known = new Set(data.operations.map((o) => o.id));
      const next = applyReview(data, { rows: plan.rows.filter((r) => !known.has(r.operation.id)) });
      return fix ? closeGap(next, plan) : next;
    }, count ? 'operations' : 'bank');
    if (view.bank.asked) mono.keepAsking(mono.ask.filter((x) => x.to !== view.bank.asked));
    view.bank = noBank();
    if (count) {
      showMonth(plan.rows.findLast((r) => r.take).operation);
      view.filter = noFilter();
    }
    return message;
  }),
  onCancel: () => run(() => { view.pending = null; }),
  onImport: () => run(async () => {
    const next = view.pending;
    view.pending = null;
    const paused = pauseCloud();
    await store.replace(next.data, next.changes);
    askToKeep();
    view.filter = noFilter();
    view.drafts = {};
    return { text: `Загружено операций: ${next.data.operations.length}.${paused}` };
  }),
  onRestore: () => run(async () => {
    const paused = pauseCloud();
    await store.restorePrevious();
    view.filter = noFilter();
    view.drafts = {};
    return { text: `Прежние данные возвращены.${paused}` };
  }),
  onTable: () => save(
    (draft) => buildTable(store.data, draft, today()),
    ({ name, text, count }) => give(name, text, () => ({ text: `Таблица готова, операций: ${count}.` }), false, 'text/csv'),
  ),
  onExport: () => run(async () => {
    const now = new Date();
    return give(`iron-budget-${toDate(now)}.json`, toBackup(store.data, now, store.changes), async () => {
      await store.markBackup();
      return { text: 'Копия готова.' };
    });
  }),
};

// Своё сюда не загружаем и никуда не подключаемся: после выхода это пропало бы
if (demo) {
  const own = () => run(() => ({ text: 'Это пример. Нажмите «Выйти» вверху, чтобы сделать это со своими записями.' }));
  for (const name of ['onFile', 'onExport', 'onTable', 'onBankFile', 'onMonoConnect', 'onCloudOpen', 'onCloudStart', 'onPushOn', 'onSyncFile', 'onSyncSave', 'onSaveLock']) {
    if (!actions[name]) throw new Error(name);
    actions[name] = own;
  }
  const bar = document.getElementById('demo');
  bar.removeAttribute('hidden');
  bar.querySelector('button').addEventListener('click', () => {
    setDemo(window, false);
    go('overview');
    location.reload();
  });
}

async function testPush() {
  await push.test();
  return { text: 'Закройте приложение: уведомление придёт через одну-две минуты.' };
}

// Отдаёт файл. Если телефон просит новое касание — предлагает его в сообщении
async function give(name, text, done, second, type) {
  const result = await saveFile(window, name, text, second, type);
  if (result === 'again') return { text: 'Файл готов.', action: 'Сохранить', run: () => give(name, text, done, true, type) };
  return result ? done() : null;
}

function checkPassword() {
  if (!crypto.subtle) throw new DataError('этот браузер не поддерживает шифрование');
  if (view.sync.password.length < MIN_PASSWORD) throw new DataError(`пароль — не короче ${MIN_PASSWORD} знаков`);
}

// fresh — валюта сменилась, и вписанные вручную суммы больше не подходят
function recount(draft, fresh) {
  if (!('baseAuto' in draft)) return;
  if (fresh) Object.assign(draft, { baseAuto: true, toAuto: true });
  autofill(store.data, draft, find('operations', route().item));
}

function keepOneAccount(list, item) {
  if (list === 'accounts' && !accountChoices(store.data).some((a) => a.id !== item.id)) {
    throw new DataError('нужен хотя бы один счёт');
  }
}

// Оформление сохраняется само: при выходе со страницы и когда приложение сворачивают
async function keepLook() {
  const look = view.drafts['look/'];
  if (!look || JSON.stringify(look) === JSON.stringify(setting(store.data, 'look'))) return null;
  await store.change('Оформление изменено', putSetting('look', { ...look, name: look.name.trim() }));
  askToKeep();
  return undoable('Оформление изменено');
}

window.addEventListener('hashchange', async () => {
  let message = null;
  if (route().page.id !== 'look') {
    try {
      message = await keepLook();
    } catch (e) {
      message = { text: `Оформление не сохранилось: ${e instanceof DataError ? e.message : 'неизвестная ошибка'}.` };
    }
    Object.assign(view, { lookUndo: [], styleFound: '', themeForm: { name: '', code: '' } });
  }
  view.message = message;
  view.pick = null;
  view.sync.pending = null;
  view.sync.visible = false;
  // Начатая новая операция остаётся, остальной незаконченный ввод сбрасывается
  const started = view.drafts['add/'];
  view.drafts = started && (started.fresh || started.amount || started.note || started.from) ? { 'add/': started } : {};
  Object.assign(view.drafts, nextDraft);
  nextDraft = null;
  if (started && route().page.id === 'add') {
    started.resumed = !started.fresh; // вернулись к брошенной записи: об этом нужно сказать
    delete started.fresh;
  }
  if (route().page.id === 'overview') view.month = view.chosen ?? monthOf(today());
  render();
  toTop();
  if (nextFocus) {
    const input = document.getElementById(nextFocus);
    nextFocus = '';
    input?.focus();
    input?.scrollIntoView({ block: 'center' });
  }
});

// Не перерисовываем под руками: ввод и клавиатура сбились бы
const refresh = () => {
  if (!DRAFTS[route().page.id] && !['search', 'password', 'quick', 'offerName', 'offerTimes', 'mono-token', 'cloud-url', 'cloud-join'].includes(document.activeElement?.id) && !view.bank.plan && !view.bank.setup) render();
};

// Приложение живёт в памяти днями: после полуночи нужны новая дата и новый месяц
let day = today();
function newDay() {
  const old = day;
  day = today();
  if (day === old) return;
  if (view.month === monthOf(old)) view.month = monthOf(day);
  // Начатую запись не трогаем: её дату человек уже видел
  const add = view.drafts['add/'];
  if (add && !add.amount && !add.note && add.date === old) add.date = day;
  const focused = document.activeElement?.id;
  render();
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

// Данные изменились в другой вкладке
window.addEventListener('storage', (event) => {
  if (event.key === KEY) store.load().then(refresh);
});
// Нажали на уведомление, а приложение уже открыто. Начатый ввод не сбиваем
navigator.serviceWorker?.addEventListener('message', (event) => {
  if (event.data?.type === 'open' && !DRAFTS[route().page.id]) location.hash = event.data.page;
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { newDay(); updateReminders(); askBank(); askRates(); syncCloud(); }
  else keepLook().then((kept) => {
    if (!kept) return;
    // Кнопка «Отменить» относилась к прошлой правке, а она уже не последняя
    view.message = null;
    renderMessage(document, messageBox, null);
  }).catch(() => {}); // повторится при выходе со страницы
});
window.addEventListener('online', updateReminders);
wide.addEventListener('change', refresh);
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', dress);

const lockScreen = createLockScreen(window, { box: document.getElementById('lock'), shell, lock, onOpen: render });

const PROBLEMS = {
  broken: 'Сохранённые данные не читаются. Они отложены и не удалены. Загрузите резервную копию из файла.',
  unread: 'Хранилище устройства не ответило, поэтому данные не показаны. Они не удалены: закройте приложение и откройте снова.',
};
const problem = PROBLEMS[await store.load()];
if (problem) view.message = { text: problem };
else {
  try {
    const before = sessionStorage.getItem(UPDATED_KEY);
    sessionStorage.removeItem(UPDATED_KEY);
    if (before && before !== VERSION) view.message = { text: `Приложение обновлено до версии ${VERSION}.` };
  } catch { /* хранилище недоступно */ }
}
trusted = !problem;
// Знакомство — только в пустом приложении и только с главного экрана
if (store.fresh && !lock.on && ['', '#', '#overview'].includes(location.hash)) {
  let skipped = false;
  try { skipped = Boolean(local.getItem(START_KEY)); } catch { /* хранилище недоступно */ }
  if (!skipped) go('start');
}
if (lock.on) {
  content.replaceChildren(); // «Открываем…» под экраном с кодом не нужно
  lockScreen.show();
}
render();
startViewportGuard(window);
startKeyboardWatch(window);
setInterval(() => { newDay(); askBank(); askRates(); syncCloud(); }, 5000);
askBank();
askRates();
syncCloud();
updateReminders();
startOffline(window, (state) => {
  if (state.supported === view.offline.supported && state.version === view.offline.version) return;
  view.offline = state;
  refresh();
}, showProgress);

// Новая версия скачивается: полоса над разделами, сам экран не перерисовываем
function showProgress({ done, total }) {
  const box = document.getElementById('download');
  box.toggleAttribute('hidden', !total || done === total);
  if (!total) return;
  const percent = Math.round((done / total) * 100);
  box.querySelector('span').textContent = `Скачивается обновление: ${percent}%`;
  box.querySelector('progress').value = percent;
}
