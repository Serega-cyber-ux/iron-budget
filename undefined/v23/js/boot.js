// Обычный скрипт, не модуль: работает, даже если само приложение не запустилось.
// Один раз пробуем открыть заново сами, потом предлагаем кнопку. Записи не трогаем.
(() => {
  const TRIED = 'iron-budget:reopened';
  const WAIT = 15000;
  const waiting = () => document.querySelector('.boot');
  const tried = () => { try { return sessionStorage.getItem(TRIED); } catch { return '1'; } };
  let failed = false;

  function rescue() {
    const box = waiting();
    if (!box || box.dataset.failed) return;
    if (failed && !tried()) {
      try { sessionStorage.setItem(TRIED, '1'); } catch { /* тогда покажем кнопку */ }
      location.reload();
      return;
    }
    box.dataset.failed = '1';
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'button';
    again.textContent = 'Открыть заново';
    again.addEventListener('click', () => location.reload());
    box.replaceChildren('Приложение не открылось. Записи на месте. Если кнопка не поможет, закройте приложение совсем и откройте снова.', again);
  }

  window.addEventListener('error', () => {
    if (failed) return;
    failed = true;
    setTimeout(rescue, 1500); // новая версия офлайн-копии могла ещё не включиться
  }, true);
  window.addEventListener('load', () => setTimeout(() => {
    if (waiting()) rescue();
    else try { sessionStorage.removeItem(TRIED); } catch { /* хранилище недоступно */ }
  }, WAIT));
})();
