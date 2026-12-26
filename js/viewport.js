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

// Клавиатура iPhone закрывает низ, а размер страницы не меняет. Сообщаем видимую часть стилям:
// по ней страница с закреплённой кнопкой встаёт над клавиатурой
export function startKeyboardWatch(win) {
  const seen = win.visualViewport;
  if (!seen) return;
  const root = win.document.documentElement;
  const update = () => {
    const field = win.document.activeElement;
    const open = field?.matches?.(EDITABLE) && seen.scale < 1.05 && win.innerHeight - seen.height > 120;
    if (!open) { delete root.dataset.keyboard; return; }
    const first = !('keyboard' in root.dataset);
    root.style.setProperty('--seen-top', `${Math.max(0, seen.offsetTop)}px`);
    root.style.setProperty('--seen-height', `${seen.height}px`);
    root.dataset.keyboard = '';
    if (first && win.document.getElementById('save-bar').childElementCount) field.scrollIntoView({ block: 'nearest' });
  };
  seen.addEventListener('resize', update);
  seen.addEventListener('scroll', update);
  win.document.addEventListener('focusin', update);
  win.document.addEventListener('focusout', () => win.setTimeout(update, 50));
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
