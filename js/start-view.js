// Знакомство при первом запуске: счета, функции, лимиты. Показывается только в пустом приложении,
// записывается одним действием в конце, поэтому его можно пропустить или отменить целиком.
import { el } from './shell.js';
import { button, card, linkButton, text, uiTile } from './ui.js';
import { chips, field } from './forms.js';
import { FEATURES, GROUPS, NEWCOMER, newcomer } from './features.js';
import { buildLimits, limitsDraft, need, putLimits, usedBy } from './edit.js';
import { calc, parseMoney } from './money.js';
import { daysIn, monthOf, nextDate } from './dates.js';
import { buildPlan, withLimits } from './period.js';
import { homeCard } from './home-view.js';
import { putSetting, setting } from './settings.js';

export const START_KEY = 'iron-budget:start'; // «пропущено» на этом устройстве

const NAMES = { a2: 'Карта monobank' };
export const startDraft = (data) => ({
  stage: 'pick', // сначала выбор: 'steps' — настроить, 'move' — перенести данные
  step: 0,
  accounts: data.accounts.map((a, i) => ({ id: a.id, on: i < 2, name: NAMES[a.id] ?? a.name, start: '' })),
  off: data.settings.some((s) => s.id === 'features') ? [...setting(data, 'features').off] : [...NEWCOMER],
  more: false, // раскрыты ли все функции
  limits: limitsDraft(data),
  main: 'a2', // чем платят чаще
  total: '',
  salary: '',
  payday: '',
});

const has = (draft, id) => !draft.off.includes(id);
// На каждом шаге — один вопрос
const steps = (draft) => ['accounts', draft.accounts.filter((a) => a.on).length > 1 && 'main', 'features', has(draft, 'payments') && 'salary', has(draft, 'budget') && 'limits'].filter(Boolean);

// Зарплата по желанию: станет регулярным поступлением, и прогноз о ней узнает
function salaryOf(draft) {
  if (!has(draft, 'payments') || !draft.salary.trim() && !draft.payday.trim()) return null;
  const amount = calc(draft.salary);
  need(amount > 0, 'Зарплата — это число, например 30000. Можно оставить пустой.');
  const day = /^\d{1,2}$/.test(draft.payday.trim()) ? Number(draft.payday) : 0;
  need(day >= 1 && day <= 31, 'Укажите, какого числа приходит зарплата: от 1 до 31.');
  return { amount, day };
}
function nextPayday(day, today) {
  const at = (month) => `${month}-${String(Math.min(day, daysIn(month))).padStart(2, '0')}`;
  const near = at(monthOf(today));
  return near >= today ? near : nextDate(near, 'month', day);
}
const mainOf = (draft) => { const on = draft.accounts.filter((a) => a.on); return on.find((a) => a.id === draft.main) ?? on[0]; };

function checkAccounts(draft) {
  const list = draft.accounts.filter((a) => a.on);
  need(list.length, 'Нужен хотя бы один счёт.');
  const names = list.map((a) => a.name.trim().toLowerCase());
  need(names.every(Boolean), 'Укажите название счёта.');
  need(new Set(names).size === names.length, 'Названия счетов должны отличаться.');
  for (const a of list) need(parseMoney(a.start) !== null, `«${a.name.trim()}»: сумма — это число, например 1500.`);
}

// Проверяет текущий шаг. true — это был последний
export function nextStep(data, draft) {
  const all = steps(draft);
  const at = all[draft.step];
  if (at === 'accounts') checkAccounts(draft);
  if (at === 'salary') salaryOf(draft);
  if (at === 'limits') { wholeOf(data, draft); buildLimits(data, draft.limits); }
  if (draft.step < all.length - 1) {
    draft.step += 1;
    return false;
  }
  return true;
}

// Правка данных целиком
const wholeOf = (data, draft, today = '2000-01-01') => buildPlan(data, { total: draft.total, day: '1', carry: 'off' }, today);

