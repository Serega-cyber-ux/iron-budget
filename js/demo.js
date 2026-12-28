// «Посмотреть на примере»: выдуманные данные только в памяти. Настоящие записи при этом не читаются и не меняются.
import { addDays, dayOf, monthOf, nextDate } from './dates.js';
import { SCHEMA, emptyData } from './data.js';
import { KEY } from './store.js';
import { putSetting, setting } from './settings.js';
import { putLimits } from './edit.js';

const DEMO = 'iron-budget:demo'; // живёт до закрытия приложения
export const inDemo = (win) => { try { return win.sessionStorage.getItem(DEMO) === '1'; } catch { return false; } };
export function setDemo(win, on) {
  if (on) win.sessionStorage.setItem(DEMO, '1');
  else win.sessionStorage.removeItem(DEMO);
}

// Хранилище, о котором телефон забудет
export function memory(start = {}) {
  const map = new Map(Object.entries(start));
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); } };
}
export function memoryIdb() {
  const map = new Map();
  return { get: async (k) => map.get(k), set: async (k, v) => { map.set(k, v); } };
}
export const demoStorage = (today) => memory({ [KEY]: JSON.stringify({ rev: 1, schema: SCHEMA, data: demoData(today) }) });

const DAYS = 100;
// [раз в сколько дней, сдвиг, категория, что, суммы по кругу в гривнах]
const HABITS = [
  [2, 0, 'Еда', 'продукты', [320, 410, 275, 380, 290]],
  [1, 0, 'Транспорт', 'проезд', [30, 60, 30, 30, 90]],
  [3, 1, 'Еда', 'кофе', [85, 95, 70]],
  [7, 2, 'Развлечения', 'кино', [240, 380, 190]],
  [11, 5, 'Здоровье', 'аптека', [310, 145]],
  [17, 9, 'Одежда', 'одежда', [1250, 890]],
  [23, 4, 'Подарки', 'подарок', [600, 450]],
];
const BILLS = [[3, 'Дом', 'Аренда', 9000], [10, 'Связь', 'Интернет', 250], [12, 'Подписки', 'Музыка', 149]];
const PAYDAY = 5;
const SALARY = 32000;

export function demoData(today) {
  let data = emptyData();
  const [cash, card, box] = data.accounts;
  Object.assign(cash, { start: 500000 });
  Object.assign(card, { start: 1850000 });
  Object.assign(box, { start: 1200000 });
  const kind = (name, type = 'expense') => data.categories.find((c) => c.type === type && c.name === name);
  const pay = data.categories.find((c) => c.type === 'income');
  const operations = [];
  const add = (date, type, amount, category, note, account = card, to = null, more = {}) => operations.push({
    id: `demo${operations.length + 1}`, type, date, amount: amount * 100, currency: 'UAH', base: amount * 100, accountId: account.id, categoryId: category?.id ?? null, toAccountId: to?.id ?? null, note, ...more });
  for (let i = DAYS; i >= 0; i--) {
    const date = addDays(today, -i);
    const n = Math.round(Date.parse(date) / 86400000); // у каждого дня свой номер, поэтому пример не прыгает
    if (dayOf(date) === PAYDAY) { add(date, 'income', SALARY, pay, ''); add(date, 'transfer', 3000, null, '', card, box); }
    BILLS.forEach(([day, category, note, amount]) => { if (dayOf(date) === day) add(date, 'expense', amount, kind(category), note, card, null, { plan: true }); });
    if (!i) continue; // сегодня ещё не потрачено ничего
    for (const [every, shift, category, note, sums] of HABITS) {
      if (n % every === shift % every) add(date, 'expense', sums[Math.floor(n / every) % sums.length], kind(category), note, note === 'кофе' ? cash : card);
    }
  }
  const next = (day) => { const at = `${monthOf(today)}-${String(day).padStart(2, '0')}`; return at > today ? at : nextDate(at, 'month', day); };
  const payment = (id, name, type, amount, category, day) => ({ id, name, type, amount: amount * 100, currency: 'UAH', categoryId: category.id, accountId: card.id, every: 'month', next: next(day), day, archived: false });
  data = {
    ...data,
    operations,
    payments: [payment('demo-pay', 'Зарплата', 'income', SALARY, pay, PAYDAY), ...BILLS.map(([day, category, name, amount], i) => payment(`demo-bill${i}`, name, 'expense', amount, kind(category), day))],
    goals: [{ id: 'demo-goal', name: 'Отпуск', target: 4000000, saved: 0, accountId: box.id, date: addDays(today, 200) }],
    debts: [{ id: 'demo-debt', name: 'Друг', direction: 'owed', amount: 150000, currency: 'UAH', date: addDays(today, 9), note: '', repaid: [] }],
  };
  const limits = new Map([['Еда', 7500], ['Транспорт', 1800], ['Дом', 9000], ['Развлечения', 1800], ['Связь', 300], ['Одежда', 2000]].map(([name, sum]) => [kind(name).id, sum * 100]));
  data = putSetting('budget', { ...setting(data, 'budget'), total: 2600000 })(putLimits(limits)(data));
  data = putSetting('main', { accountId: card.id })(data);
  return putSetting('wish:demo', { name: 'Наушники', amount: 420000, added: addDays(today, -9), wait: 30, state: 'open' })(data);
}
