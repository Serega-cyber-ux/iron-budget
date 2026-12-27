// Знакомство при первом запуске: счета, функции, лимиты. Показывается только в пустом приложении,
// записывается одним действием в конце, поэтому его можно пропустить или отменить целиком.
import { el } from './shell.js';
import { button, card, linkButton, text, uiTile } from './ui.js';
import { field } from './forms.js';
import { FEATURES, NEWCOMER, newcomer } from './features.js';
import { buildLimits, limitsDraft, need, putLimits, usedBy } from './edit.js';
import { parseMoney } from './money.js';
import { setting } from './settings.js';

export const START_KEY = 'iron-budget:start'; // «пропущено» на этом устройстве

const NAMES = { a2: 'Карта monobank' };
export const startDraft = (data) => ({
  step: 0,
  accounts: data.accounts.map((a, i) => ({ id: a.id, on: i < 2, name: NAMES[a.id] ?? a.name, start: '' })),
  off: data.settings.some((s) => s.id === 'features') ? [...setting(data, 'features').off] : [...NEWCOMER],
  more: false, // раскрыты ли все функции
  limits: limitsDraft(data),
});

const steps = (draft) => (draft.off.includes('budget') ? ['accounts', 'features'] : ['accounts', 'features', 'limits']);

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
  if (all[draft.step] === 'accounts') checkAccounts(draft);
  if (draft.step < all.length - 1) {
    draft.step += 1;
    return false;
  }
  if (all[draft.step] === 'limits') buildLimits(data, draft.limits);
  return true;
}

// Правка данных целиком
export function buildStart(data, draft) {
  checkAccounts(draft);
  const chosen = new Map(draft.accounts.map((a) => [a.id, a]));
  const limits = draft.off.includes('budget') ? new Map() : buildLimits(data, draft.limits);
  return (current) => newcomer(putLimits(limits)({
    ...current,
    accounts: current.accounts.filter((a) => chosen.get(a.id)?.on !== false || usedBy(current, a.id))
      .map((a) => (chosen.get(a.id)?.on ? { ...a, name: chosen.get(a.id).name.trim(), start: parseMoney(chosen.get(a.id).start) ?? 0 } : a)),
  }), draft.off);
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
  { ids: ['bank'] },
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
        el(doc, 'summary', {}, 'Показать все функции'), list(REST)),
    ];
  },
  limits: (doc, { data, draft }) => {
    const all = data.categories.filter((c) => c.id in draft.limits.values);
    const first = FIRST.map((name) => all.find((c) => c.name === name)).filter(Boolean);
    const rest = all.filter((c) => !first.includes(c));
    const fields = (list) => list.map((c) => field(doc, draft.limits.values, c.id, `${c.name}, ₴`, { id: `limit-${c.id}`, inputmode: 'decimal', placeholder: 'Без лимита' }));
    // Вписанное, а с ним и ошибка, не должно оказаться спрятанным
    const open = !first.length || rest.some((c) => draft.limits.values[c.id]);
    return [
      el(doc, 'h2', {}, 'Сколько тратить в месяц'),
      text(doc, 'Задайте лимит там, где хотите себя ограничить, остальное оставьте пустым. Приложение посчитает, сколько можно потратить сегодня.'),
      ...fields(first),
      rest.length ? el(doc, 'details', { class: 'filters', ...(open ? { open: '' } : {}) }, el(doc, 'summary', {}, 'Ещё категории'), fields(rest)) : null,
    ];
  },
};

export function startPage(doc, state, actions) {
  const { draft } = state;
  if (!state.fresh) return [card(doc, 'Приложение уже настроено', text(doc, 'Счета, функции и лимиты меняются в «Ещё».'), linkButton(doc, 'На главный экран', '#overview'))];
  const all = steps(draft);
  const last = draft.step === all.length - 1;
  return [
    draft.step ? null : card(doc, null, text(doc, 'Iron Budget считает деньги прямо на этом устройстве, без регистрации. Настроим за минуту.')),
    el(doc, 'form', { class: 'card', novalidate: '', submit: (e) => { e.preventDefault(); actions.onStartNext(); } },
      el(doc, 'p', { class: 'hint', id: 'step' }, `Шаг ${draft.step + 1} из ${all.length}`),
      ...BODY[all[draft.step]](doc, state, actions).flat(),
      draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null,
      el(doc, 'button', { class: 'button', type: 'submit' }, last ? 'Готово' : 'Дальше'),
      draft.step ? button(doc, 'Назад', actions.onStartBack, 'plain') : null,
      button(doc, 'Пропустить', actions.onStartSkip, 'plain')),
    draft.step ? null : card(doc, 'Уже есть данные?',
      button(doc, 'Есть на другом устройстве', actions.onStartJoin, 'plain'),
      linkButton(doc, 'Загрузить из файла', '#more', 'plain')),
  ];
}
