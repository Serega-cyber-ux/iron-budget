// Две покупки одной строкой, лимит в вопросе, поиск записей, привычки, платежи и настройка словами
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAsk, unclear } from '../js/ask.js';
import { parseOffer, parseSeveral } from '../js/offer.js';
import { search, noFilter } from '../js/stats.js';
import { emptyData, validateData } from '../js/data.js';
import { putSetting } from '../js/settings.js';

const TODAY = '2026-12-21'; // понедельник
const base = () => putSetting('main', { accountId: 'a2' })(emptyData());
let n = 0;
const id = () => `n${n += 1}`;
const op = (date, amount, note = '', more = {}) => ({ id: id(), type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note, ...more });
const pay = (name, next, amount, more = {}) => ({ id: id(), type: 'expense', name, amount, accountId: 'a2', categoryId: 'e1', every: 'month', next, day: Number(next.slice(8)), archived: false, ...more });
const withOps = (...operations) => validateData({ ...base(), operations });
const clean = (s) => s.replace(/\s/g, ' ');
const say = (data, line) => parseAsk(data, line, TODAY) ?? parseOffer(data, line, TODAY);
const facts = (data, line) => say(data, line)?.facts.map((f) => clean(f.join(': ')));
const done = (data, line, more = {}) => { const x = say(data, line); return validateData(x.build(data, { ...x, ...more }, id).edit(data)); };
const several = (data, line, more = {}) => { const x = parseSeveral(data, line, TODAY); return x && validateData(x.build(data, { ...x, ...more }, id).edit(data)).operations.slice(data.operations.length).map((o) => [o.note, o.amount, o.date, o.accountId]); };

test('две покупки одной строкой — две записи', () => {
  const data = base();
  assert.deepEqual(several(data, 'атб 300 сильпо 200'), [['атб', 30000, TODAY, 'a2'], ['сильпо', 20000, TODAY, 'a2']]);
  assert.deepEqual(several(data, 'атб 300 такси 120 кофе 85 вчера').map((x) => x.slice(0, 3)), [['атб', 30000, '2026-12-20'], ['такси', 12000, '2026-12-20'], ['кофе', 8500, '2026-12-20']]);
  assert.deepEqual(several(data, '300 атб 200 сильпо').map((x) => x[1]), [30000, 20000]);
  assert.deepEqual(several(data, 'атб 300 грн сильпо 1 200 грн').map((x) => x[1]), [30000, 120000]);
  assert.deepEqual(several(data, 'атб 300 сильпо 200 наличными').map((x) => x[3]), ['a1', 'a1']);
  assert.deepEqual(several(data, 'атб триста сильпо двести').map((x) => x[1]), [30000, 20000]);
  const odd = parseSeveral(data, 'атб 300 абракадабра 200', TODAY);
  assert.ok(odd.needCategory);
  assert.throws(() => odd.build(data, odd, id));
  assert.equal(several(data, 'атб 300 абракадабра 200', { offerCategory: 'e2' }).length, 2);
  assert.ok(parseSeveral(withOps(op(TODAY, 30000, 'атб')), 'атб 300 сильпо 200', TODAY).lines.some((x) => /уже есть/.test(x)));
  for (const line of ['кофе 85', 'пицца 200 и кола 50', '2 кофе по 85', 'айфон 15 30000', 'айфон 15 чехол 500', 'куртка 2000 скидка 200', 'мясо 2 кг 500', 'перевод 300 карта 200', 'атб 300', 'айфон 15 300', 'купил 100 долларов 4150', 'олег 200 вернул 300', 'дал олегу 200 пете 300', 'билет 57 а 300', 'поезд 091 билет 800', 'атб 300, сильпо 200']) assert.equal(parseSeveral(data, line, TODAY), null, line);
});

