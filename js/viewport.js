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
