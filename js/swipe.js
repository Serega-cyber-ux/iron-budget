// Смахивание записи: влево — удалить, вправо — повторить. То же есть внутри самой записи.
const EDGE = 24; // от края экрана iPhone возвращается назад
const START = 10;
const FAR = 110;

export function swipeable(list, onSwipe) {
  let now = null;
  const reset = () => {
    if (!now) return;
    now.row.style.transform = '';
    now.item.removeAttribute('data-side');
    now.item.removeAttribute('data-ready');
    now = null;
  };
  list.addEventListener('touchstart', (e) => {
    reset();
    const row = e.touches.length === 1 && e.target.closest('[data-swipe]');
    const { clientX: x, clientY: y } = e.touches[0];
    if (row && x > EDGE) now = { row, item: row.parentElement, x, y, by: 0, on: false };
  }, { passive: true });
  list.addEventListener('touchmove', (e) => {
    if (!now) return;
    if (e.touches.length > 1) { reset(); return; }
    const [dx, dy] = [e.touches[0].clientX - now.x, e.touches[0].clientY - now.y];
    if (!now.on) {
      if (Math.abs(dy) > START && Math.abs(dy) >= Math.abs(dx)) { now = null; return; } // обычная прокрутка
      if (Math.abs(dx) <= START || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      now.on = true;
    }
    if (e.cancelable) e.preventDefault();
    now.by = dx;
    now.row.style.transform = `translateX(${Math.max(-FAR * 1.4, Math.min(FAR * 1.4, dx))}px)`;
    now.item.setAttribute('data-side', dx < 0 ? 'delete' : 'repeat');
    if (Math.abs(dx) >= FAR) now.item.setAttribute('data-ready', ''); else now.item.removeAttribute('data-ready');
  }, { passive: false });
  list.addEventListener('touchend', () => {
    const done = now?.on && Math.abs(now.by) >= FAR ? { id: now.row.getAttribute('data-swipe'), side: now.by < 0 ? 'delete' : 'repeat' } : null;
    reset();
    if (done) onSwipe(done.id, done.side);
  });
  list.addEventListener('touchcancel', reset);
}
