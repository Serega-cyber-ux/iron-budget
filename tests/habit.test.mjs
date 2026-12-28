// «Сегодня без трат» и дата последней копии.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sample } from './sample.mjs';
import { gaps, markQuiet, quietDay } from '../js/pause.js';
import { quietState } from '../js/saving.js';
import { REMIND, reminders } from '../js/remind.js';
import { validateData } from '../js/data.js';

const TODAY = '2026-12-21';
const op = (id, date, rest = {}) => ({ ...sample().operations[1], id, date, ...rest });

test('пустой день отмечается, считается и не мешает записать трату потом', () => {
  const data = { ...sample(), operations: [op('a', '2026-12-19')] };
  assert.equal(quietDay({ ...data, operations: [] }, TODAY), null, 'совсем новому не предлагаем');
  assert.equal(quietDay(data, TODAY), 'ask');
  const before = quietState(data, TODAY);
  const done = validateData(markQuiet(TODAY)(data));
  assert.equal(quietDay(done, TODAY), 'done');
  const after = quietState(done, TODAY);
  assert.deepEqual([after.count - before.count, after.streak - before.streak, after.days[20], after.done], [1, 1, 'quiet', true]);
  const spent = { ...done, operations: [...done.operations, op('b', TODAY)] };
  assert.equal(quietDay(spent, TODAY), null);
  assert.equal(quietState(spent, TODAY).days[20], 'spent');
  assert.equal(quietState(spent, TODAY).count, before.count, 'трата важнее отметки');
  // Доход или перевод — не трата
  assert.equal(quietDay({ ...data, operations: [op('c', TODAY, { type: 'income', categoryId: 'pay' })] }, TODAY), 'ask');
});

test('отмеченные дни не становятся перерывом в записях, вечером о них не напоминаем', () => {
  let data = { ...sample(), operations: [op('a', '2026-12-16')] };
  for (const d of ['2026-12-18', '2026-12-20', TODAY]) data = markQuiet(d)(data);
  assert.deepEqual(gaps(data, TODAY), []);
  const evening = (d) => reminders(d, { ...REMIND, daily: 'on' }, new Date(2026, 11, 21, 12)).find((r) => r.id.startsWith('daily@')).id;
  assert.equal(evening(data), 'daily@2026-12-22');
  assert.equal(evening({ ...data, settings: [] }), 'daily@2026-12-21');
});
