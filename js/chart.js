// Столбики по дням или месяцам. Столбик выбирается касанием, мышью или стрелками.
import { el } from './shell.js';
import { MONTHS, shortDay } from './dates.js';
import { formatMoney } from './money.js';

export function dayChart(doc, days, month, chosen) {
  const date = (i) => `${month}-${String(i + 1).padStart(2, '0')}`;
  return columns(doc, {
    values: days, chosen, id: 'day', name: 'День месяца',
    label: (i) => `${shortDay(date(i))}: ${formatMoney(days[i])}`,
    marks: [1, 10, 20, days.length].map((n) => [n, String(n)]),
  });
}

// before — те же месяцы прошлого года: чёрточка поверх столбика
export function monthChart(doc, { values, before, year, chosen, choose }) {
  return columns(doc, {
    values, before, chosen, choose, id: 'month-of-year', name: 'Месяц года',
    label: (i) => `${MONTHS[i]} ${year}: ${formatMoney(values[i])}${before ? ` · год назад ${formatMoney(before[i])}` : ''}`,
    marks: MONTHS.map((m, i) => [i + 1, m[0]]),
  });
}

function columns(doc, { values, before, chosen, choose: chose, id, name, label, marks }) {
  const max = Math.max(...values, ...(before ?? []), 0);
  const height = (value) => `${value > 0 ? Math.max(2, (value / max) * 100) : 0}%`;
  const bars = values.map((value, i) => {
    const fill = el(doc, 'i');
    fill.style.height = height(value);
    const past = before?.[i] > 0 ? el(doc, 'b') : null;
    if (past) past.style.bottom = height(before[i]);
    return el(doc, 'span', {}, fill, past);
  });
  const readout = el(doc, 'p', { class: 'readout', id });
  const plot = el(doc, 'div', {
    class: 'days', id: `${id}s`, role: 'slider', tabindex: '0', 'aria-label': name,
    'aria-valuemin': '1', 'aria-valuemax': String(values.length),
    pointerdown: (e) => pick(e.clientX),
    pointermove: (e) => pick(e.clientX),
    keydown: (e) => {
      const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: values.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      choose(to);
      chose?.(at);
    },
  }, bars);
  let at = 0;

  function choose(to) {
    bars[at].setAttribute('class', '');
    at = Math.min(values.length - 1, Math.max(0, to));
    bars[at].setAttribute('class', 'on');
    plot.setAttribute('aria-valuenow', String(at + 1));
    plot.setAttribute('aria-valuetext', label(at));
    readout.replaceChildren(label(at));
  }
  function pick(x) {
    const box = plot.getBoundingClientRect();
    choose(Math.floor(((x - box.left) / box.width) * values.length));
    chose?.(at);
  }

  choose(chosen);
  const axis = marks.map(([n, sign]) => {
    const mark = el(doc, 'span', {}, sign);
    mark.style.left = `${((n - 0.5) / values.length) * 100}%`;
    return mark;
  });
  return [readout, plot, el(doc, 'div', { class: 'axis', 'aria-hidden': 'true' }, axis)];
}
