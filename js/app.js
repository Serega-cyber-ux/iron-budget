import { sectionFromHash } from './sections.js';
import { renderNav } from './shell.js';
import { renderSection } from './views.js';
import { startOffline } from './offline.js';
import { startViewportGuard } from './viewport.js';
import { createStore, idbStorage, KEY } from './store.js';
import { DataError, fromBackup, toBackup } from './data.js';
import { saveFile } from './file.js';
import { monthOf, toDate } from './dates.js';

const content = document.getElementById('content');
const nav = document.getElementById('nav');
const store = createStore({ local: safeLocalStorage(), idb: idbStorage(window.indexedDB) });

const view = {
  offline: { supported: true, version: null },
  month: monthOf(toDate(new Date())),
  pending: null,
  message: '',
};

function safeLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // хранилище понятно сообщит об ошибке при сохранении
  }
}

function render() {
  const section = sectionFromHash(location.hash);
  renderNav(document, nav, section.id);
  renderSection(document, content, section,
    { ...view, data: store.data, previous: store.previous, today: toDate(new Date()) }, actions);
  document.title = `${section.title} — Iron Budget`;
}

function toTop() {
  content.scrollTop = 0;
  content.focus({ preventScroll: true });
}

// Выполняет действие и показывает итог или причину отказа
async function run(action) {
  try {
    view.message = (await action()) ?? '';
  } catch (e) {
    if (!(e instanceof DataError)) console.error(e);
    view.message = `Не получилось: ${e instanceof DataError ? e.message : 'неизвестная ошибка'}. Ваши данные не изменились.`;
  }
  render();
  toTop();
}

const actions = {
  onUpdate: () => location.reload(),
  onMonth(month) {
    view.month = month;
    render();
  },
  onFile: (file) => file && run(async () => {
    view.pending = null;
    view.pending = fromBackup(await file.text());
  }),
  onCancel: () => run(() => { view.pending = null; }),
  onImport: () => run(async () => {
    const next = view.pending;
    view.pending = null;
    await store.replace(next);
    // Просим браузер не удалять данные при нехватке места
    navigator.storage?.persist?.().catch(() => {});
    return `Загружено операций: ${next.operations.length}.`;
  }),
  onRestore: () => run(async () => {
    await store.restorePrevious();
    return 'Прежние данные возвращены.';
  }),
  onExport: () => run(async () => {
    const now = new Date();
    const saved = await saveFile(window, `iron-budget-${toDate(now)}.json`, toBackup(store.data, now));
    return saved ? 'Копия готова.' : '';
  }),
};

window.addEventListener('hashchange', () => {
  view.message = '';
  render();
  toTop();
});

// Данные изменились в другой вкладке
window.addEventListener('storage', (event) => {
  if (event.key === KEY) store.load().then(render);
});

const PROBLEMS = {
  broken: 'Сохранённые данные не читаются. Они отложены и не удалены. Загрузите резервную копию из файла.',
  unread: 'Хранилище устройства не ответило, поэтому данные не показаны. Они не удалены: закройте приложение и откройте снова.',
};
view.message = PROBLEMS[await store.load()] ?? '';
render();
startViewportGuard(window);
startOffline(window, (state) => {
  if (state.supported === view.offline.supported && state.version === view.offline.version) return;
  view.offline = state;
  render();
});
