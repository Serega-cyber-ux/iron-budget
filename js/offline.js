// Состояние офлайн-копии: { supported, version }.
// version — какая версия сохранена на устройстве, null — ещё не сохранена.

export function offlineLabel({ supported, version }) {
  if (!supported) return 'Недоступна';
  return version ? 'Готова' : 'Готовится…';
}

export function hasUpdate({ version }, running) {
  return Boolean(version) && version !== running;
}

export function startOffline(win, onChange) {
  const sw = win.navigator.serviceWorker;
  if (!sw) {
    onChange({ supported: false, version: null });
    return;
  }
  onChange({ supported: true, version: null });

  sw.addEventListener('message', (event) => {
    if (event.data?.type === 'release') onChange({ supported: true, version: event.data.version });
  });

  // Приложение с экрана «Домой» часто не запускается заново, а разворачивается,
  // поэтому обновление проверяем и при возвращении на экран.
  const check = () => sw.ready.then((reg) => reg.active?.postMessage({ type: 'check' }));
  win.document.addEventListener('visibilitychange', () => {
    if (win.document.visibilityState === 'visible') check();
  });

  sw.register('sw.js', { updateViaCache: 'none' }).then(check, () => {
    // Без сети регистрация может не обновиться, но сохранённая копия работает
    if (sw.controller) check();
    else onChange({ supported: false, version: null });
  });
}
