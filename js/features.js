// Функции приложения, которые можно выключить. Выключенная пропадает из разделов,
// форм, главного экрана и напоминаний, но её записи остаются и возвращаются вместе с ней.
import { SECTIONS } from './sections.js';
import { BLOCKS, TEMPLATE, setting } from './settings.js';

const count = (n) => (n ? `Сохранено записей: ${n}` : '');
export const FEATURES = [
  { id: 'budget', title: 'Бюджет', sign: 'accounts', about: 'Лимиты по категориям и сколько можно потратить сегодня.', kept: (data) => count(data.categories.filter((c) => c.limit).length) },
  { id: 'quick', title: 'Быстрый ввод', sign: 'quick', about: 'Строка «такси 240 вчера»: приложение само заполнит форму.' },
  { id: 'templates', title: 'Шаблоны', sign: 'repeat', about: 'Кофе, проезд, обед — запись одним нажатием.', kept: (data) => count(data.settings.filter((s) => s.id.startsWith(TEMPLATE)).length) },
  { id: 'goals', title: 'Цели', sign: 'target', about: 'Накопления: сколько уже есть и сколько откладывать.', kept: (data) => count(data.goals.length) },
  { id: 'payments', title: 'Регулярные платежи', sign: 'due', about: 'Подписки и счета, которые повторяются.', kept: (data) => count(data.payments.length) },
  { id: 'debts', title: 'Долги', sign: 'debt', about: 'Кто кому должен и сколько осталось.', kept: (data) => count(data.debts.length) },
  { id: 'year', title: 'Статистика за год', sign: 'chart', about: 'Месяцы, сравнение с прошлым годом и куда уходят деньги.' },
  { id: 'currency', title: 'Валюты', sign: 'rates', about: 'Доллар и евро по вашему курсу. Уже созданные счета и записи в валюте продолжают считаться.' },
  { id: 'bank', title: 'Импорт из monobank', sign: 'bank', about: 'Операции по карте из файла или по токену. Загруженное остаётся.' },
  { id: 'lock', title: 'Код на экран', sign: 'lock', about: 'Прячет приложение от посторонних глаз.' },
  { id: 'push', title: 'Уведомления', sign: 'bell', about: 'Напоминания, когда приложение закрыто. Если выключить, подключение к серверу сохранится.' },
  { id: 'sync', title: 'Синхронизация', sign: 'sync', about: 'Одни и те же записи на всех устройствах: файлом или через ваш сервер.' },
];

export const isOn = (data, id) => !setting(data, 'features').off.includes(id);
export const switched = (data, id, on) => {
  const off = setting(data, 'features').off.filter((x) => x !== id);
  return { off: on ? off : [...off, id] };
};

const PLANS = ['goals', 'payments', 'debts']; // все три живут в разделе «Цели»
// Хватит одной включённой
export const available = (data, page) => !page.needs || page.needs.some((id) => isOn(data, id));

// Раздел называется по тому, что в нём осталось
function planTitle(data) {
  const left = PLANS.filter((id) => isOn(data, id));
  if (left.includes('goals')) return 'Цели';
  return left.length > 1 ? 'Планы' : left[0] === 'payments' ? 'Платежи' : 'Долги';
}
export const sectionsOf = (data) => SECTIONS.filter((s) => available(data, s))
  .map((s) => (s.id === 'goals' ? { ...s, title: planTitle(data) } : s));
export const blocksOf = (data) => BLOCKS.filter((b) => available(data, b));

// Данные без выключенных функций — для напоминаний
export const active = (data) => ({
  ...data,
  payments: isOn(data, 'payments') ? data.payments : [],
  debts: isOn(data, 'debts') ? data.debts : [],
  categories: isOn(data, 'budget') ? data.categories : data.categories.map((c) => ({ ...c, limit: null })),
});
