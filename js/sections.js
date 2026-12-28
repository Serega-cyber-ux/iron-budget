// Разделы и их порядок в панели.
// Карточки раздела «Планы» в обычном порядке; каждая — отдельная функция
export const PLANS = ['save', 'goals', 'cushion', 'invest', 'wishes', 'payments', 'debts', 'quiet', 'rest', 'steel'];

export const SECTIONS = [
  {
    id: 'overview',
    title: 'Обзор',
    icon: 'M3 11 12 4l9 7M5 10v10h14V10',
    empty: 'Здесь будут остатки на счетах и траты за месяц.',
  },
  {
    id: 'operations',
    title: 'Операции',
    icon: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4',
    empty: 'Здесь будут доходы, расходы и переводы.',
  },
  {
    id: 'add',
    title: 'Новая операция',
    label: 'Добавить',
    icon: 'M12 4v16M4 12h16',
  },
  {
    id: 'budget',
    title: 'Бюджет',
    needs: ['budget'],
    icon: 'M12 3a9 9 0 1 0 9 9h-9zM16 3.5A9 9 0 0 1 20.5 8H16z',
    empty: 'Задайте, сколько можно тратить в месяц на каждую категорию, и приложение посчитает сумму на день.',
  },
  {
    id: 'goals',
    title: 'Планы',
    // Одной «Закалки» мало: кто выключил все карточки, раздел обратно не получит
    needs: PLANS.filter((id) => id !== 'steel'),
    icon: 'M5 21V4h13l-3 4.5L18 13H5',
  },
  {
    id: 'more',
    title: 'Ещё',
    fixed: true, // здесь настройки, поэтому скрыть нельзя
    icon: 'M4 7h16M4 12h16M4 17h16',
  },
];

// Страницы внутри разделов: parent — раздел в панели, back — куда ведёт «Назад».
// needs — без какой функции страницы нет (хватит одной из списка)
const PAGES = [
  { id: 'edit', title: 'Операция', parent: 'operations', back: 'operations' },
  { id: 'start', title: 'Добро пожаловать', parent: 'overview' },
  { id: 'reports', title: 'Отчёты', parent: 'overview', back: 'overview', empty: 'Здесь будет, куда уходят деньги за месяц.' },
  { id: 'year', title: 'Статистика за год', parent: 'overview', back: 'reports', needs: ['year'] },
  { id: 'limits', title: 'Лимиты на месяц', parent: 'budget', back: 'budget', needs: ['budget'] },
  { id: 'goal', title: 'Цель', parent: 'goals', back: 'goals', needs: ['goals'] },
  { id: 'payment', title: 'Платёж', parent: 'goals', back: 'goals', needs: ['payments'] },
  { id: 'ahead', title: 'Будущие платежи', parent: 'goals', back: 'goals', needs: ['payments'] },
  { id: 'debt', title: 'Долг', parent: 'goals', back: 'goals', needs: ['debts'] },
  { id: 'person', title: 'Счёт с человеком', parent: 'goals', back: 'goals', needs: ['debts'] },
  { id: 'saving', title: 'Откладывать каждый месяц', parent: 'goals', back: 'goals', needs: ['save'] },
  { id: 'put', title: 'Отложить из остатка', parent: 'goals', back: 'goals', needs: ['save'] },
  { id: 'mark', title: 'Отложено', parent: 'operations', back: 'operations', needs: ['save'] },
  { id: 'invest', title: 'Инвестиции', parent: 'goals', back: 'goals', needs: ['invest'] },
  { id: 'cushion', title: 'Подушка безопасности', parent: 'goals', back: 'goals', needs: ['cushion'] },
  { id: 'phrases', title: 'Что умеет строка', parent: 'overview', back: 'overview', needs: ['quick'] },
  { id: 'buy', title: 'Могу ли я это купить?', parent: 'overview', back: 'overview', needs: ['buy'] },
  { id: 'wish', title: 'Хочу купить', parent: 'goals', back: 'goals', needs: ['wishes'] },
  { id: 'order-plans', title: 'Карточки раздела', parent: 'goals', back: 'goals', arrange: 'plans' },
  { id: 'accounts', title: 'Счета', parent: 'more', back: 'more' },
  { id: 'account', title: 'Счёт', parent: 'more', back: 'accounts' },
  { id: 'check', title: 'Сверить остаток', parent: 'more', back: 'accounts' },
  { id: 'order-accounts', title: 'Порядок счетов', parent: 'more', back: 'accounts', arrange: 'accounts' },
  { id: 'categories', title: 'Категории', parent: 'more', back: 'more' },
  { id: 'category', title: 'Категория', parent: 'more', back: 'categories' },
  { id: 'order-expense', title: 'Порядок расходов', parent: 'more', back: 'categories', arrange: 'expense' },
  { id: 'order-income', title: 'Порядок доходов', parent: 'more', back: 'categories', arrange: 'income' },
  { id: 'templates', title: 'Шаблоны', parent: 'more', back: 'more', needs: ['templates'] },
  { id: 'template', title: 'Шаблон', parent: 'more', back: 'templates', needs: ['templates'] },
  { id: 'order-templates', title: 'Порядок шаблонов', parent: 'more', back: 'templates', arrange: 'templates', needs: ['templates'] },
  { id: 'bank', title: 'monobank', parent: 'more', back: 'more', needs: ['bank'] },
  { id: 'rates', title: 'Курсы валют', parent: 'more', back: 'more' },
  { id: 'look', title: 'Оформление', parent: 'more', back: 'more' },
  { id: 'order-overview', title: 'Главный экран', parent: 'more', back: 'more', arrange: 'overview' },
  { id: 'order-nav', title: 'Панель разделов', parent: 'more', back: 'more', arrange: 'nav' },
  { id: 'lock', title: 'Код на экран', parent: 'more', back: 'more' },
  { id: 'push', title: 'Уведомления', parent: 'more', back: 'more', needs: ['push'] },
  { id: 'sync', title: 'Синхронизация', parent: 'more', back: 'more', needs: ['sync'] },
  { id: 'table', title: 'Таблица операций', parent: 'more', back: 'more' },
  { id: 'features', title: 'Функции приложения', parent: 'more', back: 'more' },
];

export const link = (page, id) => `#${page}/${encodeURIComponent(id)}`;

// Адрес вида #страница/номер
export function routeFromHash(hash) {
  const [name, ...rest] = String(hash || '').replace(/^#/, '').split('/');
  const page = [...SECTIONS, ...PAGES].find((s) => s.id === name) || SECTIONS[0];
  let item = rest.join('/');
  try { item = decodeURIComponent(item); } catch { /* оставляем как есть */ }
  return { page, tab: page.parent ?? page.id, item };
}
