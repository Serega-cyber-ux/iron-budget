import { lookPage } from './look-view.js';
import { templateForm, templateList, templatesCard } from './templates-view.js';
import { bankPage } from './bank-view.js';
import { yearPage } from './year-view.js';
import { startPage } from './start-view.js';
import { aheadPage } from './ahead-view.js';
import { tablePage } from './table-view.js';
import { pushPage } from './push-view.js';
import { featuresPage } from './features-view.js';
import { FEATURES, available, blocksOf, isOn, sectionsOf } from './features.js';
import { VERSION } from './version.js';
import { el, icon } from './shell.js';
import { offlineHint, offlineLabel, hasUpdate } from './offline.js';
import { CURRENCIES, formatMoney, rateInput } from './money.js';
import { dayHead, dayLabel, dayOf, greeting, weekday, monthLabel, monthOf, shortDay, toDate } from './dates.js';
import {
  accountBalances, accountMoves, balance, byCategory, categoryOf, biggestChange, byDay, comparison, daily as spentByDay, inMonth, isEverywhere, isFiltered,
  isInvest, missingRates, monthFacts, months, rateOf, search, summary, totals,
} from './stats.js';
import { bankCard, firstCard, homeCard } from './home-view.js';
import { allowance, limitState, partial } from './budget.js';
import { budgetLimits, daysOf, isOwnMonth, limitTotal, lost, periodFor, periodOf, periodWords } from './period.js';
import { dayChart } from './chart.js';
import { forecast, ordinaryDay } from './forecast.js';
import { link } from './sections.js';
import { daysWord, gaps, pauseDates, pauseNow, quietDay } from './pause.js';
import { weekReport } from './week.js';
import { rises } from './price.js';
import { smalls } from './small.js';
import { REPORTS, setting, visible } from './settings.js';
import { monthReport } from './month-end.js';
import { swipeable } from './swipe.js';
import { arrangeForm, ratesForm } from './personal-view.js';
import { lockPage } from './lock-view.js';
import { syncPage } from './sync-view.js';
import { beside, bigMoney, button, card, fact, linkButton, ring, scale, text, tile, tileSum, uiTile } from './ui.js';
import { investLine, investPage } from './invest-view.js';
import { investedIn } from './invest.js';
import { purse, savedMarks } from './saving.js';
import { asideFacts, cushionPage, markPage, putPage, restFacts, saveCard, savePage, wishPage } from './saving-view.js';
import { personPage, phrasesPage } from './person-view.js';
import { debtForm, dueCard, goalForm, goalsCard, paymentForm, plans } from './plans-view.js';
import { leftNow } from './check.js';
import { categoryChoices } from './edit.js';
import { buyPage } from './buy-view.js';
import { accountForm, accountList, checkForm, categoryForm, categoryList, limitsForm, operationForm, quickBar, quickTools, select, TYPES } from './forms.js';

function monthSwitch(doc, { data, month, today }, { onMonth }, label = monthLabel(month)) {
  const all = [...new Set([...months(data, today), month])].sort();
  const at = all.indexOf(month);
  const step = (to, label, d) => {
    const b = el(doc, 'button', { class: 'step', type: 'button', 'aria-label': label, click: () => onMonth(to) }, icon(doc, d));
    if (!to) b.setAttribute('disabled', '');
    return b;
  };
  return el(doc, 'div', { class: 'month' },
    step(all[at - 1], 'Предыдущий месяц', 'M15 5l-7 7 7 7'),
    el(doc, 'b', { id: 'month', 'aria-live': 'polite' }, label),
    step(all[at + 1], 'Следующий месяц', 'M9 5l7 7-7 7'));
}

const nothing = (doc, state, section) => (state.data.operations.length || balance(state.data) ? null : el(doc, 'section', { class: 'card empty' }, uiTile(doc, 'empty'), el(doc, 'h2', {}, 'Пока пусто'),
  text(doc, section.empty),
  linkButton(doc, 'Добавить операцию', '#add'),
  linkButton(doc, 'Загрузить из файла', '#more', 'plain')));

const SEEN = 3; // столько счетов видно сразу
function accounts(doc, data, from = 0, to = Infinity) {
  const left = accountBalances(data);
  const shown = data.accounts.filter((a) => !isInvest(a) && (!a.archived || left.get(a.id)));
  const part = shown.slice(from, to);
  return shown.length < 2 || !part.length ? null : el(doc, 'dl', { class: 'facts accounts' }, part.map((a) => el(doc, 'div', {},
    el(doc, 'dt', {}, tile(doc, a), a.name), el(doc, 'dd', {}, formatMoney(left.get(a.id), a.currency)))));
}

// Откуда взялся общий остаток, если есть счета в валюте
function rateNote(doc, data) {
  const used = [...new Set(data.accounts.filter((a) => !isInvest(a) || rateOf(data, a.currency)).map((a) => a.currency))].filter((c) => c !== 'UAH');
  if (!used.length) return null;
  const missing = missingRates(data);
  return missing.length
    ? [text(doc, `⚠ Не задан курс ${missing.map((c) => CURRENCIES[c]).join(' и ')}, поэтому эти деньги не вошли в остаток.`), linkButton(doc, 'Задать курс', '#rates', 'plain')]
    : text(doc, `Валюта пересчитана по вашему курсу: ${used.map((c) => `1 ${CURRENCIES[c]} = ${rateInput(rateOf(data, c))} ₴`).join(', ')}.`);
}

// Наличных меньше нуля не бывает: что-то забыли записать
function cashBelow(doc, data, today) {
  const cash = data.accounts.find((a) => !a.archived && !isInvest(a) && /налич|кошел|готів|cash/i.test(a.name) && leftNow(data, a.id, today) < 0);
  return cash ? el(doc, 'p', {}, `⚠ «${cash.name}» меньше нуля: что-то не записано. `, el(doc, 'a', { class: 'inline', href: link('check', cash.id) }, 'Сверить остаток')) : null;
}

const lower = (s) => s.toLowerCase();

function change(doc, now, before, id) {
  if (before <= 0) return null;
  const percent = Math.round(((now - before) / before) * 100);
  const sign = percent > 0 ? '↑ ' : percent < 0 ? '↓ ' : '';
  return el(doc, 'small', { id }, `${sign}${Math.abs(percent)}% · было ${formatMoney(before)}`);
}

// Записи с будущей датой уже учтены в остатке — показываем и сегодняшний
function balanceNow(doc, data, today) {
  const past = data.operations.filter((o) => o.date <= today);
  if (past.length === data.operations.length) return null;
  return el(doc, 'p', { class: 'hint', id: 'balance-now' }, `С записями на будущее. Сейчас — ${formatMoney(purse({ ...data, operations: past }).shown)}.`);
}

// Подробности под остатком: главное над ними должно помещаться на экран без прокрутки
function moneyMore(doc, data, rest) {
  const invested = investLine(doc, data);
  const rate = rateNote(doc, data);
  const warning = missingRates(data).length > 0;
  const inside = [rest, invested, warning ? null : rate].filter(Boolean);
  return [warning ? rate : null, inside.length ? el(doc, 'details', { class: 'filters' },
    el(doc, 'summary', {}, [rest && 'Ещё счета', invested && 'Вложения', !warning && rate && 'Курс'].filter(Boolean).join(', ').replace(/, (.)/g, (_, c) => `, ${c.toLowerCase()}`)), inside) : null];
}

