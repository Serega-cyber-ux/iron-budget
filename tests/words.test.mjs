// Год с приложением: напоминание строкой, отрезки дат, подорожания, вопросы о крупном, цель и правка словами
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAsk } from '../js/ask.js';
import { parseOffer } from '../js/offer.js';
import { emptyData, validateData } from '../js/data.js';
import { putSetting } from '../js/settings.js';
import { isFiltered, noFilter, search } from '../js/stats.js';

const TODAY = '2026-12-21'; // понедельник
const base = () => putSetting('main', { accountId: 'a2' })(emptyData());
let n = 0;
const id = () => `n${n += 1}`;
const op = (date, amount, more = {}) => ({ id: id(), type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const withOps = (...operations) => validateData({ ...base(), operations });
const clean = (s) => s.replace(/\s/g, ' ');
const say = (data, line) => parseAsk(data, line, TODAY) ?? parseOffer(data, line, TODAY);
const facts = (data, line) => say(data, line)?.facts.map((f) => clean(f.join(': ')));
const done = (data, line, more = {}) => { const x = say(data, line); return validateData(x.build(data, { ...x, ...(x.needCategory ? { offerCategory: 'e4' } : {}), ...more }, id).edit(data)); };

test('«напомни оплатить» — будущий платёж, а не трата годичной давности', () => {
  const data = base();
  const plan = (line, more) => { const next = done(data, line, more); assert.equal(next.operations.length, 0, line); return next.payments.map((p) => [p.name, p.amount, p.next, p.every, p.categoryId]); };
  assert.deepEqual(plan('напомни оплатить интернет 5 января 300'), [['Интернет', 30000, '2027-01-05', 'once', 'e4']]);
  for (const [line, next] of [['напомни завтра интернет 300', '2026-12-22'], ['напомни через неделю про интернет 300', '2026-12-28'], ['напомни через 3 дня интернет 300', '2026-12-24'], ['напомни интернет 300 в пятницу', '2026-12-25'],
    ['напомни интернет 300 в понедельник', '2026-12-28'], ['напомни мне 5 числа оплатить интернет 300', '2027-01-05'], ['нагадай сплатити інтернет 300 5 січня', '2027-01-05'], ['запланируй интернет 300 на 05.01', '2027-01-05'], ['напомни интернет 300 до 25 декабря', '2026-12-25'],
    ['напомни интернет 300 1 марта 2028', '2028-03-01'], ['напомни интернет 300 через месяц', '2027-01-21'], ['напомни послезавтра интернет триста', '2026-12-23']]) {
    assert.deepEqual(plan(line)[0].slice(1, 3), [30000, next], line);
    assert.equal(plan(line)[0][0].toLowerCase().replace('і', 'и').replace('і', 'и'), 'интернет', line);
  }
  assert.equal(say(data, 'напомни интернет 300 каждый месяц 5 числа').kind, 'repeat');
  assert.match(say(data, 'напомни интернет 300').note, /день/i);
  assert.match(say(data, 'напомни оплатить интернет 5 января').note, /сумм/i);
  assert.equal(say(data, 'интернет 300 5 января'), null, 'без слова «напомни» — обычная запись');
  const off = putSetting('features', { off: ['payments'] })(data);
  assert.equal(say(off, 'напомни оплатить интернет 5 января 300').kind, 'answer', 'платежи выключены — говорим, а не записываем трату');
});

test('вопрос за отрезок, выходные и один день', () => {
  const data = withOps(op('2026-12-01', 10000), op('2026-12-15', 20000), op('2026-12-16', 40000), op('2026-12-18', 1000), op('2026-12-19', 5000), op('2026-12-20', 7000), op('2026-12-13', 300, { note: 'кофе' }), op('2026-11-30', 100000));
  for (const [line, want] of [['сколько потратил с 1 по 15 декабря', ['1 – 15 декабря: 303 ₴']], ['сколько потратил с 1 декабря по 16 декабря', ['1 – 16 декабря: 703 ₴']], ['сколько потратил с 30 ноября по 1 декабря', ['30 ноября – 1 декабря: 1 100 ₴']],
    ['сколько потратил с 16 декабря', ['С 16 декабря: 530 ₴']], ['сколько потратил с 1 по 15', ['1 – 15 декабря: 303 ₴']], ['сколько потратил за выходные', ['19 – 20 декабря: 120 ₴']], ['сколько потратил за прошлые выходные', ['19 – 20 декабря: 120 ₴']],
    ['сколько потратил 15 декабря', ['15 декабря: 200 ₴']], ['сколько потратил в пятницу', ['18 декабря: 10 ₴']], ['сколько потратил с 01.12 по 15.12', ['1 – 15 декабря: 303 ₴']], ['сколько потратил на кофе с 1 по 15 декабря', ['1 – 15 декабря: 3 ₴']], ['скільки витратив з 1 по 15 грудня', ['1 – 15 декабря: 303 ₴']],
    ['сколько потратил в ноябре', ['Ноябрь: 1 000 ₴']]]) assert.deepEqual(facts(data, line), want, line);
  assert.deepEqual(say(data, 'сколько потратил с 1 по 15 декабря').title, 'Расход');
  // В сами выходные — эти, а «прошлые» — предыдущие
  assert.deepEqual(parseAsk(data, 'сколько потратил за выходные', '2026-12-19').facts[0][0].replace(/\s/g, ' '), '19 – 20 декабря');
  assert.deepEqual(parseAsk(data, 'сколько потратил за прошлые выходные', '2026-12-19').facts[0][0].replace(/\s/g, ' '), '12 – 13 декабря');
});

test('кнопка «Записи» показывает ровно те дни, о которых спросили', () => {
  const data = withOps(op('2026-12-01', 10000), op('2026-12-15', 20000, { note: 'кофе' }), op('2026-12-19', 5000), op('2026-11-15', 700));
  const open = (line) => search(data, '2026-12', { ...noFilter(), ...parseAsk(data, line, TODAY).filter }).map((o) => o.date);
  assert.deepEqual(open('сколько потратил с 1 по 15 декабря'), ['2026-12-01', '2026-12-15']);
  assert.deepEqual(open('сколько потратил за выходные'), ['2026-12-19']);
  assert.deepEqual(open('сколько потратил в ноябре'), ['2026-11-15']);
  assert.equal(open('сколько потратил на еду').length, 4, 'срок не назван — всё время');
  assert.ok(isFiltered({ ...noFilter(), ...parseAsk(data, 'сколько потратил за выходные', TODAY).filter }));
});

test('крайние случаи дат и глаголов', () => {
  const data = withOps(op('2026-11-26', 10000), op('2026-12-04', 20000), op('2026-12-10', 700));
  assert.deepEqual(facts(data, 'сколько потратил с 25 по 5'), ['25 ноября – 5 декабря: 300 ₴']);
  assert.equal(facts(data, 'куда ушли деньги с 1 по 5 декабря')[0], 'Еда: 200 ₴');
  assert.equal(say(data, 'собрать шкаф на кухню 500'), null, 'это трата');
  assert.equal(say(data, 'собрать на море 60000 до июня').kind, 'goal');
});

test('что подорожало: и давно, и уже просмотренное', () => {
  const sub = (from, to, amount) => Array.from({ length: to - from + 1 }, (_, i) => op(`2026-${String(from + i).padStart(2, '0')}-08`, amount, { note: 'Netflix', categoryId: 'e9' }));
  const data = withOps(...sub(1, 8, 29900), ...sub(9, 12, 44900));
  for (const line of ['что подорожало', 'какие подписки подорожали', 'що подорожчало']) assert.deepEqual(facts(data, line), ['Netflix: 299 ₴ → 449 ₴'], line);
  assert.match(clean(say(data, 'что подорожало').note), /150 ₴ в месяц.*1 800 ₴ в год/);
  assert.match(say(base(), 'что подорожало').note, /не нашёл/i);
  const paid = validateData({ ...data, payments: [{ id: 'p', type: 'expense', name: 'Netflix', amount: 44900, accountId: 'a2', categoryId: 'e9', every: 'month', next: '2027-01-08', day: 8, archived: false }] });
  for (const line of ['сколько подписок', 'сколько у меня подписок', 'сколько стоят подписки в месяц']) assert.deepEqual(facts(paid, line), ['Netflix: 449 ₴ в месяц', 'Всего в месяц: 449 ₴'], line);
  assert.match(say(paid, 'сколько потратил на подписки').title, /Расход: Подписки/);
});

test('самая большая трата, самый дорогой месяц, траты больше суммы', () => {
  const data = withOps(op('2026-12-02', 90000, { note: 'куртка', categoryId: 'e6' }), op('2026-12-03', 50000, { note: 'сильпо' }), op('2026-12-04', 60000, { note: 'атб' }), op('2026-10-04', 500000, { note: 'телефон', categoryId: 'e12' }), op('2026-11-04', 10000));
  assert.deepEqual(facts(data, 'самая большая трата').slice(0, 2), ['Куртка, 2 декабря: 900 ₴', 'Атб, 4 декабря: 600 ₴']);
  for (const line of ['самая крупная трата за год', 'самые большие траты за год', 'какая самая дорогая покупка за год', 'найбільша витрата за рік']) assert.equal(facts(data, line)[0], 'Телефон, 4 октября: 5 000 ₴', line);
  assert.equal(facts(data, 'самая большая трата на еду')[0], 'Атб, 4 декабря: 600 ₴');
  for (const line of ['в каком месяце больше всего потратил', 'в каком месяце я потратил больше всего', 'самый дорогой месяц', 'у якому місяці витратив найбільше']) assert.deepEqual(facts(data, line), ['Октябрь: 5 000 ₴', 'Декабрь: 2 000 ₴', 'Ноябрь: 100 ₴'], line);
  assert.equal(facts(data, 'в каком месяце больше всего потратил на еду')[0], 'Декабрь: 1 100 ₴');
  for (const line of ['сколько потратил больше 500', 'траты больше 500', 'покажи траты больше 500', 'витрати більше 500']) assert.deepEqual(facts(data, line), ['Куртка, 2 декабря: 900 ₴', 'Атб, 4 декабря: 600 ₴', 'Всего: 1 500 ₴'], line);
  assert.equal(facts(data, 'траты больше 1000 за год').length, 2);
  assert.match(say(data, 'траты больше 5000 за год').note, /нет/);
  assert.equal(say(data, 'самая вкусная пицца 200'), null);
});

test('цель одной строкой', () => {
  const data = base();
  const goal = (line, d = data) => { const next = done(d, line); assert.equal(next.operations.length, d.operations.length); return next.goals.map((g) => [g.name, g.target, g.date, g.saved]); };
  for (const line of ['накопить 60000 на море до июня', 'хочу накопить на море 60000 до 1 июня', 'коплю на море 60 000 до июня 2027', 'цель море 60000 к июню', 'накопичити 60000 на море до червня']) assert.deepEqual(goal(line), [['Море', 6000000, '2027-06-01', 0]], line);
  assert.deepEqual(goal('накопить 60000 на машину'), [['Машина', 6000000, null, 0]]);
  assert.equal(goal('накопить 60000 на море за год')[0][2], '2027-12-21');
  assert.equal(goal('накопить 60000 на море за 6 месяцев')[0][2], '2027-06-21');
  assert.equal(goal('накопить 60000 на море до конца года')[0][2], '2026-12-31');
  assert.match(clean(say(data, 'накопить 60000 на море до июня').lines.join(' ')), /10 000 ₴ в месяц/);
  // Уже есть — обновляем, отложенное и история целы
  const old = validateData({ ...data, goals: [{ id: 'g', name: 'Море', target: 100, saved: 500000, accountId: null, date: null, log: [{ date: '2026-12-01', amount: 500000 }] }] });
  const next = done(old, 'накопить 60000 на море до июня');
  assert.deepEqual([next.goals.length, next.goals[0].saved, next.goals[0].log.length, next.goals[0].target], [1, 500000, 1, 6000000]);
  assert.match(say(data, 'накопить на море').note, /сумм/i);
  assert.equal(say(data, 'когда накоплю на море').kind, 'answer');
  assert.equal(parseOffer(data, 'море 500', TODAY), null);
});

test('исправить запись словами', () => {
  const data = withOps(op('2026-12-19', 30000, { note: 'атб' }), op('2026-12-20', 5000, { note: 'кофе' }), op('2026-12-21', 20000, { note: 'такси', categoryId: 'e2' }));
  const at = (line, i) => { const next = done(data, line); assert.equal(next.operations.length, 3); return next.operations[i]; };
  for (const line of ['исправь 300 на 350', 'поменяй атб на 350', 'исправь сумму атб на 350', 'виправ 300 на 350', 'исправь 300 грн на 350 грн']) assert.deepEqual([at(line, 0).amount, at(line, 0).base, at(line, 0).note, at(line, 0).id], [35000, 35000, 'атб', data.operations[0].id], line);
  for (const line of ['исправь на 250', 'исправь последнюю на 250', 'исправь последнюю запись на 250', 'измени сумму на 250']) assert.equal(at(line, 2).amount, 25000, line);
  assert.equal(at('поменяй атб на сильпо', 0).note, 'сильпо');
  assert.equal(at('исправь дату на вчера', 2).date, '2026-12-20');
  assert.equal(at('исправь кофе на 18 декабря', 1).date, '2026-12-18');
  assert.equal(at('исправь категорию на дом', 2).categoryId, 'e3');
  assert.equal(at('исправь категорию кофе на развлечения', 1).categoryId, 'e9');
  assert.equal(at('исправь счет на наличные', 2).accountId, 'a1');
  assert.match(clean(say(data, 'исправь 300 на 350').lines.join(' ')), /300 ₴ → 350 ₴/);
  assert.match(say(data, 'исправь 777 на 350').note, /не наш/i);
  assert.equal(say(base(), 'исправь на 350').kind, 'answer');
  assert.equal(say(data, 'поменяй 50 долларов на гривны'), null, 'это обмен');
  const debt = withOps(op('2026-12-21', 20000, { note: 'Олег', debt: 'd', categoryId: 'e12' }));
  assert.equal(say(debt, 'исправь на 350').kind, 'answer', 'долг правят в «Планах»');
});