export function buildStart(data, draft, today) {
  checkAccounts(draft);
  const salary = salaryOf(draft);
  const main = mainOf(draft).id;
  const source = data.categories.find((c) => c.type === 'income' && /зарплат/i.test(c.name)) ?? data.categories.find((c) => c.type === 'income');
  const income = salary && source ? [{ id: crypto.randomUUID(), archived: false, type: 'income', name: 'Зарплата', amount: salary.amount, accountId: main, categoryId: source.id, every: 'month', next: nextPayday(salary.day, today), day: salary.day }] : [];
  const chosen = new Map(draft.accounts.map((a) => [a.id, a]));
  const limits = draft.off.includes('budget') ? new Map() : buildLimits(data, draft.limits);
  const plan = draft.off.includes('budget') ? null : wholeOf(data, draft, today);
  const budget = plan ? putSetting('budget', plan) : (x) => x;
  return withLimits((current) => budget(newcomer(putSetting('main', { accountId: main })(putLimits(limits)({
    ...current,
    payments: [...current.payments.filter((p) => !income.some((x) => x.id === p.id)), ...income],
    accounts: current.accounts.filter((a) => chosen.get(a.id)?.on !== false || usedBy(current, a.id))
      .map((a) => (chosen.get(a.id)?.on ? { ...a, name: chosen.get(a.id).name.trim(), start: parseMoney(chosen.get(a.id).start) ?? 0 } : a)),
  })), draft.off)), today);
}

const toggle = (doc, id, title, on, change) => {
  const box = el(doc, 'input', { type: 'checkbox', id, 'aria-label': title, change: (e) => change(e.target.checked) });
  if (on) box.setAttribute('checked', '');
  return box;
};

// С чего начать: одним выбором может включаться несколько функций
const MAIN = [
  { ids: ['budget'], title: 'Лимиты', about: 'Сколько можно тратить в месяц и сколько ещё можно сегодня.' },
  { ids: ['payments'] },
  { ids: ['save', 'goals'], title: 'Накопления', about: 'Откладывать каждый месяц и копить на цели.' },
].map((x) => ({ ...FEATURES.find((f) => f.id === x.ids[0]), ...x }));
const REST = FEATURES.filter((f) => !MAIN.some((x) => x.ids.includes(f.id))).map((f) => ({ ...f, ids: [f.id] }));

const FIRST = ['Еда', 'Транспорт', 'Развлечения'];

const BODY = {
  accounts: (doc, { draft }, actions) => [
    el(doc, 'h2', {}, 'Где лежат деньги'),
    text(doc, 'Отметьте счета и напишите, сколько на них сейчас. Сумму можно указать и позже.'),
    draft.accounts.map((a) => el(doc, 'div', { class: 'start-account' },
      el(doc, 'label', { class: 'switch' }, toggle(doc, `use-${a.id}`, a.name, a.on, (on) => { a.on = on; actions.onStartDraw(`use-${a.id}`); }), el(doc, 'span', {}, a.name)),
      a.on ? el(doc, 'div', { class: 'pair' },
        field(doc, a, 'name', 'Название', { id: `name-${a.id}` }),
        field(doc, a, 'start', 'Сейчас, ₴', { id: `start-${a.id}`, inputmode: 'decimal', placeholder: '0' })) : null)),
  ],
  main: (doc, { draft }) => [
    el(doc, 'h2', {}, 'Чем платите чаще'),
    text(doc, 'Тогда «кофе 85» запишется сразу, без вопросов. За другой счёт достаточно дописать: «кофе 85 наличными».'),
    chips(doc, Object.defineProperty({}, 'main', { get: () => mainOf(draft).id, set: (id) => { draft.main = id; } }), 'main', 'Основной счёт', draft.accounts.filter((a) => a.on).map((a) => [a.id, a.name.trim() || 'Без названия'])),
  ],
  features: (doc, { draft }) => {
    const list = (items) => el(doc, 'ul', { class: 'list features' }, items.map((f) => el(doc, 'li', {}, el(doc, 'label', { class: 'switch feature' },
      uiTile(doc, f.sign),
      el(doc, 'span', { class: 'body' }, f.title, el(doc, 'small', {}, f.about)),
      toggle(doc, `feature-${f.id}`, f.title, f.ids.some((id) => !draft.off.includes(id)), (on) => { draft.off = [...draft.off.filter((x) => !f.ids.includes(x)), ...(on ? [] : f.ids)]; })))));
    return [
      el(doc, 'h2', {}, 'Что вам нужно'),
      text(doc, 'Выберите, с чего начать. Поменять можно в любой момент: «Ещё» → «Функции приложения».'),
      list(MAIN),
      el(doc, 'details', { class: 'filters', ...(draft.more ? { open: '' } : {}), toggle: (e) => { draft.more = e.target.open; } },
        el(doc, 'summary', {}, 'Показать все функции'),
        GROUPS.flatMap((g) => [el(doc, 'h3', {}, g.title), list(REST.filter((f) => g.ids.includes(f.id)))])),
    ];
  },
  salary: (doc, { draft }) => [
    el(doc, 'h2', {}, 'Когда приходит зарплата'),
    text(doc, 'Она попадёт в прогноз: видно, что останется к концу месяца. Не хотите указывать — оставьте пустым.'),
    el(doc, 'div', { class: 'pair' },
      field(doc, draft, 'salary', 'Зарплата, ₴', { inputmode: 'decimal', placeholder: '0' }),
      field(doc, draft, 'payday', 'Какого числа', { inputmode: 'numeric', placeholder: 'Например, 5' })),
  ],
  limits: limitFields,
};