// Большой экран: первая часть блоков слева, продолжение справа, примерно поровну
function columns(doc, parts) {
  const shown = parts.map((p) => p.filter(Boolean)).filter((p) => p.length);
  // Высоту прикидываем по числу строк: свёрнутое не считаем
  const rows = (node) => 1 + node.querySelectorAll('li, p, dl > div, .button, .days, .field').length - node.querySelectorAll('details:not([open]) :is(li, p, dl > div)').length;
  const size = shown.map((p) => p.reduce((sum, node) => sum + rows(node), 0));
  const total = size.reduce((a, b) => a + b, 0);
  const uneven = (n) => Math.abs(total - 2 * size.slice(0, n).reduce((a, b) => a + b, 0));
  let cut = 1;
  for (let n = 2; n < shown.length; n += 1) if (uneven(n) < uneven(cut)) cut = n;
  return [el(doc, 'div', { class: 'columns' }, [shown.slice(0, cut), shown.slice(cut)].map((list) => el(doc, 'div', { class: 'column' }, list.flat())))];
}

// Карточка, которую можно свернуть: устройство это помнит
const foldable = (doc, { folded }, { onFold }, title, ...children) => el(doc, 'section', { class: 'card' },
  el(doc, 'details', { class: 'filters', ...(folded ? {} : { open: '' }), toggle: (e) => onFold(!e.target.open) }, el(doc, 'summary', {}, el(doc, 'h2', {}, title)), ...children));

// Записей ещё нет: счета, сумма на сегодня и первый шаг. Остальное появится, когда будет что показать
function firstDay(doc, state, actions) {
  const { data, today } = state;
  const quick = quickBar(doc, state, actions);
  const empty = data.accounts.every((a) => !a.start);
  return [
    el(doc, 'section', { class: 'card hero' }, el(doc, 'h2', {}, 'Остаток'), el(doc, 'p', { class: 'big', id: 'balance' }, bigMoney(doc, balance(data))), accounts(doc, data),
      empty ? linkButton(doc, 'Указать, сколько денег сейчас', '#accounts', 'plain') : null),
    isOn(data, 'budget') ? daily(doc, data, today) : null,
    quick,
    quick && quickTools(doc, state, actions),
    firstCard(doc, Boolean(quick), actions, state.demo),
    homeCard(doc, state, actions),
    templatesCard(doc, state, actions),
    dueCard(doc, state, actions),
  ];
}

// «Больше всего прибавила Еда»: нажал — видно записи
function whyChanged(doc, data, versus, actions) {
  const x = biggestChange(data, versus);
  return x && el(doc, 'span', { id: 'why' }, x.by > 0 ? ' Больше всего прибавилось: ' : ' Больше всего убавилось: ',
    el(doc, 'a', { class: 'inline', href: '#operations', click: () => actions.onFilter({ type: 'expense', categoryId: x.category.id }) }, `«${x.category.name}», ${x.by > 0 ? '+' : '−'}${formatMoney(Math.abs(x.by))}`), '.');
}

// Счёт: сколько пришло и ушло за месяц и последние записи
function movesCard(doc, { data, item, today }, actions) {
  const account = data.accounts.find((a) => a.id === item);
  if (!account) return null;
  const m = accountMoves(data, item, monthOf(today), today);
  if (!m.count) return null;
  const sum = (n) => formatMoney(n, account.currency);
  return el(doc, 'section', { class: 'card', id: 'moves' }, el(doc, 'h2', {}, account.name),
    el(doc, 'p', { class: 'sum' }, sum(m.end)),
    el(doc, 'dl', { class: 'facts' }, fact(doc, 'Было на начало месяца', sum(m.start)), fact(doc, 'Пришло', sum(m.came)), fact(doc, 'Ушло', sum(m.gone))),
    el(doc, 'ul', { class: 'list' }, m.last.map(operationRow(doc, data, shortDay))),
    el(doc, 'a', { class: 'button plain', href: '#operations', click: () => actions.onFilter({ accountId: item, period: 'all' }) }, `Все записи счёта: ${m.count}`));
}

// Всё про один месяц: и для «Обзора», и для «Отчётов»
function monthBlocks(doc, state, actions, month, top) {
  const { data, today } = state;
  const ops = inMonth(data, month);
  const now = totals(ops);
  const versus = comparison(data, month, today);
  const past = versus.early || versus.since ? [] : versus.before;
  const [thisTime, lastTime] = [totals(versus.now), totals(past)];
  const facts = monthFacts(data, month, today);
  const ordinary = ordinaryDay(data, month, today);
  const days = spentByDay(data, month);
  const list = (title, type, total, limit = Infinity) => {
    const rows = byCategory(data, ops, type);
    const whole = Math.max(total, rows.reduce((s, r) => s + r.total, 0)); // возвраты могли уменьшить общую сумму
    const before = new Map(byCategory(data, past, type).map((x) => [x.category.id, x.total]));
    const line = (r) => {
      const percent = Math.round((r.total / whole) * 100);
      return el(doc, 'li', {}, el(doc, 'a', { class: 'row', href: '#operations', click: () => actions.onFilter({ type, categoryId: r.category.id }) },
        beside(doc, tile(doc, r.category), scale(doc, r.category.name, formatMoney(r.total), r.total / whole,
          [`${percent || '< 1'}%`, before.has(r.category.id) && `было ${formatMoney(before.get(r.category.id))}`].filter(Boolean).join(' · ')))));
    };
    return rows.length ? card(doc, title, el(doc, 'ul', { class: 'list', id: `top-${type}s` }, rows.slice(0, limit).map(line)),
      rows.length > limit ? el(doc, 'details', { class: 'filters' }, el(doc, 'summary', {}, `Ещё категорий: ${rows.length - limit}`),
        el(doc, 'ul', { class: 'list' }, rows.slice(limit).map(line))) : null) : null;
  };
  const period = versus.full
    ? lower(monthLabel(versus.previous))
    : `1–${versus.last} ${shortDay(`${versus.previous}-01`).split(' ')[1]}`;
  return {
    month: () => [
      monthSwitch(doc, state, actions),
      el(doc, 'div', { class: 'tiles' },
        el(doc, 'section', { class: 'card' }, uiTile(doc, 'down'), el(doc, 'h2', {}, 'Доход'), tileSum(doc, 'income', now.income), change(doc, thisTime.income, lastTime.income, 'income-change')),
        el(doc, 'section', { class: 'card' }, uiTile(doc, 'up'), el(doc, 'h2', {}, 'Расход'), tileSum(doc, 'expense', now.expense), change(doc, thisTime.expense, lastTime.expense, 'expense-change'))),
      lastTime.income || lastTime.expense ? el(doc, 'p', { class: 'hint' }, el(doc, 'span', { id: 'versus' }, `«Было» — это ${period}.`), whyChanged(doc, data, versus, actions)) : versus.since ? el(doc, 'p', { class: 'hint', id: 'since' }, `Записи начались ${shortDay(versus.since)}, поэтому сравнивать с прошлым месяцем пока не с чем.`) : versus.early && versus.before.length ? el(doc, 'p', { class: 'hint', id: 'early' }, 'Сравнение с прошлым месяцем появится 4-го числа.') : null,
      restFacts(doc, data, month),
    ],
    chart: () => (now.expense ? card(doc, 'Расходы по дням', dayChart(doc, days, month,
      month === monthOf(today) ? dayOf(today) - 1 : days.indexOf(Math.max(...days)))) : null),
    expenses: () => list('Расходы по категориям', 'expense', now.expense, top),
    incomes: () => list('Доходы по источникам', 'income', now.income),
    top: () => (facts.top.length ? card(doc, 'Крупные траты', el(doc, 'ul', { class: 'list' }, facts.top.map(operationRow(doc, data, shortDay)))) : null),
    facts: () => foldable(doc, state, actions, 'Итоги месяца', el(doc, 'dl', { class: 'facts' },
      fact(doc, 'Остаток на начало', formatMoney(facts.start)),
      fact(doc, 'Остаток на конец', formatMoney(facts.end)),
      investedIn(data, ops) ? fact(doc, 'Вложено за месяц', formatMoney(investedIn(data, ops)), 'month-invested') : null,
      facts.average === null ? null : fact(doc, 'Средний расход в день', formatMoney(facts.average), 'average'),
      ordinary === null ? null : fact(doc, 'Обычный день, без крупных трат', formatMoney(ordinary), 'ordinary'),
      fact(doc, 'Операций', String(ops.length)))),
  };
}

