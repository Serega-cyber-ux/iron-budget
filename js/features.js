// Функции приложения, которые можно выключить. Выключенная пропадает из разделов,
// форм, главного экрана и напоминаний, но её записи остаются и возвращаются вместе с ней.
import { PLANS, SECTIONS } from './sections.js';
import { BLOCKS, MARK, SAVE, TEMPLATE, WISH, putSetting, setting } from './settings.js';

const count = (n) => (n ? `Сохранено записей: ${n}` : '');
export const FEATURES = [
  { id: 'budget', title: 'Бюджет', sign: 'accounts', about: 'Лимиты по категориям и сколько можно потратить сегодня.', kept: (data) => count(data.categories.filter((c) => c.limit).length) },
  { id: 'quick', title: 'Быстрый ввод', sign: 'quick', about: 'Строка «такси 240 вчера»: приложение само заполнит форму.' },
  { id: 'voice', title: 'Ввод голосом', sign: 'voice', about: 'Подсказка у строки быстрого ввода: надиктуйте трату через микрофон на клавиатуре.' },
  { id: 'receipt', title: 'Чек по фото', sign: 'receipt', about: 'Сумма и дата из QR-кода на кассовом чеке. Фото остаётся на устройстве.' },
  { id: 'templates', title: 'Шаблоны', sign: 'repeat', about: 'Кофе, проезд, обед — запись одним нажатием.', kept: (data) => count(data.settings.filter((s) => s.id.startsWith(TEMPLATE)).length) },
  { id: 'save', title: 'Откладывать каждый месяц', sign: 'save', about: 'Сумма на месяц: сколько уже отложено и сколько осталось.', kept: (data) => count(data.settings.filter((s) => s.id === SAVE || s.id.startsWith(MARK)).length) },
  { id: 'goals', title: 'Цели', sign: 'target', about: 'Накопления: сколько уже есть и сколько откладывать.', kept: (data) => count(data.goals.length) },
  { id: 'invest', title: 'Инвестиции', sign: 'income', about: 'Валюта, акции и вклады: деньги не потрачены, видно, сколько они стоят.' },
  { id: 'cushion', title: 'Подушка безопасности', sign: 'shield', about: 'На сколько месяцев хватит отложенного.' },
  { id: 'wishes', title: 'Хочу купить', sign: 'wish', about: 'Список желаний с паузой, чтобы не покупать сгоряча.', kept: (data) => count(data.settings.filter((s) => s.id.startsWith(WISH)).length) },
  { id: 'buy', title: 'Могу ли я это купить?', sign: 'ask', about: 'Впишите цену: приложение скажет, хватит ли денег и что станет с суммой на день.' },
  { id: 'work', title: 'Цена в днях работы', sign: 'clock', about: 'Рядом с желаниями и покупками видно, сколько за них работать.' },
  { id: 'payments', title: 'Будущие платежи', sign: 'due', about: 'Разовые траты, подписки и счета: сколько уйдёт и что останется.', kept: (data) => count(data.payments.length) },
  { id: 'debts', title: 'Долги', sign: 'debt', about: 'Кто кому должен и сколько осталось.', kept: (data) => count(data.debts.length) },
  { id: 'quiet', title: 'Дни без трат', sign: 'quiet', about: 'Сколько дней прошло без расходов и сколько подряд.' },
  { id: 'rest', title: 'Сколько остаётся', sign: 'income', about: 'Доход минус расход по месяцам.' },
  { id: 'steel', title: 'Закалка', sign: 'steel', about: 'Карточка в «Планах»: чем больше дней ведёте учёт, тем крепче металл.' },
  { id: 'week', title: 'Итоги недели и месяца', sign: 'chart', about: 'На «Обзоре» в начале недели и месяца: сколько потрачено за прошлые и на что.' },
  { id: 'small', title: 'На что уходит мелочь', sign: 'ask', about: 'В «Отчётах»: кофе, перекусы и другие частые небольшие траты за месяц и за год.' },
  { id: 'year', title: 'Статистика за год', sign: 'chart', about: 'Месяцы, сравнение с прошлым годом и куда уходят деньги.' },
  { id: 'currency', title: 'Валюты', sign: 'rates', about: 'Доллар и евро по вашему курсу. Уже созданные счета и записи в валюте продолжают считаться.' },
  { id: 'bank', title: 'Импорт из monobank', sign: 'bank', about: 'Операции по карте из файла или сами. Загруженное остаётся.' },
  { id: 'lock', title: 'Код на экран', sign: 'lock', about: 'Прячет приложение от посторонних глаз.' },
  { id: 'push', title: 'Уведомления', sign: 'bell', about: 'Для опытных: напоминания, когда приложение закрыто, нужен свой сервер. Если выключить, подключение к серверу сохранится.' },
  { id: 'sync', title: 'Синхронизация', sign: 'sync', about: 'Одни и те же записи на всех устройствах: файлом или через ваш сервер.' },
];

// На странице «Функции приложения» — по группам
export const GROUPS = [
  { id: 'write', title: 'Запись', ids: ['quick', 'voice', 'receipt', 'templates', 'bank', 'currency'] },
  { id: 'plans', title: 'Бюджет и планы', ids: ['budget', 'payments', 'save', 'goals', 'invest', 'cushion', 'debts', 'wishes', 'buy', 'work'] },
  { id: 'reports', title: 'Отчёты', ids: ['week', 'rest', 'small', 'year', 'quiet', 'steel'] },
  { id: 'safe', title: 'Защита и связь', ids: ['lock', 'sync', 'push'] },
];

export const isOn = (data, id) => !setting(data, 'features').off.includes(id);
// Новичку сразу показываем меньше. start — выбор стартовый: при первой встрече с устройством,
// где уже есть данные, он уступает (см. meet.js). После правки в «Функциях» отметка пропадает
export const NEWCOMER = ['invest', 'cushion', 'wishes', 'quiet', 'work', 'steel'];
export const newcomer = (data, off = NEWCOMER) => putSetting('features', { off, start: true })(data);
export const switched = (data, id, on) => {
  const off = setting(data, 'features').off.filter((x) => x !== id);
  return { off: on ? off : [...off, id] };
};

// Хватит одной включённой
export const available = (data, page) => !page.needs || page.needs.some((id) => isOn(data, id));

// Раздел называется по тому, что в нём осталось
function planTitle(data) {
  const left = PLANS.filter((id) => id !== 'steel' && isOn(data, id));
  const alone = { goals: 'Цели', payments: 'Платежи', debts: 'Долги', save: 'Копилка', cushion: 'Подушка', invest: 'Вложения', wishes: 'Покупки' };
  return (left.length === 1 && alone[left[0]]) || 'Планы';
}
export const sectionsOf = (data) => SECTIONS.filter((s) => available(data, s))
  .map((s) => (s.id === 'goals' ? { ...s, title: planTitle(data) } : s));
export const blocksOf = (data) => BLOCKS.filter((b) => available(data, b));

// Данные без выключенных функций — для напоминаний
export const active = (data) => ({
  ...data,
  payments: isOn(data, 'payments') ? data.payments : [],
  debts: isOn(data, 'debts') ? data.debts : [],
  settings: data.settings.filter((s) => (s.id !== SAVE || isOn(data, 'save')) && (s.id !== 'budget' || isOn(data, 'budget'))),
  categories: isOn(data, 'budget') ? data.categories : data.categories.map((c) => ({ ...c, limit: null })),
});
