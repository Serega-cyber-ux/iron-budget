// Пример, числа словами, чек, «могу ли купить», цена в днях работы, закалка.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sample } from './sample.mjs';
import { validateData } from '../js/data.js';
import { addDays } from '../js/dates.js';
import { demoData } from '../js/demo.js';
import { accountBalances } from '../js/stats.js';
import { allowance } from '../js/budget.js';
import { buildWork, canBuy, workPrice } from '../js/buy.js';
import { parseReceipt } from '../js/receipt.js';
import { parseQuick } from '../js/quick.js';
import { putSetting } from '../js/settings.js';
import { isOn, sectionsOf } from '../js/features.js';
import { PLANS } from '../js/sections.js';
import { levelUp, steelState } from '../js/steel.js';

const TODAY = '2026-12-21';
const quick = (text, data = sample()) => { const d = parseQuick(data, text, TODAY); return [d.amount, d.note, d.date]; };

test('числа словами: по-русски, по-украински, с копейками и датой', () => {
  for (const [line, amount, note, date = TODAY] of [
    ['такси двести сорок', '240', 'такси'], ['такси двести сорок вчера', '240', 'такси', '2026-12-20'],
    ['кава вісімдесят п’ять', '85', 'кава'], ['телефон пять тысяч двести', '5200', 'телефон'], ['телефон 5 тысяч', '5000', 'телефон'],
    ['диван сто пятьдесят тысяч', '150000', 'диван'], ['куртка полторы тысячи', '1500', 'куртка'], ['куртка тысяча', '1000', 'куртка'],
    ['жвачка пять гривен', '5', 'жвачка'], ['кофе сорок гривен пятьдесят копеек', '40,50', 'кофе'], ['кофе 40 гривен 5 копеек', '40,05', 'кофе'],
    ['такси сто два дня назад', '100', 'такси', '2026-12-19'],
  ]) assert.deepEqual(quick(line), [amount, note, date], line);
});

test('слова-числа не портят прежние строки', () => {
  assert.deepEqual(quick('два кофе 90'), ['90', 'два кофе', TODAY]);
  assert.deepEqual(quick('один кофе'), ['', 'один кофе', TODAY], 'количество — не сумма');
  assert.deepEqual(quick('сто масло 800'), ['800', 'сто масло', TODAY]);
});

test('чек: сумма и дата из ссылки налоговой, остальное не подходит', () => {
  const url = 'https://cabinet.tax.gov.ua/cashregs/check?mac=001A&date=20260904&time=1130&id=45&sm=780.00&fn=3000898168';
  assert.deepEqual(parseReceipt(url, TODAY), { amount: 78000, date: '2026-09-04', dated: true });
  assert.deepEqual(parseReceipt(url.replace('20260904', '2026-09-04').replace('780.00', '12,5'), TODAY), { amount: 1250, date: '2026-09-04', dated: true });
  assert.deepEqual(parseReceipt(url.replace('20260904', '20270101'), TODAY), { amount: 78000, date: TODAY, dated: false }, 'будущего в чеке не бывает');
  for (const bad of ['https://example.com', 'WIFI:S:x;;', '', url.replace('780.00', '0'), url.replace('780.00', '-5')]) assert.throws(() => parseReceipt(bad, TODAY), /нет суммы/, bad);
});

const world = ({ start = 1000000, limit = 310000, payments = [], settings = [] } = {}) => {
  const data = sample();
  data.accounts[0].start = start;
  data.categories.forEach((c) => { c.limit = c.id === 'food' ? limit : null; });
  return validateData({ ...data, operations: [], payments, settings });
};
const bill = { id: 'p', name: 'Аренда', type: 'expense', amount: 900000, currency: 'UAH', categoryId: 'fun', accountId: 'a1', every: 'month', next: '2026-12-25', day: 25, archived: false };