const RECENT = 3;
// Привычка записывать каждый день: и пустой день можно отметить одним нажатием
function quietButton(doc, data, today, actions) {
  const state = quietDay(data, today);
  if (!state) return null;
  return state === 'done' ? el(doc, 'p', { id: 'quiet-done' }, '✓ Сегодня без трат') : button(doc, 'Сегодня без трат', actions.onQuietDay, 'plain');
}

function lastCard(doc, { data, today }, actions) {
  const ops = data.operations.map((o, i) => [o, i]).filter(([o]) => o.date <= today)
    .sort(([a, i], [b, j]) => (a.date === b.date ? j - i : a.date < b.date ? 1 : -1)).slice(0, RECENT).map(([o]) => o);
  return ops.length ? el(doc, 'section', { class: 'card', id: 'last' },
    el(doc, 'div', { class: 'head' }, el(doc, 'h2', {}, 'Последние операции'), el(doc, 'a', { class: 'tune', href: '#operations', click: () => actions.onFilter({}) }, 'Все')),
    el(doc, 'ul', { class: 'list' }, ops.map(operationRow(doc, data, (date) => dayHead(date, today).split(',')[0]))),
    quietButton(doc, data, today, actions)) : null;
}

function reports(doc, state, actions, section) {
  const { data, month } = state;
  if (!data.operations.length) return [nothing(doc, state, section) ?? card(doc, null, text(doc, section.empty), linkButton(doc, 'Добавить операцию', '#add'))];
  const blocks = monthBlocks(doc, state, actions, month);
  const parts = ['month', 'expenses', ...REPORTS].map((id) => [blocks[id]()].flat());
  parts.push([smallCard(doc, state, actions)], [isOn(data, 'year') ? linkButton(doc, 'Статистика за год', '#year', 'plain') : null]);
  return state.wide ? columns(doc, parts) : parts.flat();
}

function overview(doc, state, actions) {
  if (!state.data.operations.length) return firstDay(doc, state, actions);
  const { data, today } = state;
  const own = setting(data, 'overview').order.length > 0;
  let shown = visible(blocksOf(data), setting(data, 'overview'));
  // Без переключателя месяца показываем текущий
  const month = shown.some((b) => b.id === 'month') ? state.month : monthOf(today);
  // Главное число — сколько можно сегодня. Пока лимитов нет, главное — остаток
  const main = month === monthOf(today) && shown.some((b) => b.id === 'daily') && Boolean(allowance(data, today));
  if (!main && !own) shown = [...shown].sort((a, b) => (b.id === 'balance') - (a.id === 'balance'));
  const blocks = {
    ...monthBlocks(doc, state, actions, month, 3),
    balance: () => el(doc, 'section', { class: `card ${main ? '' : 'hero'}`.trim() }, el(doc, 'h2', {}, 'Остаток'), el(doc, 'p', { class: 'big', id: 'balance' }, bigMoney(doc, purse(data).shown)), balanceNow(doc, data, today), asideFacts(doc, data), accounts(doc, data, 0, SEEN), cashBelow(doc, data, today), moneyMore(doc, data, accounts(doc, data, SEEN))),
    quick: () => (isOn(data, 'quick') ? [quickBar(doc, state, actions), quickTools(doc, state, actions)] : null),
    templates: () => templatesCard(doc, state, actions),
    due: () => dueCard(doc, state, actions),
    last: () => lastCard(doc, state, actions),
    daily: () => (month === monthOf(today) ? daily(doc, data, today) ?? noLimits(doc) : null),
    forecast: () => (month === monthOf(today) ? forecastCard(doc, data, today) : null),
    warnings: () => warnings(doc, data, periodFor(data, month, today), actions),
    save: () => saveCard(doc, state, actions, false),
    goals: () => goalsCard(doc, data, today),
  };
  const notices = [
    pauseCard(doc, state, actions),
    state.mono?.ask.length && isOn(data, 'bank') ? card(doc, 'Операции из monobank', text(doc, `Похожи на ваши записи: ${state.mono.ask.length}. Это те же траты?`), linkButton(doc, 'Проверить', '#bank', 'plain')) : null,
    monthCard(doc, state, actions),
    weekCard(doc, state, actions),
    riseCard(doc, state, actions),
    state.backupDue ? card(doc, 'Пора сохранить копию',
      text(doc, 'Прошло больше недели, а новые записи есть только на этом устройстве.'),
      button(doc, 'Сохранить в файл', actions.onExport)) : null,
    homeCard(doc, state, actions),
    bankCard(doc, state, actions),
  ];
  // Одно напоминание за раз: закрыли — на его месте следующее. Остальные не пропадают, а свёрнуты
  const [notice, ...later] = notices.filter(Boolean);
  const reminders = notice ? [notice, later.length ? el(doc, 'details', { class: 'filters later', ...(state.opened?.has('later') ? { open: '' } : {}), toggle: (e) => state.opened?.[e.target.open ? 'add' : 'delete']('later') },
    el(doc, 'summary', {}, later.length === 1 ? 'Ещё напоминание' : `Ещё напоминания: ${later.length}`), later) : null] : [];
  // Главное — первым; кто расставил блоки сам, видит напоминания сверху, как раньше
  const first = own ? 0 : 3;
  const at = (list) => list.map((b) => [blocks[b.id]()].flat());
  const parts = [...at(shown.slice(0, first)), reminders, ...at(shown.slice(first)), shown.some((b) => b.id === 'last') ? [] : [quietButton(doc, data, today, actions)], [linkButton(doc, isOn(data, 'year') ? 'Отчёты за месяц и год' : 'Отчёты за месяц', '#reports', 'plain')]];
  return state.wide ? columns(doc, parts) : parts.flat();
}

