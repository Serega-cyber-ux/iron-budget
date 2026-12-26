// Перерыв в записях: карточка, прогноз, «Дни без трат» и итог недели.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calm, daysWord, gaps, pauseDates, pauseNow, sawPause } from '../js/pause.js';
import { closeWeek, weekReport } from '../js/week.js';
import { forecast, usualPerDay } from '../js/forecast.js';
import { quietState } from '../js/saving.js';
import { addDays } from '../js/dates.js';
import { putSetting } from '../js/settings.js';
import { DataError, readBackup, toBackup, validateData } from '../js/data.js';
import { sample } from './sample.mjs';

let n = 0;
const op = (date, amount = 10000, categoryId = 'food', type = 'expense') => ({ id: `n${++n}`, type, date, amount, currency: 'UAH', base: amount, accountId: 'a1', categoryId, toAccountId: null, note: '' });
const make = (operations) => validateData({ ...sample(), operations });
const run = (from, count, amount) => Array.from({ length: count }, (_, i) => op(addDays(from, i), amount));
const TODAY = '2026-12-21';
// Десять дней по 100 ₴ и восемь дней тишины
const away = () => make(run('2026-12-04', 10));

test('перерыв — три дня подряд без записей, считая сегодняшний; любая запись его прерывает', () => {
  const data = away();
  assert.equal(pauseNow(data, '2026-12-15'), null);
  assert.deepEqual(pauseNow(data, '2026-12-16'), { from: '2026-12-14', to: '2026-12-16', days: 3 });
  assert.equal(pauseNow(data, TODAY).days, 8);
  assert.equal(pauseNow(make([op('2026-12-30')]), TODAY), null, 'только записи на будущее');
  assert.equal(pauseNow(make([]), TODAY), null);
  assert.equal(pauseNow(make([op('2026-12-13'), op('2026-12-19', 100, 'pay', 'income')]), TODAY), null, 'доход — тоже запись');
  const back = make([...data.operations, op(TODAY)]);
  assert.deepEqual(pauseNow(back, TODAY), { from: '2026-12-14', to: '2026-12-20', days: 7 }, 'записал сегодняшнее — спросить о пропуске ещё можно');
  assert.equal(pauseNow(back, '2026-12-22'), null);
  assert.deepEqual(gaps(back, '2026-12-22'), [{ from: '2026-12-14', to: '2026-12-20', days: 7 }]);
  assert.deepEqual([1, 2, 5, 11, 21, 22, 112].map(daysWord), ['1 день', '2 дня', '5 дней', '11 дней', '21 день', '22 дня', '112 дней']);
});

test('даты перерыва: месяц пишем один раз, если он один', () => {
  assert.equal(pauseDates({ from: '2026-12-14', to: '2026-12-20' }), '14–20 декабря');
  assert.equal(pauseDates({ from: '2026-12-28', to: '2027-01-03' }), '28 декабря – 3 января');
});

test('после действия карточка молчит до следующего перерыва', () => {
  const hidden = validateData(sawPause(TODAY)(away()));
  for (const day of [TODAY, '2026-12-22', '2027-01-15']) assert.equal(pauseNow(hidden, day), null, day);
  const some = { ...hidden, operations: [...hidden.operations, op('2026-12-16')] };
  assert.equal(pauseNow(some, TODAY), null, 'дописал часть');
  const later = { ...hidden, operations: [...hidden.operations, op(TODAY)] };
  assert.equal(pauseNow(later, '2026-12-23'), null);
  assert.deepEqual(pauseNow(later, '2026-12-24'), { from: '2026-12-22', to: '2026-12-24', days: 3 });
  const confirmed = validateData(calm(pauseNow(away(), TODAY), TODAY)(away()));
  assert.equal(pauseNow(confirmed, TODAY), null);
  assert.equal(pauseNow(confirmed, '2026-12-22'), null);
  assert.equal(pauseNow(confirmed, '2026-12-23').from, TODAY);
});

test('решения попадают в копию; неверные не принимаются', () => {
  const data = closeWeek(TODAY)(sawPause(TODAY)(calm({ from: '2026-12-14', to: TODAY }, TODAY)(away())));
  assert.deepEqual(readBackup(toBackup(data, new Date())).data.settings, data.settings);
  for (const [id, value] of [['pause', { seen: 'вчера' }], ['week', { closed: 5 }], ['calm:1', { from: '2026-12-14' }], ['calm:1', { from: '2026-12-14', to: '2026-12-01' }]]) {
    assert.throws(() => validateData(putSetting(id, value)(away())), DataError, id);
  }
});