test('могу ли купить: каждый ответ и его числа', () => {
  const data = world();
  const { today } = allowance(data, TODAY);
  const verdict = (d, sum) => canBuy(d, sum, TODAY, 'food').verdict;
  assert.equal(verdict(data, today), 'today');
  assert.deepEqual([verdict(data, 50000), verdict(data, 250000), verdict(data, 400000), verdict(data, 1000100)], ['slow', 'slow', 'over', 'no']);
  // В конце месяца есть запас: норма не меняется
  assert.deepEqual([canBuy(data, 50000, '2026-12-30', 'food').verdict, canBuy(data, 50000, '2026-12-30', 'food').perDay], ['yes', 10000]);
  const slow = canBuy(data, 250000, TODAY, 'food');
  assert.deepEqual([slow.was > slow.now, slow.now], [true, 6000]);
  assert.equal(canBuy(data, 400000, TODAY, 'food').over, 90000);
  assert.equal(canBuy(data, 1000100, TODAY).missing, 100);
  const busy = canBuy(world({ payments: [bill] }), 200000, TODAY);
  assert.deepEqual([busy.verdict, busy.held, busy.missing], ['busy', 900000, 100000]);
  // Без лимитов отвечаем по свободным деньгам
  assert.deepEqual([canBuy(world({ limit: null }), 400000, TODAY).verdict, canBuy(world({ limit: null }), 400000, TODAY).left], ['yes', 600000]);
});

test('цена в днях работы', () => {
  const data = world({ settings: [{ id: 'work', value: { days: 20, income: 2000000 } }] }); // 1000 ₴ в день
  assert.deepEqual([100000, 250000, 50000, 1000, 2100000].map((x) => workPrice(data, x, TODAY)),
    ['1 день работы', '2,5 дня работы', '4 ч работы', 'меньше часа работы', '21 день работы']);
  assert.equal(workPrice(world(), 100000, TODAY), '', 'доход неизвестен — молчим');
  assert.equal(workPrice(putSetting('features', { off: ['work'] })(data), 100000, TODAY), '');
  assert.deepEqual(buildWork({ days: '22', income: '' }), { days: 22, income: null });
  assert.throws(() => buildWork({ days: '0', income: '' }), /от 1 до 31/);
  assert.throws(() => validateData(putSetting('work', { days: 0, income: null })(sample())));
});

test('закалка: дни учёта складываются, пропуски не снижают', () => {
  const op = (date) => ({ ...sample().operations[1], id: date, date });
  const days = (n) => ({ ...sample(), operations: Array.from({ length: n }, (_, i) => op(addDays(TODAY, -3 * i))) });
  assert.deepEqual([0, 6, 7, 30, 365].map((n) => steelState(days(n), TODAY).level.name), ['Руда', 'Руда', 'Железо', 'Сталь', 'Титан']);
  assert.equal(steelState(days(365), TODAY).next, null);
  assert.equal(steelState({ ...days(6), operations: [...days(6).operations, op('2027-01-05')] }, TODAY).days, 6, 'будущее не считаем');
  const quiet = putSetting('calm:x', { from: addDays(TODAY, -2), to: addDays(TODAY, -1) })(days(6));
  assert.equal(steelState(quiet, TODAY).days, 8);
  assert.equal(isOn(days(0), 'steel') && sectionsOf(putSetting('features', { off: PLANS.filter((x) => x !== 'steel') })(days(0))).some((x) => x.id === 'goals'), false, 'выключенный раздел не возвращается');
  assert.equal(levelUp(days(6), days(7), TODAY), 'Железо');
  assert.equal(levelUp(days(7), days(8), TODAY), '');
});

test('пример годится в любой день года: данные верны, сегодня можно тратить', () => {
  for (let i = 0; i < 400; i += 1) {
    const day = addDays('2026-01-01', i);
    const data = validateData(demoData(day));
    assert.ok(data.operations.every((o) => o.date <= day), day);
    assert.ok(data.payments.every((p) => p.next > day), day);
    assert.ok(Math.min(...[...accountBalances(data).values()]) > 0, `${day}: счета не в минусе`);
    assert.ok(allowance(data, day).today > 0, day);
  }
});