function amountLabel(o) {
  if (!o.amount) return 'без суммы';
  if (o.type === 'transfer') return formatMoney(o.amount, o.currency);
  return formatMoney(o.type === 'expense' ? -o.amount : o.amount, o.currency, { plus: true });
}

const upper = (s) => s[0].toUpperCase() + s.slice(1);

// dated — чем подписать дату; pick — выбор нескольких записей
function operationRow(doc, data, dated, pick) {
  const items = new Map([...data.categories, ...data.accounts].map((x) => [x.id, x]));
  const names = new Map([...items].map(([id, x]) => [id, x.name]));
  const several = data.accounts.length > 1;
  const kind = (o) => (o.mark ? 'В копилку' : o.debt ? 'Долг' : o.type === 'transfer' ? `${names.get(o.accountId)} → ${names.get(o.toAccountId)}` : o.refund ? `Возврат: ${names.get(o.refund)}` : names.get(o.categoryId));
  // Своё слово узнаётся быстрее категории: крупно «Кофе», мелко «Еда»
  const byNote = (o) => Boolean(o.note.trim()) && !o.mark && o.type !== 'transfer';
  const title = (o) => (byNote(o) ? upper(o.note.trim()) : kind(o));
  const details = (o) => [dated ? dated(o.date) : '', byNote(o) ? kind(o) : '', several && o.type !== 'transfer' ? names.get(o.accountId) : '', byNote(o) ? '' : o.note].filter(Boolean).join(' · ');
  const currency = new Map(data.accounts.map((a) => [a.id, a.currency]));
  // Перевод между валютами: сколько пришло; трата в валюте: сколько это в гривне
  const second = (o) => {
    if (o.mark) return null;
    if (o.type !== 'transfer') return o.currency === 'UAH' ? null : `в отчётах ${formatMoney(o.base)}`;
    const target = currency.get(o.toAccountId);
    if (target === o.currency) return null;
    return `пришло ${target === 'UAH' ? formatMoney(o.base) : formatMoney(o.toAmount, target)}`;
  };
  const row = (o, inside) => {
    if (!pick) return el(doc, 'a', { class: 'op', href: link(o.mark ? 'mark' : 'edit', o.id), 'data-op': o.id, ...(o.mark || dated ? {} : { 'data-swipe': o.id }) }, ...inside);
    const box = el(doc, 'input', { type: 'checkbox', 'data-pick': o.id, change: (e) => pick.toggle(o.id, e.target.checked) });
    if (pick.ids.has(o.id)) box.setAttribute('checked', '');
    return el(doc, 'label', { class: 'op pick' }, box, ...inside);
  };
  return (o) => el(doc, 'li', {}, row(o, [
    o.mark ? uiTile(doc, 'save') : o.type === 'transfer' ? uiTile(doc, 'transfer') : o.debt ? uiTile(doc, 'debt') : tile(doc, items.get(categoryOf(o))),
    el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, title(o)), details(o) ? el(doc, 'small', {}, details(o)) : null),
    el(doc, 'div', { class: 'amount' },
      el(doc, 'b', { class: o.type }, amountLabel(o)),
      second(o) ? el(doc, 'small', {}, second(o)) : null)]));
}

function daySum(doc, list) {
  const { expense } = totals(list);
  return expense > 0 ? el(doc, 'small', {}, `расход ${formatMoney(expense)}`) : null;
}

const PAGE = 200; // сколько операций показывать сразу

function operations(doc, state, actions, section) {
  const none = nothing(doc, state, section);
  if (none) return [none];
  const { filter } = state;
  const data = { ...state.data, operations: [...state.data.operations, ...savedMarks(state.data)] };
  const pick = state.pick ? { ids: state.pick, toggle: (id, on) => { if (on) state.pick.add(id); else state.pick.delete(id); drawBar(); } } : null;
  const line = operationRow(doc, data, null, pick);
  const results = el(doc, 'div', { id: 'results' });
  if (!pick) swipeable(results, actions.onSwipe);
  const bar = pick ? el(doc, 'section', { class: 'card picked', role: 'group', 'aria-label': 'Выбранные записи' }) : null;
  let seen = [];
  function drawBar() {
    const chosen = seen.filter((o) => pick.ids.has(o.id));
    const { expense, income } = totals(chosen);
    const types = new Set(chosen.map((o) => (o.debt ? 'debt' : o.refund ? 'expense' : o.type)));
    const type = types.size === 1 && !types.has('transfer') && !types.has('debt') ? [...types][0] : null;
    const to = { categoryId: '' };
    bar.replaceChildren(...[
      el(doc, 'p', { id: 'picked', role: 'status' }, chosen.length ? [`Выбрано: ${chosen.length}`, expense ? `расход ${formatMoney(expense)}` : '', income ? `доход ${formatMoney(income)}` : ''].filter(Boolean).join(' · ') : 'Отметьте записи в списке.'),
      type ? select(doc, to, 'categoryId', 'Сменить категорию', [['', 'Выберите'], ...categoryChoices(data, type).filter((c) => !c.intoId).map((c) => [c.id, c.name])], () => to.categoryId && actions.onPickCategory(chosen, to.categoryId)) : null,
      el(doc, 'div', { class: 'pair' },
        chosen.length ? button(doc, 'Удалить', () => actions.onPickDelete(chosen), 'plain') : button(doc, 'Отметить все', () => { for (const o of seen) pick.ids.add(o.id); fill(); }, 'plain'),
        button(doc, 'Готово', () => actions.onPick(false), 'plain')),
    ].filter(Boolean));
  }
  const months = monthSwitch(doc, { ...state, data }, actions);
  const reset = button(doc, 'Сбросить поиск и фильтры', () => actions.onFilter({}), 'plain');
  let limit = PAGE;
  const tools = el(doc, 'div', { class: 'tools' },
    state.swipeHint ? el(doc, 'p', { class: 'hint', id: 'swipe-hint' }, 'Смахните запись влево, чтобы удалить, вправо — чтобы повторить.') : el(doc, 'span'),
    button(doc, 'Выбрать', () => actions.onPick(true), 'quiet'));

  // Обновляется только список: поле поиска не теряет ввод и клавиатуру
  function fill() {
    const found = search(data, state.month, filter).filter((o) => !pick || !o.mark);
    const active = isFiltered(filter);
    const all = isEverywhere(filter);
    const here = all && filter.period === 'auto' ? found.filter((o) => monthOf(o.date) === state.month).length : 0;
    seen = found;
    // Что пропало из списка, то и не выбрано: невидимое не удаляем
    if (pick) for (const id of [...pick.ids]) if (!found.some((o) => o.id === id)) pick.ids.delete(id);
    if (pick) drawBar();
    const sums = totals(found);
    months.hidden = all;
    reset.hidden = !active;
    const everywhere = !found.length && active && !all ? search(data, state.month, { ...filter, period: 'all' }).length : 0;
    const whole = new Map(byDay(found));
    const shown = [...whole].flatMap(([date, list]) => list.map((o) => [date, o])).slice(0, limit);
    const days = new Map();
    for (const [date, o] of shown) days.set(date, [...(days.get(date) ?? []), o]);
    results.replaceChildren(...[
      bar,
      active && found.length ? el(doc, 'p', { class: 'hint', id: 'found', role: 'status' },
        [`Найдено: ${found.length}`, filter.period === 'dates' ? filter.dates.label : '', sums.expense ? `расход ${formatMoney(sums.expense)}` : '', sums.income ? `доход ${formatMoney(sums.income)}` : ''].filter(Boolean).join(' · ')) : null,
      here && here < found.length ? button(doc, `Только ${lower(monthLabel(state.month))}: ${here}`, () => actions.onFilter({ ...filter, period: 'month' }), 'plain small') : null,
      !pick && found.some((o) => !o.mark) ? tools : null,
      found.length ? null : card(doc, null,
        text(doc, !active ? 'В этом месяце операций нет.' : all ? 'Ничего не найдено.' : 'В этом месяце ничего не найдено.'),
        everywhere ? button(doc, `Показать за всё время: ${everywhere}`, () => actions.onFilter({ ...filter, period: 'all' }), 'plain') : null),
      ...[...days].map(([date, list]) => card(doc, null, el(doc, 'div', { class: 'head' }, el(doc, 'h2', {}, dayHead(date, state.today)), daySum(doc, whole.get(date))), el(doc, 'ul', { class: 'list' }, list.map(line)))),
      found.length > limit ? button(doc, 'Показать ещё', () => { limit += PAGE; fill(); }, 'plain') : null,
    ].filter(Boolean));
  }
  const refill = () => { limit = PAGE; fill(); };

  const query = el(doc, 'input', { id: 'search', type: 'search', enterkeyhint: 'search', autocomplete: 'off', placeholder: 'Поиск по всем записям', 'aria-label': 'Поиск операций',
    input: (e) => { filter.text = e.target.value; refill(); } });
  query.value = filter.text;
  const group = (type) => data.categories.filter((c) => c.type === type).map((c) => [c.id, c.name]);
  const filters = el(doc, 'details', { class: 'filters' }, el(doc, 'summary', {}, 'Фильтры'),
    select(doc, filter, 'period', 'Период', [['auto', 'Месяц, а поиск — везде'], ['month', 'Только выбранный месяц'], ['all', 'Всё время'], ...(filter.dates ? [['dates', filter.dates.label]] : [])], refill),
    select(doc, filter, 'type', 'Вид', [['', 'Все'], ...TYPES], refill),
    select(doc, filter, 'categoryId', 'Категория', [['', 'Все'], [group('expense'), 'Расходы'], [group('income'), 'Доходы']], refill),
    data.accounts.length > 1 ? select(doc, filter, 'accountId', 'Счёт', [['', 'Все'], ...data.accounts.map((a) => [a.id, a.name])], refill) : null);
  if (filter.type || filter.categoryId || filter.accountId || filter.period !== 'auto') filters.setAttribute('open', '');
  fill();
  return [el(doc, 'section', { class: 'card search' }, query, filters, reset), months, results];
}

