import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCushion, buildSave, buildWish, cushionDraft, cushionState, deposits, putAside, quietState, removeMark, restState, saveDraft, savePlan, saveState, wishReady, wishesOf } from '../js/saving.js';
import { FormError, plansWith } from '../js/edit.js';
import { active } from '../js/features.js';
import { REMIND, reminders } from '../js/remind.js';
import { DataError, readBackup, toBackup, validateData } from '../js/data.js';
import { SAVE, WISH, putSetting } from '../js/settings.js';
import { accountBalances } from '../js/stats.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-21';
function make(plan, patch = {}) {
  const data = { ...sample(), ...patch };
  data.accounts = [...data.accounts, { id: 'a3', name: 'Накопления', currency: 'UAH', start: 100000, archived: false }];
  data.goals = [{ id: 'g', name: 'Отпуск', target: 1000000, saved: 5000, accountId: null, date: null }];
  return plan ? putSetting(SAVE, { amount: 300000, day: 25, accountId: null, toAccountId: null, goalId: null, ...plan })(data) : data;
}
const toAccount = { accountId: 'a1', toAccountId: 'a3' };
const at = (data, date, amount, id) => putAside(data, amount, date, id)(data);

test('откладываю отметками: остаток, ряд месяцев, год; остаток на счетах не меняется', () => {
  let data = make({});
  assert.deepEqual([saveState(data, TODAY).left, saveState(data, TODAY).late, saveState(data, '2026-12-26').late], [300000, false, false]);
  data = at(data, '2026-10-05', 300000, '1');
  data = at(data, '2026-11-05', 1000, '2');
  assert.equal(saveState(data, TODAY).streak, 2, 'идущий месяц ряд не прерывает');
  data = validateData(at(data, TODAY, 100000, '3'));
  const s = saveState(data, TODAY);
  assert.deepEqual([s.saved, s.left, s.streak, s.year], [100000, 200000, 3, 401000]);
  assert.deepEqual(accountBalances(data), accountBalances(make({})));
  assert.deepEqual(readBackup(toBackup(data, new Date())).data, data);
  assert.equal(saveState(removeMark(s.list[0])(data), TODAY).saved, 0);
});

test('откладываю на счёт: пишется перевод, чужие переводы тоже считаются, запись на будущее — нет', () => {
  let data = validateData(at(make(toAccount), TODAY, 100000, '1'));
  const moved = data.operations.find((o) => o.id === '1');
  assert.equal(moved.type, 'transfer');
  assert.equal(accountBalances(data).get('a3'), 200000);
  data.operations.push({ ...moved, id: 'bank', amount: 50000, base: 50000 }, { ...moved, id: 'later', date: '2026-12-30' });
  assert.equal(saveState(data, TODAY).saved, 150000);
  assert.equal(plansWith(data, 'a3'), 1, 'счёт из плана нельзя удалить незаметно');
});

test('откладываю в цель: цель растёт, удаление отметки возвращает; цель удалили — просто отметки', () => {
  const data = validateData(at(make({ goalId: 'g' }), TODAY, 7000, '1'));
  assert.equal(data.goals[0].saved, 12000);
  assert.equal(removeMark(deposits(data, savePlan(data))[0])(data).goals[0].saved, 5000);
  const without = { ...data, goals: [] };
  assert.equal(saveState(without, TODAY).saved, 7000);
  validateData(at(without, TODAY, 1, '2'));
});

test('форма плана: ошибки понятные, короткий месяц — последний день', () => {
  const data = make();
  const draft = (patch) => ({ ...saveDraft(data, TODAY), amount: '3000', ...patch });
  assert.deepEqual(buildSave(data, draft({ day: '31', to: 'g:g' }), TODAY), { amount: 300000, day: 31, since: '2026-12', accountId: null, toAccountId: null, goalId: 'g' });
  assert.throws(() => buildSave(data, draft({ amount: '' })), FormError);
  assert.throws(() => buildSave(data, draft({ to: 'a:a3' })), /с какого счёта/);
  assert.throws(() => buildSave(data, draft({ to: 'a:a3', accountId: 'a3' })), FormError);
  assert.equal(saveState(make({ day: 31 }), '2027-02-10').date, '2027-02-28');
  assert.throws(() => validateData(make({ day: 0 })), DataError);
  assert.throws(() => validateData(make({ amount: 1.5 })), DataError);
});