test('прогноз: дни перерыва не занижают средний расход, пока о них ничего не известно', () => {
  const data = away();
  assert.equal(usualPerDay(data, TODAY), 10000, 'раньше выходило 56 ₴ в день');
  assert.equal(forecast(data, TODAY).usual, 100000);
  assert.equal(forecast(data, TODAY).unknown, 8);
  const none = calm(pauseNow(data, TODAY), TODAY)(data);
  assert.equal(usualPerDay(none, TODAY), 5600);
  assert.equal(forecast(none, TODAY).unknown, 0);
  const wrote = make([...data.operations, ...run('2026-12-14', 8, 20000)]);
  assert.equal(usualPerDay(wrote, TODAY), 14400);
  assert.equal(usualPerDay(sawPause(TODAY)(data), TODAY), 10000, '«Скрыть» ничего не подтверждает');
});

test('прогноз: если данных мало, говорит, чего не хватает', () => {
  assert.deepEqual(forecast(make(run('2026-12-10', 4)), TODAY).missing, { known: 4, need: 7, unknown: 8 });
  assert.deepEqual(forecast(make([op('2026-12-20')]), TODAY).missing, { known: 2, need: 7, unknown: 0 });
  assert.deepEqual(forecast(make([]), TODAY).missing, { known: 0, need: 7, unknown: 0 });
  assert.deepEqual(forecast(make(run('2026-10-01', 20)), TODAY).missing, { known: 0, need: 7, unknown: 30 }, 'перерыв дольше месяца');
});

test('«Дни без трат» не растут за счёт перерыва', () => {
  const data = make([op('2026-12-10'), op('2026-12-12'), op('2026-12-13')]);
  const s = quietState(data, TODAY);
  assert.deepEqual([s.count, s.streak, s.unknown], [1, 0, 7]);
  assert.deepEqual(s.days.slice(8, 22), ['none', 'spent', 'quiet', 'spent', 'spent', ...Array(7).fill('unknown'), 'now', 'none']);
  const sure = quietState(calm(pauseNow(data, TODAY), TODAY)(data), TODAY);
  assert.deepEqual([sure.count, sure.streak, sure.unknown], [8, 7, 0]);
  const next = quietState(make([op('2026-12-10'), op('2026-12-31'), op('2027-01-02')]), '2027-01-03');
  assert.equal(next.before, 0, 'перерыв в прошлом месяце');
});

test('итог недели: в понедельник, вторник и среду; сравнение только с полной неделей', () => {
  const data = make([op('2026-12-01'), ...run('2026-12-07', 7, 20000), ...run('2026-12-14', 7), op('2026-12-15', 5000, 'fun'), op('2026-12-16', 3000, 'other'), op('2026-12-20', 900000, 'pay', 'income'), op(TODAY, 77700)]);
  const w = weekReport(data, TODAY);
  assert.deepEqual([w.from, w.to, w.spent, w.before, w.unknown], ['2026-12-14', '2026-12-20', 78000, 140000, 0]);
  assert.deepEqual(w.top.map((x) => [x.category.id, x.total]), [['food', 70000], ['fun', 5000], ['other', 3000]]);
  assert.ok(weekReport(data, '2026-12-23'));
  assert.equal(weekReport(data, '2026-12-24'), null);
  const closed = closeWeek('2026-12-22')(data);
  assert.equal(weekReport(closed, '2026-12-23'), null);
  assert.ok(weekReport({ ...closed, operations: [...closed.operations, op('2026-12-27')] }, '2026-12-28'), 'новая неделя — новый итог');
  assert.equal(weekReport(make(run('2026-12-09', 12)), TODAY).before, null, 'прошлая неделя началась не с начала');
  const gap = weekReport(make([...run('2026-12-07', 9), op('2026-12-20')]), TODAY);
  assert.deepEqual([gap.unknown, gap.before], [4, null]);
  assert.equal(weekReport(away(), TODAY), null, 'за неделю ни одной траты');
});

test('итог недели: сколько можно в день — норма из карточки «Сегодня ещё можно»', () => {
  const data = make([op('2026-12-01', 5000000, 'pay', 'income'), ...run('2026-12-14', 7)]);
  assert.equal(weekReport(data, TODAY).perDay, Math.floor(40000 / 11 / 100) * 100);
  data.categories.forEach((c) => { c.limit = null; });
  assert.equal(weekReport(data, TODAY).perDay, null);
});