const STATES = {
  over: (x) => `⚠ Превышен на ${formatMoney(-x.left)}`,
  near: (x) => `⚠ Почти исчерпан, осталось ${formatMoney(x.left)}`,
  ok: (x) => `Осталось ${formatMoney(x.left)}`,
};
const limitRow = (doc, x, actions) => el(doc, 'li', {}, el(doc, ...(x.category.id ? ['a', { class: 'row', href: '#operations', click: () => actions.onFilter({ type: 'expense', categoryId: x.category.id }) }] : ['div', { class: 'row' }]), beside(doc, x.category.id ? tile(doc, x.category) : uiTile(doc, 'accounts'),
  scale(doc, x.category.name, `${formatMoney(x.spent)} из ${formatMoney(x.limit)}`, x.spent / x.limit,
    `${STATES[limitState(x)](x)}${x.carried ? ` · перенесено ${formatMoney(x.carried)}` : ''}`, limitState(x)))));
const totalRow = (total) => ({ ...total, category: { name: 'Всего' } });

const noLimits = (doc) => card(doc, 'Сколько можно в день', text(doc, 'Задайте лимит, и здесь будет сумма на сегодня.'), linkButton(doc, 'Задать лимит', '#limits', 'plain'));

// Ноль без объяснения выглядит поломкой: называем причину и что делать
const ZERO = {
  limits: (w) => [`${w.worst || !w.whole ? 'Лимиты на месяц израсходованы' : 'Лимит на месяц израсходован'}: ${formatMoney(w.spent)} из ${formatMoney(w.limit)}.${w.worst ? ` Больше всего сверх лимита «${w.worst.category.name}» — на ${formatMoney(-w.worst.left)}.` : ''}`, 'Изменить лимиты', '#limits'],
  payments: (w, end) => [`Всё, что осталось, уйдёт на платежи до ${end}: ${formatMoney(w.planned)}.`, 'Посмотреть платежи', '#ahead'],
  money: () => ['На счетах не осталось денег, которые можно тратить.', 'Проверить счета', '#accounts'],
  little: (w, end) => [`До ${end} осталось меньше гривны в день.`, 'Изменить лимиты', '#limits'],
};

// Пока про часть дней ничего не известно, сумма на день неточная: так и говорим
// На «Обзоре» — короткой строкой, кнопки — в «Бюджете»
function doubts(doc, data, today, actions) {
  const days = lost(data, today);
  if (!days) return [];
  if (!actions) return [el(doc, 'small', { id: 'inexact' }, el(doc, 'a', { href: '#budget' }, `⚠ Неточно: нет записей за ${daysWord(days)}`))];
  const gap = gaps(data, today).at(-1);
  return [el(doc, 'p', { id: 'inexact' }, `⚠ Неточно: нет записей за ${daysWord(days)}. Последний перерыв — ${pauseDates(gap)}.`),
    el(doc, 'div', { class: 'pair' },
      button(doc, 'Дописать траты', () => actions.onPauseAdd(gap), 'plain'),
      button(doc, 'Трат не было', () => actions.onPauseCalm(gap), 'plain'))];
}