test('напоминание: в свой день, если ещё не отложено, и только при включённой функции', () => {
  const show = (data) => reminders(active(data), { ...REMIND, monthly: 'off', limits: 'off', before: '0' }, new Date(2026, 11, 21, 10)).map((r) => `${r.id} ${r.title}`);
  assert.deepEqual(show(make({})), ['plan@2026-12-25-0 Сегодня отложить деньги: накопления', 'plan@2027-01-25-0 Сегодня отложить деньги: накопления']);
  assert.equal(show(at(make({}), TODAY, 300000, '1')).length, 1);
  assert.deepEqual(show(putSetting('features', { off: ['save'] })(make({}))), []);
});

test('подушка: средний расход законченных месяцев или своя сумма', () => {
  const data = make();
  const draft = cushionDraft(data);
  assert.deepEqual(draft.accounts, ['a3']);
  const set = (d, patch) => validateData(putSetting('cushion', buildCushion({ ...draft, ...patch }))(d));
  assert.equal(cushionState(set(data, {}), TODAY).spend, null, 'законченных месяцев с тратами нет');
  assert.deepEqual([cushionState(set(data, { spend: '400' }), TODAY).covers, cushionState(set(data, { spend: '400' }), TODAY).left], [2.5, 20000]);
  data.operations.push({ ...data.operations[1], id: 'n', date: '2026-11-03', amount: 60000, base: 60000 }, { ...data.operations[1], id: 'o', date: '2026-10-03', amount: 40000, base: 40000 });
  const s = cushionState(set(data, {}), TODAY);
  assert.deepEqual([s.spend, s.target, s.covers], [50000, 150000, 2]);
  assert.throws(() => buildCushion({ ...draft, accounts: [] }), FormError);
});

test('желания: пауза, порядок, правка не сбивает дату', () => {
  const wish = buildWish({ name: ' Наушники ', amount: '3 400', wait: '30' }, null, TODAY);
  assert.deepEqual(wish, { added: TODAY, state: 'open', name: 'Наушники', amount: 340000, wait: 30 });
  assert.equal(wishReady(wish), '2027-01-20');
  let data = putSetting(`${WISH}1`, { ...wish, state: 'no', at: TODAY })(sample());
  data = validateData(putSetting(`${WISH}2`, wish)(data));
  assert.deepEqual(wishesOf(data).map((w) => w.id), [`${WISH}2`, `${WISH}1`]);
  assert.equal(buildWish({ name: 'Н', amount: '1', wait: '0' }, wishesOf(data)[0], '2027-01-01').added, TODAY);
  assert.throws(() => validateData(putSetting(`${WISH}3`, { ...wish, state: 'no' })(data)), DataError);
});

test('дни без трат: без дней до первой записи и без будущего', () => {
  const s = quietState(sample(), '2026-12-05');
  assert.deepEqual([s.count, s.streak, s.today, s.before], [3, 3, true, 1]);
  assert.deepEqual(s.days.slice(0, 6), ['spent', 'quiet', 'quiet', 'quiet', 'now', 'none']);
  assert.equal(quietState({ ...sample(), operations: [] }, TODAY), null);
});

test('сколько остаётся: только законченные месяцы с доходом', () => {
  const data = sample();
  data.operations.push({ ...data.operations[1], id: 'n', date: '2026-11-03', amount: 600000, base: 600000 });
  assert.deepEqual(restState(data, TODAY), { list: [{ month: '2026-11', income: 500000, invested: 0, rest: -100000, share: -20 }], average: -100000, share: -20 });
  assert.equal(restState(sample(), '2026-11-30'), null);
});
