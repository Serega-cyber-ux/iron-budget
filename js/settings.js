import { CURRENCIES } from './money.js';
import { isDate } from './dates.js';
import { cleanLook } from './look.js';
import { fromOldLook, isOldLook } from './old-look.js';

// Настройки хранятся в данных списком записей { id, value }: так они
// отменяются, попадают в копию и объединяются наравне с остальным.
export const BLOCKS = [
  { id: 'daily', title: 'Сколько можно сегодня', needs: ['budget'] },
  { id: 'balance', title: 'Остаток и счета' },
  { id: 'quick', title: 'Быстрый ввод', needs: ['quick'], after: 'balance' },
  { id: 'last', title: 'Последние операции' },
  { id: 'month', title: 'Доход и расход за месяц' },
  { id: 'expenses', title: 'Расходы по категориям' },
  { id: 'templates', title: 'Шаблоны', needs: ['templates'], after: 'quick' },
  { id: 'due', title: 'Ближайшие платежи', needs: ['payments'] },
  { id: 'forecast', title: 'Прогноз на конец месяца', after: 'daily' },
  { id: 'warnings', title: 'Предупреждения о лимитах', needs: ['budget'] },
  { id: 'save', title: 'Откладывать каждый месяц', needs: ['save'], after: 'warnings' },
  { id: 'goals', title: 'Накопления', needs: ['goals'] },
  { id: 'chart', title: 'Расходы по дням' },
  { id: 'incomes', title: 'Доходы по источникам' },
  { id: 'top', title: 'Крупные траты' },
  { id: 'facts', title: 'Итоги месяца' },
];

// Подробности месяца живут в «Отчётах»; на «Обзор» их можно вернуть
export const REPORTS = ['chart', 'incomes', 'top', 'facts'];

export const DEFAULTS = {
  rates: { USD: null, EUR: null, at: null }, // десятитысячные гривны за единицу; at — когда введены; auto: false — не обновлять каждый день
  look: cleanLook(),
  overview: { order: [], hidden: ['goals', ...REPORTS] },
  nav: { order: [], hidden: [] },
  features: { off: [] }, // выключенные функции
  regular: { no: [] }, // повторяющиеся траты, которые просили не предлагать
  small: { no: [] }, // что человек убрал из «мелочи»
  prices: { seen: [] }, // подорожания, о которых уже сказали
  work: { days: 21, income: null }, // рабочих дней в месяце и доход; пусто — считаем сами
  pause: { seen: null }, // перерывы, начавшиеся до этого дня включительно, уже обсудили
  budget: { total: null, day: 1, carry: null, start: null }, // общий лимит; с какого числа месяц; с какого месяца переносим остаток; день, когда лимиты появились посреди месяца
  main: { accountId: null }, // чем платят чаще; пусто — как в последней записи
  monthEnd: { closed: null }, // месяц, итог которого закрыли
  week: { closed: null }, // понедельник, в который закрыли итог недели
  aside: { whole: false }, // «Остаток»: свободные деньги или всё вместе с отложенным
  order: { accounts: [], expense: [], income: [], templates: [], plans: [] },
};

// Оформление версий 1.0–1.2 записано по-другому: переводим при чтении, сама запись остаётся
const lookOf = (value) => (value && !('preset' in value) ? fromOldLook(value) : cleanLook(value));

export const setting = (data, id) => {
  const value = data.settings.find((s) => s.id === id)?.value;
  // Кто настраивал «Обзор» сам, включает новую карточку тоже сам
  if (id === 'look') return lookOf(value);
  const all = { ...DEFAULTS[id], ...value };
  return id === 'overview' && value && !all.order.includes('last') ? { ...all, hidden: [...all.hidden, 'last'] } : all;
};

export const putSetting = (id, value) => (data) => ({
  ...data,
  settings: [...data.settings.filter((s) => s.id !== id), { id, value }],
});

// Основной счёт, если он выбран и ещё в работе
export const mainAccount = (data) => data.accounts.find((a) => a.id === setting(data, 'main').accountId && !a.archived && a.kind !== 'invest') ?? null;