function daily(doc, data, today, actions = null) {
  const a = allowance(data, today);
  if (!a) return null;
  const over = a.today < 0;
  const some = partial(data, today);
  const doubt = doubts(doc, data, today, actions);
  const end = a.until ? shortDay(a.until) : 'конца месяца';
  const [reason, label, href] = a.why ? ZERO[a.why.id](a.why, end) : [];
  return el(doc, 'section', { class: 'card hero' },
    el(doc, 'div', { class: 'gauge' },
      el(doc, 'div', {}, el(doc, 'h2', {}, `${over ? 'Сегодня сверх нормы' : 'Сегодня ещё можно'}${some ? `${some.words.startsWith('по ') ? '' : ':'} ${some.words}` : ''}`),
        el(doc, 'p', { class: 'big', id: 'allowance' }, bigMoney(doc, Math.abs(a.today)))),
      ring(doc, over ? 1 : a.norm ? a.today / a.norm : 0, 'accounts', over ? 'over' : '')),
    a.why ? el(doc, 'p', { id: 'zero' }, `${reason}${a.spentToday ? ` Сегодня потрачено ${formatMoney(a.spentToday)}.` : ''}`) : null,
    a.why && (href !== '#ahead' || isOn(data, 'payments')) ? linkButton(doc, label, href, 'plain') : null,
    a.why ? null : text(doc, `Норма на день ${formatMoney(a.norm)}, потрачено ${formatMoney(a.spentToday)}.${some?.outside ? ` Без лимита сегодня ещё ${formatMoney(some.outside)}.` : ''}${a.planned ? ` Платежи до ${end} уже вычтены: ${formatMoney(a.planned)}.` : ''}`),
    // На «Обзоре» место одно: когда сумма неточная, важнее сказать об этом, а «Дальше» видно в «Бюджете»
    a.next === null || a.why || (!actions && (doubt.length || some?.outside)) ? null : text(doc, `Дальше — по ${formatMoney(a.next)} в день, дней: ${a.days - 1}.`),
    a.spare ? text(doc, `До ${end} в запасе ещё ${formatMoney(a.spare)}. Норму держим обычной: лишнее лучше отложить, чем потратить за день.`) : null,
    a.byMoney && !a.why ? text(doc, `Денег на счетах${a.saved ? ' без отложенного' : ''} меньше, чем осталось по лимитам, поэтому считаем от остатка.`) : null,
    some && actions ? [text(doc, `Сумма на день — только про ${some.names.length > 1 ? 'категории' : 'категорию'} с лимитом: ${some.names.join(', ')}. Остальные траты в неё не входят.`), linkButton(doc, 'Учитывать все траты', '#limits', 'plain')] : null,
    ...doubt);
}

function pauseCard(doc, { data, today }, actions) {
  const p = pauseNow(data, today);
  return p && el(doc, 'section', { class: 'card', id: 'pause' }, el(doc, 'h2', {}, `Не было записей ${daysWord(p.days)}`),
    text(doc, 'Можно дописать, что помните, или просто сверить остаток.'),
    el(doc, 'div', { class: 'pair' },
      button(doc, 'Дописать траты', () => actions.onPauseAdd(p)),
      button(doc, 'Сверить остаток', () => actions.onPauseCheck(), 'plain'),
      button(doc, 'Трат не было', () => actions.onPauseCalm(p), 'plain'),
      button(doc, 'Скрыть', () => actions.onPauseHide(), 'plain')));
}

function monthCard(doc, { data, today }, actions) {
  const m = isOn(data, 'week') && monthReport(data, today);
  if (!m) return null;
  const by = m.before === null ? null : m.spent - m.before;
  const left = m.income - m.spent;
  return el(doc, 'section', { class: 'card', id: 'month-end' }, el(doc, 'h2', {}, `Итог месяца: ${lower(monthLabel(m.month))}`),
    el(doc, 'p', { class: 'sum' }, `Потрачено ${formatMoney(m.spent)}`),
    by === null ? null : text(doc, by ? `На ${formatMoney(Math.abs(by))} ${by < 0 ? 'меньше' : 'больше'}, чем месяцем раньше.` : 'Столько же, сколько месяцем раньше.'),
    m.unknown ? text(doc, `Дней без записей: ${m.unknown}, поэтому сумма может быть неполной.`) : null,
    el(doc, 'dl', { class: 'facts' }, m.top.map((x) => fact(doc, x.category.name, formatMoney(x.total))),
      m.income ? fact(doc, left < 0 ? 'Потрачено сверх дохода' : 'Осталось от дохода', formatMoney(Math.abs(left)), 'month-left') : null),
    el(doc, 'div', { class: 'pair' },
      button(doc, 'Подробнее', () => actions.onMonthOpen(m.month)),
      button(doc, 'Закрыть итог', actions.onMonthClose, 'plain')));
}

// Подписка стала дороже: сама по себе прибавка мала, поэтому показываем её за год
function riseCard(doc, { data, today }, actions) {
  const [x] = rises(data, today);
  if (!x) return null;
  const sum = (n) => formatMoney(n, x.currency);
  return el(doc, 'section', { class: 'card', id: 'rise' }, el(doc, 'h2', {}, `Подорожало: ${x.name}`),
    el(doc, 'p', { class: 'sum' }, `${sum(x.before)} → ${sum(x.now)}`),
    text(doc, `Это +${sum(x.month)} в месяц, или ${sum(x.year)} в год.${x.payment ? ' В «Планах» платёж ещё со старой суммой.' : ''}`),
    el(doc, 'div', { class: 'pair' },
      x.payment ? button(doc, 'Обновить платёж', () => actions.onRise(x, true)) : null,
      button(doc, 'Понятно', () => actions.onRise(x, false), 'plain')));
}

function smallCard(doc, { data, today }, actions) {
  const s = smalls(data, today);
  if (!s) return null;
  const top = s.rows[0]?.year;
  return card(doc, 'На что уходит мелочь',
    text(doc, `Траты до 300 ₴, которые часто повторяются. Суммы ${s.since ? `с ${dayLabel(s.since)}` : 'за последние 12 месяцев'}.`),
    el(doc, 'ul', { class: 'list', id: 'small' }, s.rows.map((r) => el(doc, 'li', {}, el(doc, 'a', { class: 'row', href: '#operations', click: () => actions.onFilter({ type: 'expense', period: 'all', ...r.filter }) },
      beside(doc, tile(doc, r.category), scale(doc, r.name, formatMoney(r.year), r.year / top, `${timesWord(r.times)} · за 30 дней ${formatMoney(r.month)}`)))))),
    s.rows.length > 1 ? el(doc, 'dl', { class: 'facts' }, fact(doc, 'Вместе', formatMoney(s.year), 'small-total')) : null,
    s.rows.length ? el(doc, 'details', { class: 'filters', id: 'not-small' }, el(doc, 'summary', {}, 'Это не мелочь?'),
      text(doc, 'Нажмите, что убрать из этого списка. Сами записи останутся.'),
      el(doc, 'div', { class: 'examples' }, s.rows.map((r) => button(doc, r.name, () => actions.onNotSmall(r), 'plain')))) : null,
    s.hidden ? button(doc, `Вернуть убранные: ${s.hidden}`, () => actions.onSmallBack(), 'plain') : null);
}
const timesWord = (n) => `${n} ${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'раза' : 'раз'}`;

