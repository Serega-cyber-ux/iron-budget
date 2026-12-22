// Столбики расхода по дням. День выбирается касанием, мышью или стрелками.
import { el } from './shell.js';
import { shortDay } from './dates.js';
import { formatMoney } from './money.js';

export function dayChart(doc, days, month, chosen) {
  const max = Math.max(...days);
  const date = (i) => `${month}-${String(i + 1).padStart(2, '0')}`;
  const label = (i) => `${shortDay(date(i))}: ${formatMoney(days[i])}`;
  const bars = days.map((value) => {
    const fill = el(doc, 'i');
    fill.style.height = `${value ? Math.max(2, (value / max) * 100) : 0}%`;
    return el(doc, 'span', {}, fill);
  });
  const readout = el(doc, 'p', { class: 'readout', id: 'day' });
  const plot = el(doc, 'div', {
    class: 'days', id: 'days', role: 'slider', tabindex: '0', 'aria-label': 'День месяца',
    'aria-valuemin': '1', 'aria-valuemax': String(days.length),
    pointerdown: (e) => pick(e.clientX),
    pointermove: (e) => pick(e.clientX),
    keydown: (e) => {
      const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: days.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      choose(to);
    },
  }, bars);
  let at = 0;

  function choose(to) {
    bars[at].setAttribute('class', '');
    at = Math.min(days.length - 1, Math.max(0, to));
    bars[at].setAttribute('class', 'on');
    plot.setAttribute('aria-valuenow', String(at + 1));
    plot.setAttribute('aria-valuetext', label(at));
    readout.replaceChildren(label(at));
  }
  function pick(x) {
    const box = plot.getBoundingClientRect();
    choose(Math.floor(((x - box.left) / box.width) * days.length));
  }

  choose(chosen);
  const marks = [1, 10, 20, days.length].map((n) => {
    const mark = el(doc, 'span', {}, String(n));
    mark.style.left = `${((n - 0.5) / days.length) * 100}%`;
    return mark;
  });
  return [readout, plot, el(doc, 'div', { class: 'axis', 'aria-hidden': 'true' }, marks)];
}
