// Настройки хранятся в данных списком записей { id, value }: так они
// отменяются, попадают в копию и объединяются наравне с остальным.
export const ACCENT = '#b51f2b';
export const THEMES = [['dark', 'Тёмная'], ['light', 'Светлая'], ['auto', 'Как на устройстве'], ['own', 'Свой фон']];
export const SIZES = [['1', 'Обычный'], ['1.15', 'Крупный'], ['1.3', 'Очень крупный']];
export const CORNERS = [['round', 'Круглые'], ['soft', 'Мягкие'], ['sharp', 'Прямые']];

export const BLOCKS = [
  { id: 'balance', title: 'Остаток и счета' },
  { id: 'due', title: 'Ближайшие платежи' },
  { id: 'month', title: 'Доход и расход за месяц' },
  { id: 'daily', title: 'Сколько можно сегодня' },
  { id: 'warnings', title: 'Предупреждения о лимитах' },
  { id: 'goals', title: 'Накопления' },
  { id: 'chart', title: 'Расходы по дням' },
  { id: 'expenses', title: 'Расходы по категориям' },
  { id: 'incomes', title: 'Доходы по источникам' },
  { id: 'top', title: 'Крупные траты' },
  { id: 'facts', title: 'Итоги месяца' },
];

export const DEFAULTS = {
  rates: { USD: null, EUR: null, at: null }, // десятитысячные гривны за единицу; at — когда введены
  look: { theme: 'dark', accent: ACCENT, background: '#101820', size: '1', corners: 'round' },
  overview: { order: [], hidden: ['goals'] },
  nav: { order: [], hidden: [] },
  order: { accounts: [], expense: [], income: [] },
};

export const setting = (data, id) => ({ ...DEFAULTS[id], ...data.settings.find((s) => s.id === id)?.value });

export const putSetting = (id, value) => (data) => ({
  ...data,
  settings: [...data.settings.filter((s) => s.id !== id), { id, value }],
});

const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const isRate = (r) => r === null || (Number.isSafeInteger(r) && r > 0 && r <= 1e10);
const isIds = (list) => Array.isArray(list) && list.every((x) => typeof x === 'string');
const oneOf = (options, value) => options.some(([id]) => id === value);
const RULES = {
  rates: (v) => isRate(v.USD) && isRate(v.EUR) && (v.at === null || typeof v.at === 'string'),
  look: (v) => oneOf(THEMES, v.theme) && isColor(v.accent) && isColor(v.background) && oneOf(SIZES, v.size) && oneOf(CORNERS, v.corners),
  overview: (v) => isIds(v.order) && isIds(v.hidden),
  nav: (v) => isIds(v.order) && isIds(v.hidden),
  order: (v) => isIds(v.accounts) && isIds(v.expense) && isIds(v.income),
};
export const isSetting = ({ id, value }) => Boolean(value) && typeof value === 'object'
  && (!Object.hasOwn(RULES, id) || RULES[id]({ ...DEFAULTS[id], ...value }));

// Сначала то, что расставил человек, потом новое в обычном порядке
export function arrange(items, order) {
  const at = new Map(order.map((id, i) => [id, i]));
  const place = (x) => at.get(x.id) ?? order.length;
  return [...items].sort((a, b) => place(a) - place(b));
}
export function visible(items, { order, hidden }) {
  return arrange(items, order).filter((x) => x.fixed || !hidden.includes(x.id));
}

// Данные со счетами и категориями в порядке, выбранном человеком
export function arranged(data) {
  const { accounts, expense, income } = setting(data, 'order');
  return { ...data, accounts: arrange(data.accounts, accounts), categories: arrange(data.categories, [...expense, ...income]) };
}