function weekCard(doc, { data, today }, actions) {
  const w = isOn(data, 'week') && weekReport(data, today);
  if (!w) return null;
  const by = w.before === null ? null : w.spent - w.before;
  return el(doc, 'section', { class: 'card', id: 'week' }, el(doc, 'h2', {}, `Итог недели, ${pauseDates(w)}`),
    el(doc, 'p', { class: 'sum' }, formatMoney(w.spent)),
    by === null ? null : text(doc, by ? `На ${formatMoney(Math.abs(by))} ${by < 0 ? 'меньше' : 'больше'}, чем неделей раньше.` : 'Столько же, сколько неделей раньше.'),
    w.unknown ? text(doc, `Дней без записей: ${w.unknown}, поэтому сумма может быть неполной.`) : null,
    el(doc, 'dl', { class: 'facts' }, w.top.map((x) => fact(doc, x.category.name, formatMoney(x.total))),
      w.perDay === null ? null : fact(doc, `Можно в день${partial(data, today) ? ' по лимитам' : ''} до ${isOwnMonth(data) ? shortDay(periodOf(data, today).to) : 'конца месяца'}`, formatMoney(w.perDay), 'week-next')),
    button(doc, 'Закрыть итог', actions.onWeekClose, 'plain'));
}

function forecastCard(doc, data, today) {
  const f = forecast(data, today);
  const unknown = f.missing?.unknown ?? f.unknown;
  const skipped = unknown ? text(doc, `Дней без записей: ${unknown}. Пока неизвестно, были ли в них траты, прогноз их не учитывает.`) : null;
  if (f.missing) {
    return el(doc, 'section', { class: 'card', id: 'forecast' }, el(doc, 'h2', {}, 'Прогноз на конец месяца'),
      text(doc, `Чтобы понять, сколько вы обычно тратите, нужно хотя бы ${daysWord(f.missing.need)} с записями за последний месяц. Сейчас таких дней: ${f.missing.known}.`), skipped);
  }
  const row = (name, value) => (value ? fact(doc, name, formatMoney(value, 'UAH', { plus: true })) : null);
  return el(doc, 'section', { class: 'card', id: 'forecast' }, el(doc, 'h2', {}, `Прогноз на ${shortDay(f.end)}`),
    el(doc, 'p', { class: 'sum' }, formatMoney(f.left)),
    f.left < 0 ? text(doc, '⚠ Если тратить как обычно, денег до конца месяца не хватит.') : null,
    el(doc, 'dl', { class: 'facts' }, fact(doc, 'Сейчас', formatMoney(f.now)),
      row('Записано на будущее', f.future), row('Доходы по плану', f.income), row('Платежи по плану', -f.expense),
      row(`Обычные траты, дней: ${f.days}`, -f.usual)),
    text(doc, `Обычно уходит ${formatMoney(f.perDay)} в день, без крупных покупок. Доход учтён, только если он записан заранее или есть в регулярных платежах.`),
    isOn(data, 'payments') ? linkButton(doc, 'Будущие платежи', '#ahead', 'plain') : null,
    skipped,
    f.skipped ? text(doc, '⚠ Платежи в валюте без курса не учтены.') : null);
}

function budget(doc, state, actions, section) {
  const { data, month, today } = state;
  const period = periodFor(data, month, today);
  const own = isOwnMonth(data);
  const list = budgetLimits(data, period);
  const total = limitTotal(data, period);
  const rest = restFacts(doc, data, month, own ? period : null);
  if (!total) return [rest, card(doc, 'Лимитов пока нет', text(doc, section.empty), linkButton(doc, 'Задать лимиты', '#limits'))];
  return [
    monthSwitch(doc, state, actions, own ? periodWords(period) : undefined),
    rest,
    period.key === periodOf(data, today).key ? daily(doc, data, today, actions) : null,
    period.full ? card(doc, 'Месяц неполный', text(doc, `Вы начали ${shortDay(period.from)}, поэтому лимиты здесь — за дни до ${shortDay(period.to)}: ${daysOf(period)} из ${period.full}. Дальше они будут целыми.`),
      button(doc, 'Считать месяц целиком', actions.onWholeMonth, 'plain')) : null,
    card(doc, 'Лимиты на месяц', el(doc, 'ul', { class: 'list', id: 'limits-list' },
      limitRow(doc, totalRow(total)),
      list.map((x) => limitRow(doc, x, actions))),
    text(doc, total.whole ? 'В «Всего» входят все траты, даже без своего лимита.' : 'Категории без лимита сюда не входят.'),
    linkButton(doc, 'Изменить лимиты', '#limits', 'plain')),
  ];
}

// В «Обзоре» — только то, что требует внимания
function warnings(doc, data, period, actions) {
  const total = limitTotal(data, period);
  const list = [...(total?.whole ? [totalRow(total)] : []), ...budgetLimits(data, period)].filter((x) => limitState(x) !== 'ok');
  return list.length ? card(doc, 'Следите за лимитами', el(doc, 'ul', { class: 'list', id: 'warnings' }, list.map((x) => limitRow(doc, x, actions)))) : null;
}

function describe(doc, data) {
  const s = summary(data);
  return el(doc, 'dl', { class: 'facts' },
    fact(doc, 'Операций', String(s.count)),
    s.count ? fact(doc, 'Первая', dayLabel(s.from)) : null,
    s.count ? fact(doc, 'Последняя', dayLabel(s.to)) : null,
    fact(doc, 'Остаток', formatMoney(s.balance)),
    fact(doc, 'Целей, платежей, долгов', [data.goals, data.payments, data.debts].map((x) => x.length).join(', ')));
}

function backup(doc, state, actions) {
  if (state.pending) {
    return card(doc, 'Загрузить этот файл?',
      describe(doc, state.pending.data),
      text(doc, state.data.operations.length
        ? `Сейчас в приложении операций: ${state.data.operations.length}. Они будут заменены, замену можно отменить.`
        : 'Сейчас в приложении операций нет.'),
      button(doc, 'Загрузить', actions.onImport),
      button(doc, 'Отмена', actions.onCancel, 'plain'));
  }
  const input = el(doc, 'input', { type: 'file', id: 'file', accept: '.json,application/json', change: (e) => actions.onFile(e.target.files[0]) });
  const last = state.lastBackup;
  return card(doc, 'Резервная копия',
    text(doc, 'Данные хранятся только на этом устройстве. Сохраняйте копию в файл, например в «Файлы» или iCloud.'),
    el(doc, 'p', { id: 'last-backup' }, last ? `Последняя копия: ${dayLabel(toDate(new Date(last.at)))}. ${last.changed ? 'После неё были изменения.' : 'В ней всё, что есть сейчас.'}`
      : state.data.operations.length ? '⚠ Копию ещё не сохраняли.' : 'Копии пока нет.'),
    button(doc, 'Сохранить в файл', actions.onExport),
    el(doc, 'label', { class: 'button plain' }, 'Загрузить из файла', input),
    state.data.operations.length ? linkButton(doc, 'Операции для Excel', '#table', 'plain') : null,
    state.previous ? button(doc, 'Вернуть прежние данные', actions.onRestore, 'plain') : null,
    state.previous ? text(doc, `Прежние данные: операций ${state.previous.data.operations.length}, заменены ${dayLabel(toDate(new Date(state.previous.savedAt)))}.`) : null);
}