function limitFields(doc, { data, draft }) {
    const all = data.categories.filter((c) => c.id in draft.limits.values);
    const first = FIRST.map((name) => all.find((c) => c.name === name)).filter(Boolean);
    const rest = all.filter((c) => !first.includes(c));
    const fields = (list) => list.map((c) => field(doc, draft.limits.values, c.id, `${c.name}, ₴`, { id: `limit-${c.id}`, inputmode: 'decimal', placeholder: 'Без лимита' }));
    // Вписанное, а с ним и ошибка, не должно оказаться спрятанным
    const open = all.some((c) => draft.limits.values[c.id]);
    return [
      el(doc, 'h2', {}, 'Сколько тратить в месяц'),
      text(doc, 'На всё сразу: еду, дорогу, жильё, развлечения. Приложение посчитает, сколько можно потратить сегодня.'),
      field(doc, draft, 'total', 'Всего на месяц, ₴', { id: 'start-total', inputmode: 'decimal', placeholder: 'Например, 20000' }),
      el(doc, 'details', { class: 'filters', ...(open ? { open: '' } : {}) }, el(doc, 'summary', {}, 'Лимиты по категориям'),
        text(doc, 'По желанию: где хотите ограничить себя отдельно.'), fields([...first, ...rest])),
    ];
}

export function startPage(doc, state, actions) {
  const { draft } = state;
  if (!state.fresh) return [card(doc, 'Приложение уже настроено', text(doc, 'Счета, функции и лимиты меняются в «Ещё».'), linkButton(doc, 'На главный экран', '#overview'))];
  const all = steps(draft);
  const last = draft.step === all.length - 1;
  const quiet = (label, action) => button(doc, label, action, 'quiet');
  if (draft.stage === 'pick') {
    return [card(doc, 'Узнайте, сколько можно потратить сегодня',
      text(doc, 'Записывайте траты — приложение посчитает, сколько осталось и куда уходят деньги.'),
      el(doc, 'p', { class: 'hint' }, 'Без регистрации, данные остаются на этом устройстве.'),
      button(doc, 'Настроить', () => actions.onStartStage('steps')),
      button(doc, 'Посмотреть пример', actions.onDemo, 'plain'),
      button(doc, 'Перенести данные', () => actions.onStartStage('move'), 'plain'),
      el(doc, 'div', { class: 'small-links' }, quiet('Пропустить', actions.onStartSkip)))];
  }
  // Экран «Домой» — до записей: из Safari они сами в приложение не перейдут
  const back = el(doc, 'div', { class: 'small-links' }, quiet('Назад', actions.onStartBack));
  if (state.home && !draft.step) return [homeCard(doc, state, actions, true), back];
  if (draft.stage === 'move') {
    return [card(doc, 'Откуда перенести',
      text(doc, 'Если Iron Budget уже есть на другом телефоне или компьютере, возьмите записи оттуда. Таблицу или копию загрузите файлом.'),
      button(doc, 'Есть на другом устройстве', actions.onStartJoin, 'plain'),
      linkButton(doc, 'Загрузить из файла', '#more', 'plain'), back)];
  }
  return [
    el(doc, 'form', { class: 'card', novalidate: '', submit: (e) => { e.preventDefault(); actions.onStartNext(); } },
      el(doc, 'p', { class: 'hint', id: 'step' }, `Шаг ${draft.step + 1} из ${all.length}`),
      ...BODY[all[draft.step]](doc, state, actions).flat(),
      draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null,
      el(doc, 'button', { class: 'button', type: 'submit' }, last ? 'Готово' : 'Дальше'),
      el(doc, 'div', { class: 'small-links' },
        quiet('Назад', actions.onStartBack), quiet('Пропустить настройку', actions.onStartSkip))),
  ];
}
