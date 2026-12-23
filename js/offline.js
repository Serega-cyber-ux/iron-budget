// Состояние офлайн-копии: { supported, version }.
// version — какая версия сохранена на устройстве, null — ещё не сохранена.

export function offlineLabel({ supported, version }) {
  if (!supported) return 'Недоступна';
  return version ? 'Готова' : 'Готовится…';
}

export function offlineHint({ supported, version }) {
  if (!supported) return 'Этот браузер не умеет хранить приложение. Откройте его в Safari и добавьте на экран «Домой».';
  return version
    ? 'Приложение открывается и работает без сети, все записи сохраняются на устройстве.'
    : 'Приложение скачивается для работы без сети. Подержите его открытым с интернетом, пока не появится «Готова».';
}

export function hasUpdate({ version }, running) {
  return Boolean(version) && version !== running;
}

// Перезапуск с уже скачанной версией. Ответа ждём недолго: он только избавляет от лишней проверки сети
export async function restart(win) {
  const worker = win.navigator.serviceWorker?.controller;
  if (worker) {
    await new Promise((resolve) => {
      const { port1, port2 } = new win.MessageChannel();
      port1.onmessage = resolve;
      setTimeout(resolve, 300);
      worker.postMessage({ type: 'apply' }, [port2]);
    });
  }
  win.location.reload();
}

export function startOffline(win, onChange, onProgress = () => {}) {
  const sw = win.navigator.serviceWorker;
  if (!sw) {
    onChange({ supported: false, version: null });
    return;
  }
  onChange({ supported: true, version: null });

  sw.addEventListener('message', (event) => {
    if (event.data?.type === 'progress') onProgress(event.data);
    if (event.data?.type === 'release') onChange({ supported: true, version: event.data.version });
  });

  const check = () => sw.ready.then((reg) => reg.active?.postMessage({ type: 'check' }));
  // Если в первый раз сеть оборвалась, повторная регистрация скачает копию
  const start = () => sw.register('sw.js', { updateViaCache: 'none' }).then(check, () => {
    // Без сети регистрация может не обновиться, но сохранённая копия работает
    if (sw.controller) check();
  });

  // Приложение с экрана «Домой» часто не запускается заново, а разворачивается,
  // поэтому проверяем и при возвращении на экран, и когда появилась сеть.
  win.document.addEventListener('visibilitychange', () => {
    if (win.document.visibilityState === 'visible') start();
  });
  win.addEventListener('online', start);
  start();
}