const cloudNote = (cloud) => (!cloud?.on ? null : cloud.error ? 'ошибка' : !cloud.at ? 'идёт'
  : new Date(cloud.at).toLocaleString('ru-RU', { ...(toDate(new Date(cloud.at)) === toDate(new Date()) ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' }));

function more(doc, state, actions) {
  const { data } = state;
  const sections = sectionsOf(data);
  const inNav = visible(sections, setting(data, 'nav'));
  const hidden = sections.filter((s) => !inNav.includes(s));
  // Стоящий код виден всегда, иначе его не снять
  const lockShown = isOn(data, 'lock') || state.lock.on;
  const menu = (items) => el(doc, 'ul', { class: 'list menu' }, items.filter(Boolean).map(([id, title, sign, note]) => el(doc, 'li', {},
    el(doc, 'a', { class: 'op', href: `#${id}` }, sign ? uiTile(doc, sign) : null, el(doc, 'span', { class: 'body' }, title), note ? el(doc, 'small', {}, note) : null))));
  const pushRow = isOn(data, 'push') && ['push', 'Уведомления', 'bell', state.push.on ? (state.push.error ? 'нет связи' : 'включены') : 'для опытных'];
  const syncRow = isOn(data, 'sync') && ['sync', 'Синхронизация', 'sync', cloudNote(state.cloud)];
  // То, что включено, — на виду; остальное не мешает
  const extra = [
    isOn(data, 'year') && ['year', 'Статистика за год', 'chart'],
    isOn(data, 'currency') && ['rates', 'Курсы валют', 'rates'],
    !state.cloud?.on && syncRow,
    !state.push.on && pushRow,
  ].filter(Boolean);
  const opened = state.opened ?? new Set();
  return [
    hidden.length ? card(doc, 'Разделы', menu(hidden.map((s) => [s.id, s.label ?? s.title]))) : null,
    card(doc, 'Деньги', menu([
      ['accounts', 'Счета', 'accounts'],
      ['categories', 'Категории', 'categories'],
      ['reports', 'Отчёты', 'chart'],
      isOn(data, 'templates') && ['templates', 'Шаблоны', 'repeat'],
      isOn(data, 'bank') && ['bank', 'monobank', 'bank', state.mono?.on ? (state.mono.ask.length ? 'нужен ответ' : state.mono.error ? 'ошибка' : 'включён') : null],
    ])),
    card(doc, 'Приложение', menu([
      ['look', 'Оформление', 'palette'],
      ['order-overview', 'Главный экран', 'layout'],
      ['order-nav', 'Панель разделов', 'panel'],
      ['features', 'Функции приложения', 'features', setting(data, 'features').off.length ? `выключено: ${setting(data, 'features').off.length}` : null],
      isOn(data, 'quick') && ['phrases', 'Что умеет строка', 'ask'],
      lockShown && ['lock', 'Код на экран', 'lock', state.lock.on ? 'включён' : 'выключен'],
      state.cloud?.on && syncRow,
      state.push.on && pushRow,
    ])),
    extra.length ? el(doc, 'details', { class: 'card filters', id: 'more-extra', ...(opened.has('extra') ? { open: '' } : {}), toggle: (e) => opened[e.target.open ? 'add' : 'delete']('extra') },
      el(doc, 'summary', {}, el(doc, 'h2', {}, 'Дополнительно')), menu(extra)) : null,
    state.lastChange ? card(doc, 'Последнее изменение',
      text(doc, state.lastChange),
      button(doc, 'Отменить', actions.onUndo, 'plain')) : null,
    backup(doc, state, actions),
    card(doc, 'О приложении', el(doc, 'dl', { class: 'facts' },
      fact(doc, 'Версия', VERSION, 'version'),
      fact(doc, 'Работа без интернета', offlineLabel(state.offline), 'offline')),
    text(doc, offlineHint(state.offline)),
    text(doc, `${state.push.on ? 'В интернет уходят время и текст напоминаний — на ваш сервер.' : state.mono?.on || state.cloud?.on ? '' : 'Ваши записи никуда не отправляются.'} Курс валют приложение берёт из открытого списка monobank, о вас при этом ничего не передаётся.${state.cloud?.on ? ' Записи синхронизируются через ваш сервер в зашифрованном виде.' : ''}${state.mono?.on ? ' Токен monobank уходит только в банк, чтобы получить операции.' : ''} Копии и файл синхронизации сохраняете вы сами и туда, куда выберете.`)),
  ];
}

const VIEWS = {
  start: startPage,
  reports,
  year: yearPage,
  bank: bankPage,
  push: pushPage,
  overview, operations, budget, more,
  goals: plans,
  goal: goalForm,
  payment: paymentForm,
  ahead: aheadPage,
  debt: debtForm,
  person: personPage,
  phrases: phrasesPage,
  add: (doc, state, actions, page) => {
    const [line, ...rest] = operationForm(doc, state, actions, page);
    return [line, templatesCard(doc, state, actions), ...rest];
  },
  templates: templateList,
  template: templateForm,
  'order-templates': arrangeForm,
  edit: operationForm,
  limits: limitsForm,
  accounts: accountList,
  account: (doc, state, actions, page) => [movesCard(doc, state, actions), ...[accountForm(doc, state, actions, page)].flat()],
  categories: categoryList,
  category: categoryForm,
  check: checkForm,
  'order-accounts': arrangeForm,
  'order-expense': arrangeForm,
  'order-income': arrangeForm,
  'order-overview': arrangeForm,
  'order-nav': arrangeForm,
  'order-plans': arrangeForm,
  saving: savePage,
  cushion: cushionPage,
  invest: investPage,
  put: putPage,
  mark: markPage,
  wish: wishPage,
  buy: buyPage,
  rates: ratesForm,
  look: lookPage,
  lock: lockPage,
  sync: syncPage,
  table: tablePage,
  features: featuresPage,
};

// Сюда можно попасть по старой ссылке или из уведомления
const switchedOff = (doc, page, actions) => card(doc, 'Функция выключена',
  text(doc, 'Ваши данные сохранены. Включите функцию, и они появятся.'),
  button(doc, 'Включить', () => actions.onFeature(FEATURES.find((f) => f.id === page.needs[0]), true)),
  linkButton(doc, 'Все функции', '#features', 'plain'));

function hello({ data, today, hour }) {
  const name = setting(data, 'look').name.trim();
  return `${hour === undefined ? '' : `${greeting(hour)}${name ? `, ${name}` : ''} · `}${weekday(today)}, ${shortDay(today)}`;
}

export function renderSection(doc, content, section, state, actions) {
  content.replaceChildren(el(doc, 'div', { class: `page ${state.enter ?? ''}`.trim() },
    section.back ? el(doc, 'a', { class: 'back', href: `#${section.back}` }, '‹ Назад') : el(doc, 'p', { class: 'brand' }, 'Iron Budget'),
    el(doc, 'h1', {}, section.title),
    section.id === 'overview' ? el(doc, 'p', { class: 'today', id: 'today' }, hello(state)) : null,
    hasUpdate(state.offline, VERSION) ? el(doc, 'section', { class: 'card', id: 'update' },
      el(doc, 'h2', {}, 'Обновление загружено'),
      text(doc, 'Новая версия включится сама при следующем запуске.'),
      button(doc, 'Обновить сейчас', actions.onUpdate)) : null,
    section.needs && !available(state.data, section) ? switchedOff(doc, section, actions) : VIEWS[section.id](doc, state, actions, section)));
}