test('сколько осталось лимита', () => {
  const data = withOps(op('2026-12-02', 120000));
  data.categories = data.categories.map((c) => (c.id === 'e1' ? { ...c, limit: 500000 } : c));
  for (const line of ['сколько осталось лимита на еду', 'какой лимит на еду', 'сколько осталось от лимита на еду', 'сколько потратил от лимита на еду', 'сколько осталось на еду']) assert.deepEqual(facts(data, line), ['Осталось: 3 800 ₴', 'Потрачено: 1 200 ₴ из 5 000 ₴'], line);
  assert.deepEqual(facts(putSetting('budget', { total: 2000000, day: 1, carry: null, start: null })(data), 'сколько осталось лимита'), ['Осталось: 18 800 ₴', 'Потрачено: 1 200 ₴ из 20 000 ₴']);
  assert.match(say(data, 'сколько осталось лимита на транспорт').note, /лимита нет/i);
  assert.match(say(base(), 'какой лимит').note, /лимит 20000/);
});

test('покажи и найди: записи и точный отбор', () => {
  const data = withOps(op('2026-11-02', 90000, 'куртка', { categoryId: 'e6' }), op('2026-12-18', 30000, 'атб'), op('2026-12-20', 25000, 'атб'), op('2026-12-20', 8500, 'кофе'), op('2026-12-01', 4200000, '', { type: 'income', categoryId: 'i1' }));
  const shown = (line) => search(data, '2026-12', { ...noFilter(), ...say(data, line).filter }).map((o) => o.amount).sort((a, b) => a - b);
  for (const line of ['покажи атб', 'найди атб', 'покажи траты атб', 'знайди атб', 'что купил в атб']) { assert.equal(say(data, line).title, 'Найдено записей: 2', line); assert.deepEqual(shown(line), [25000, 30000], line); }
  assert.equal(facts(data, 'покажи атб')[0], 'Атб, 20 декабря: −250 ₴');
  for (const line of ['что купил вчера', 'что я покупал вчера', 'покажи траты за вчера', 'покажи вчера']) assert.deepEqual(shown(line), [8500, 25000], line);
  assert.deepEqual(shown('найди 300'), [30000]);
  assert.deepEqual(shown('покажи доходы за декабрь'), [4200000]);
  assert.deepEqual(shown('что купил в ноябре'), [90000]);
  assert.match(say(data, 'покажи кота').note, /Не нашёл/);
  assert.equal(say(data, 'покажи остаток').title, 'Остаток');
  assert.match(say(data, 'покажи траты больше 500').title, /больше 500/);
});

test('привычки: последний раз, сколько раз, как часто, средний чек', () => {
  const data = withOps(op('2026-11-02', 90000, 'куртка', { categoryId: 'e6' }), op('2026-12-10', 20000, 'атб'), op('2026-12-15', 30000, 'атб'), op('2026-12-20', 25000, 'атб'), op('2026-12-20', 5000, '', { type: 'income', categoryId: 'i1', refund: 'e6' }));
  for (const line of ['когда последний раз покупал куртку', 'когда я в последний раз купил куртку', 'коли останній раз купував куртку']) assert.deepEqual(facts(data, line), ['Последний раз: 2 ноября, 49 дней назад', 'Сумма: 900 ₴'], line);
  assert.deepEqual(facts(data, 'когда последний раз был в атб'), ['Последний раз: 20 декабря, вчера', 'Сумма: 250 ₴', 'До этого: 15 декабря, 300 ₴']);
  assert.deepEqual(facts(data, 'сколько раз был в атб'), ['Декабрь: 3 раза', '2026 год: 3 раза']);
  assert.equal(facts(data, 'сколько раз был в атб в ноябре')[0], 'Ноябрь: 0 раз');
  assert.deepEqual(facts(data, 'средний чек в атб'), ['Средний чек: 250 ₴', 'Покупок: 3']);
  assert.equal(facts(data, 'средний чек')[0], 'Средний чек: 412,50 ₴');
  assert.equal(facts(data, 'как часто хожу в атб')[0], 'В среднем: раз в 5 дней');
  assert.match(say(data, 'когда последний раз покупал слона').note, /слона/);
});

