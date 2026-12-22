// После клавиатуры и системных окон iOS может оставить страницу сдвинутой.
// Сама страница никогда не прокручивается, поэтому сдвиг всегда можно убрать.
const EDITABLE = 'input, select, textarea, [contenteditable]';

export function startViewportGuard(win) {
  const reset = () => {
    if (win.document.activeElement?.matches?.(EDITABLE)) return;
    if (win.scrollX || win.scrollY || win.visualViewport?.offsetTop) win.scrollTo(0, 0);
  };
  const later = () => { reset(); win.setTimeout(reset, 300); };
  win.document.addEventListener('focusout', later);
  win.document.addEventListener('visibilitychange', later);
  win.addEventListener('pageshow', later);
  win.addEventListener('orientationchange', later);
  win.visualViewport?.addEventListener('resize', later);
}

// Размеры экрана и отступы: по снимку видно, почему что-то стоит не на месте. Никуда не отправляется
export function screenInfo(win) {
  const doc = win.document;
  const box = doc.createElement('div');
  box.setAttribute('class', 'probe');
  doc.body.append(box);
  const { paddingTop, paddingBottom, height } = win.getComputedStyle(box);
  box.remove();
  const px = (v) => Math.round(parseFloat(v) || 0);
  const nav = doc.getElementById('nav').getBoundingClientRect();
  const home = win.navigator.standalone === true || win.matchMedia('(display-mode: standalone)').matches;
  return [
    ['Запуск', home ? 'с экрана «Домой»' : 'в браузере'],
    ['Экран', `${win.screen.width}×${win.screen.height}`],
    ['Окно', `${win.innerWidth}×${win.innerHeight}, видно ${px(win.visualViewport?.height)}`],
    ['Наибольшая высота', String(px(height))],
    ['Отступы', `сверху ${px(paddingTop)}, снизу ${px(paddingBottom)}`],
    ['Панель', `${px(nav.top)}–${px(nav.bottom)}`],
  ];
}
