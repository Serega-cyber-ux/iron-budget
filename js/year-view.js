// Страница «Год»: месяцы, сравнение с прошлым годом и куда уходят деньги.
import { el, icon } from './shell.js';
import { beside, card, fact, scale, text, tile, tileSum, uiTile } from './ui.js';
import { select } from './forms.js';
import { monthChart } from './chart.js';
import { MONTHS, monthOf, shortDay } from './dates.js';
import { formatMoney } from './money.js';
import { categoryOf, monthly, yearFacts, years } from './stats.js';

// Сравнивается не весь год, а только дни, за которые есть прошлогодние записи: говорим это сразу
function compare(doc, now, before, since) {
  if (before <= 0) return null;
  const percent = Math.round((now / before - 1) * 100);
  return el(doc, 'small', {}, `${since ? `с ${shortDay(since)}: ` : ''}${percent ? `${percent > 0 ? '↑' : '↓'} ${Math.abs(percent)}% · ` : ''}было ${formatMoney(before)}`);
}

export function yearPage(doc, state, actions) {
  const { data, today } = state;
  const all = years(data, today);
  const year = all.includes(state.year.at) ? state.year.at : all.includes(state.month.slice(0, 4)) ? state.month.slice(0, 4) : today.slice(0, 4);
  const at = all.indexOf(year);
  const facts = yearFacts(data, year, today);
  const turn = (to, path, label) => el(doc, 'button', { class: 'step', type: 'button', 'aria-label': label, ...(to ? {} : { disabled: '' }), click: () => actions.onYear({ at: to, month: null }) }, icon(doc, path));
  const head = el(doc, 'div', { class: 'month' }, turn(all[at - 1], 'M15 5l-7 7 7 7', 'Прошлый год'), el(doc, 'b', { id: 'year', 'aria-live': 'polite' }, year), turn(all[at + 1], 'M9 5l7 7-7 7', 'Следующий год'));
  if (!facts.whole.income && !facts.whole.expense) return [head, card(doc, 'Пока пусто', text(doc, 'За этот год нет доходов и расходов.'))];

  const type = data.categories.some((c) => c.id === state.year.what) || state.year.what === 'income' ? state.year.what : 'expense';
  const choice = { what: type };
  const values = monthly(data, year, type);
  const before = monthly(data, facts.past, type);
  const past = before.some(Boolean) ? before : null;
  const used = new Set(data.operations.filter((o) => [year, facts.past].includes(o.date.slice(0, 4))).map(categoryOf));
  const named = (t) => data.categories.filter((c) => c.type === t && used.has(c.id)).map((c) => [c.id, c.name]);
  const chosen = state.year.month ?? (facts.partial ? monthOf(today).slice(5) - 1 : Math.max(0, values.indexOf(Math.max(...values))));
  const { whole } = facts;
  const all100 = Math.max(whole.expense, facts.expenses.reduce((s, r) => s + r.total, 0)); // возвраты могли уменьшить общую сумму
  const compared = facts.hasPast && !facts.early;
  const ahead = facts.ahead ? ' Суммы года — вместе с записями на будущее, сравнение — без них.' : '';
  const shift = (x) => el(doc, 'li', {}, el(doc, 'div', { class: 'op' }, tile(doc, x.category),
    el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, x.category.name), el(doc, 'small', {}, `${formatMoney(x.before)} → ${formatMoney(x.now)}`)),
    el(doc, 'div', { class: 'amount' }, formatMoney(x.by, 'UAH', { plus: true }))));

  return [
    head,
    el(doc, 'div', { class: 'tiles' },
      el(doc, 'section', { class: 'card' }, uiTile(doc, 'down'), el(doc, 'h2', {}, 'Доход'), tileSum(doc, 'year-income', whole.income), compared ? compare(doc, facts.now.income, facts.before.income, facts.since) : null),
      el(doc, 'section', { class: 'card' }, uiTile(doc, 'up'), el(doc, 'h2', {}, 'Расход'), tileSum(doc, 'year-expense', whole.expense), compared ? compare(doc, facts.now.expense, facts.before.expense, facts.since) : null)),
    el(doc, 'p', { class: 'hint', id: 'year-versus' }, facts.hasPast && facts.early ? `Сравнение с прошлым годом появится 4 января.${ahead}` : facts.hasPast
      ? `«Было» — это ${facts.past} год${facts.since ? `, с ${shortDay(facts.since)} по ${shortDay(facts.partial ? today : `${year}-12-31`)}: раньше записей не было` : facts.partial ? `, с 1 января по ${shortDay(today)}` : ''}.${ahead}`
      : facts.since ? `Записи за ${facts.past} год начинаются ${shortDay(facts.since)}, поэтому сравнивать пока не с чем.${ahead}`
      : `Сравнение появится, когда будут записи за прошлый год.${ahead}`),
    card(doc, 'По месяцам',
      select(doc, choice, 'what', 'Что показать', [['expense', 'Все расходы'], ['income', 'Все доходы'], ...named('expense'), ...named('income')], () => actions.onYear({ what: choice.what })),
      ...monthChart(doc, { values, before: past, year, chosen, choose: actions.onYearMonth }),
      past ? text(doc, `Чёрточка — тот же месяц ${facts.past} года.`) : null),
    facts.expenses.length ? card(doc, 'Куда уходят деньги', el(doc, 'ul', { class: 'list', id: 'year-expenses' }, facts.expenses.map((r) => {
      const percent = Math.round((r.total / all100) * 100);
      return el(doc, 'li', {}, el(doc, 'div', { class: 'row' }, beside(doc, tile(doc, r.category), scale(doc, r.category.name, formatMoney(r.total), r.total / all100,
        `${percent || '< 1'}%${compared && !facts.since && facts.had.has(r.category.id) ? ` · было ${formatMoney(facts.had.get(r.category.id))}` : ''}`))));
    }))) : null,
    compared && facts.more.length ? card(doc, 'Стали тратить больше', el(doc, 'ul', { class: 'list', id: 'year-more' }, facts.more.map(shift))) : null,
    compared && facts.less.length ? card(doc, 'Стали тратить меньше', el(doc, 'ul', { class: 'list', id: 'year-less' }, facts.less.map(shift))) : null,
    card(doc, 'Итоги года', el(doc, 'dl', { class: 'facts' },
      fact(doc, whole.income >= whole.expense ? 'Осталось от дохода' : 'Потрачено сверх дохода', formatMoney(Math.abs(whole.income - whole.expense)), 'year-left'),
      facts.average === null ? null : fact(doc, 'Средний расход за месяц', formatMoney(facts.average), 'year-average'),
      facts.costly === null ? null : fact(doc, 'Самый дорогой месяц', MONTHS[facts.costly].toLowerCase()))),
  ];
}