test('что оплатить', () => {
  const data = validateData({ ...base(), payments: [pay('Интернет', '2026-12-22', 30000), pay('Аренда', '2026-12-25', 1000000), pay('Netflix', '2027-01-08', 34900), pay('Свет', '2026-12-18', 50000), pay('Зарплата', '2026-12-23', 100, { type: 'income', categoryId: 'i1' })] });
  assert.deepEqual(facts(data, 'что оплатить завтра'), ['Интернет, 22 декабря: 300 ₴']);
  for (const line of ['какие платежи на этой неделе', 'что нужно оплатить на этой неделе', 'які платежі на цьому тижні']) assert.deepEqual(facts(data, line), ['Свет, ждёт с 18 декабря: 500 ₴', 'Интернет, 22 декабря: 300 ₴', 'Аренда, 25 декабря: 10 000 ₴', 'Всего: 10 800 ₴'], line);
  assert.equal(facts(data, 'что оплатить на следующей неделе').length, 0);
  assert.deepEqual(facts(data, 'какие платежи в январе').at(-1), 'Всего: 11 149 ₴');
  assert.deepEqual(facts(data, 'когда платить за интернет'), ['Интернет, 22 декабря: 300 ₴']);
  assert.match(say(data, 'когда платить за слона').note, /слона/);
  assert.match(say(base(), 'какие платежи').note, /«напомни/);
  assert.match(say(putSetting('features', { off: ['payments'] })(data), 'какие платежи').note, /выключен/i);
  assert.equal(say(base(), 'оплатить интернет 300'), null, 'это трата');
});

test('настройка словами', () => {
  const data = withOps(op('2026-12-18', 30000, 'атб'), op('2026-12-20', 25000, 'атб'), op('2026-12-20', 8500, 'кофе'), op('2026-12-21', 100, 'атб', { debt: 'd', type: 'transfer', categoryId: null, toAccountId: 'a1', debt: undefined }));
  delete data.operations[3].debt;
  const cats = (d, type = 'expense') => d.categories.filter((c) => c.type === type).map((c) => c.name);
  assert.ok(cats(done(data, 'добавь категорию кот')).includes('Кот'));
  assert.ok(cats(done(data, 'создай категорию дохода аренда')).length === cats(data).length);
  assert.ok(cats(done(data, 'создай категорию дохода сдача гаража'), 'income').includes('Сдача гаража'));
  assert.match(say(data, 'добавь категорию еда').note, /уже есть/);
  const hidden = { ...data, categories: data.categories.map((c) => (c.id === 'e1' ? { ...c, archived: true } : c)) };
  assert.equal(done(hidden, 'добавь категорию еда').categories.find((c) => c.id === 'e1').archived, false);
  assert.ok(done(data, 'создай счёт приват').accounts.some((a) => a.name === 'Приват' && a.currency === 'UAH' && a.start === 0));
  assert.ok(done(data, 'создай счёт заначка в долларах').accounts.some((a) => a.name === 'Заначка' && a.currency === 'USD'));
  for (const line of ['переименуй еда в продукты', 'переименуй категорию еда в продукты', 'переименуй еду на продукты']) { const next = done(data, line); assert.equal(next.categories.find((c) => c.id === 'e1').name, 'Продукты', line); assert.deepEqual(next.operations, data.operations); }
  assert.equal(done(data, 'переименуй карту в моно').accounts.find((a) => a.id === 'a2').name, 'Моно');
  assert.match(say(data, 'переименуй еду в транспорт').note, /уже есть/);
  assert.match(say(data, 'переименуй слона в кота').note, /нет/);
  const moved = done(data, 'перенеси атб в транспорт');
  assert.deepEqual(moved.operations.map((o) => o.categoryId), ['e2', 'e2', 'e1', null]);
  assert.match(clean(say(data, 'перенеси атб в транспорт').title), /2 записи/);
  assert.match(say(data, 'перенеси атб в слона').note, /добавь категорию/);
  for (const line of ['перенеси 500 на карту', 'добавь кофе 85', 'новый телефон 9000']) assert.equal(say(data, line), null, line);
});