const isRate = (r) => r === null || (Number.isSafeInteger(r) && r > 0 && r <= 1e10);
const isIds = (list) => Array.isArray(list) && list.every((x) => typeof x === 'string');
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isSum = (n) => Number.isSafeInteger(n) && n > 0;
const isId = (v) => typeof v === 'string' || v === null;
const isDay = (v) => v === null || (typeof v === 'string' && isDate(v));
const RULES = {
  rates: (v) => isRate(v.USD) && isRate(v.EUR) && (v.at === null || typeof v.at === 'string') && (v.auto === undefined || typeof v.auto === 'boolean'),
  // Неизвестные и недопустимые значения темы отсеются при чтении
  look: (v) => ('preset' in v ? typeof v.preset === 'string' && isObject(v.overrides) : isOldLook(v)),
  overview: (v) => isIds(v.order) && isIds(v.hidden),
  features: (v) => isIds(v.off),
  regular: (v) => isIds(v.no),
  small: (v) => isIds(v.no),
  prices: (v) => isIds(v.seen),
  work: (v) => Number.isInteger(v.days) && v.days >= 1 && v.days <= 31 && (v.income === null || isSum(v.income)),
  pause: (v) => isDay(v.seen),
  budget: (v) => (v.total === null || isSum(v.total)) && Number.isInteger(v.day) && v.day >= 1 && v.day <= 31 && (v.carry === null || /^\d{4}-(0[1-9]|1[0-2])$/.test(v.carry)) && isDay(v.start),
  main: (v) => isId(v.accountId),
  week: (v) => isDay(v.closed),
  aside: (v) => typeof v.whole === 'boolean',
  monthEnd: (v) => v.closed === null || /^\d{4}-(0[1-9]|1[0-2])$/.test(v.closed),
  nav: (v) => isIds(v.order) && isIds(v.hidden),
  order: (v) => isIds(v.accounts) && isIds(v.expense) && isIds(v.income) && isIds(v.templates) && isIds(v.plans),
  save: (v) => isSum(v.amount) && Number.isInteger(v.day) && v.day >= 1 && v.day <= 31 && isId(v.accountId) && isId(v.toAccountId) && isId(v.goalId)
    && (v.since === undefined || /^\d{4}-(0[1-9]|1[0-2])$/.test(v.since)),
  cushion: (v) => Number.isInteger(v.months) && v.months >= 1 && v.months <= 120 && (v.spend === null || isSum(v.spend)) && isIds(v.accounts),
};
// Каждая своя тема — отдельная запись, чтобы при объединении устройств сохранились все
export const THEME = 'theme:';
export const ownThemes = (data) => data.settings.filter((s) => s.id.startsWith(THEME)).map(({ id, value }) => ({ id, name: value.name, look: lookOf(value.look) }));

// Шаблоны операций — тоже по одному. Счёт и категорию могли удалить на другом устройстве, это не ошибка
export const TEMPLATE = 'tpl:';
const isTemplate = (v) => typeof v.name === 'string' && Boolean(v.name) && ['expense', 'income', 'transfer'].includes(v.type)
  && Number.isSafeInteger(v.amount) && v.amount >= 0 && Object.hasOwn(CURRENCIES, v.currency)
  && isId(v.accountId) && isId(v.toAccountId) && isId(v.categoryId) && typeof v.note === 'string';

// Раздел «Планы»: план откладывать, отметки об отложенном и список покупок (см. saving.js)
export const SAVE = 'save';
export const MARK = 'put:';
export const WISH = 'wish:';
const isMark = (v) => isDate(v.date) && isSum(v.amount) && Object.hasOwn(CURRENCIES, v.currency) && isId(v.goalId);
const isWish = (v) => typeof v.name === 'string' && Boolean(v.name) && isSum(v.amount) && isDate(v.added) && Number.isInteger(v.wait) && v.wait >= 0 && v.wait <= 3650
  && (v.state === 'open' || (['bought', 'no'].includes(v.state) && isDate(v.at)));

// Дни перерыва, про которые сказали «трат не было» (см. pause.js)
export const CALM = 'calm:';
const isCalm = (v) => typeof v.from === 'string' && typeof v.to === 'string' && isDate(v.from) && isDate(v.to) && v.from <= v.to;

export const isSetting = ({ id, value }) => {
  if (!value || typeof value !== 'object') return false;
  if (id.startsWith(THEME)) return typeof value.name === 'string' && Boolean(value.name) && isSetting({ id: 'look', value: value.look });
  if (id.startsWith(TEMPLATE)) return isTemplate(value);
  if (id.startsWith(MARK)) return isMark(value);
  if (id.startsWith(WISH)) return isWish(value);
  if (id.startsWith(CALM)) return isCalm(value);
  return !Object.hasOwn(RULES, id) || RULES[id](id === 'look' ? value : { ...DEFAULTS[id], ...value });
};

// Сначала то, что расставил человек, потом новое в обычном порядке
// Новое встаёт в конец, а с пометкой after — сразу за названным
export function arrange(items, order) {
  const at = new Map(order.map((id, i) => [id, i]));
  const place = (x) => {
    if (at.has(x.id)) return at.get(x.id);
    const before = items.find((y) => x.after && y.id === x.after);
    const near = before ? place(before) : order.length;
    return near < order.length ? near + 0.1 : order.length;
  };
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
