import test from 'node:test';
import assert from 'node:assert/strict';
import { putSetting } from '../js/settings.js';
import * as saving from '../js/saving.js';
import { FormError, remove } from '../js/edit.js';
import { DataError, readBackup, toBackup, validateData } from '../js/data.js';
import { totals } from '../js/stats.js';
import { allowance } from '../js/budget.js';
import { parseAsk as askAnswer } from '../js/ask.js';
import { sample } from './sample.mjs';

const TODAY = '2026-12-24';
const op = (id, type, date, amount, categoryId, rest = {}) => ({ id, type, date, amount, currency: 'UAH', base: amount, accountId: 'a1', categoryId, toAccountId: null, note: '', ...rest });
// План 5 000 ₴ до 1-го числа; доход 20 000 ₴, расход 12 000 ₴ — в остатке месяца 8 000 ₴
function make(plan = {}, spent = 1200000) {
  const data = sample();
  data.accounts.push({ id: 'box', name: 'Копилка', currency: 'UAH', start: 0, archived: false });
  data.operations = [op('i', 'income', '2026-12-02', 2000000, 'pay'), op('e', 'expense', '2026-12-03', spent, 'food')];
  return putSetting('save', { amount: 500000, day: 1, accountId: null, toAccountId: null, goalId: null, ...plan })(data);
}

test('срок — конец месяца, а не число из плана', () => {
  const s = saving.saveState(make(), TODAY);
  assert.deepEqual([s.date, s.late], ['2026-12-31', false]);
});

const draftOf = (data, patch = {}) => ({ ...saving.putDraft(data, TODAY), ...patch });
const put = (data, patch, id = 'n') => validateData(saving.buildPut(data, draftOf(data, patch), id, TODAY).edit(data));

test('просрочка — только за закончившийся месяц, в котором план уже был', () => {
  const january = (plan) => saving.saveState(make(plan), '2027-01-02');
  assert.deepEqual([january().late, january().missed], [true, { date: '2026-12-31', left: 500000 }]);
  assert.equal(january({ since: '2027-01' }).late, false);
  assert.equal(saving.saveState(put(make(), {}), '2027-01-02').late, false);
  assert.equal(saving.buildSave(make(), saving.saveDraft(make({ since: '2026-12' }), '2027-03-01'), '2027-03-01').since, '2026-12', 'правка плана начало не двигает');
  assert.throws(() => validateData(make({ since: 'давно' })), DataError);
  validateData(make());
});

test('остаток месяца: доход − расход − отложенное; сумма по умолчанию — меньшее из плана и остатка', () => {
  const data = make();
  assert.equal(saving.monthRest(data, '2026-12').rest, 800000);
  assert.deepEqual([draftOf(data).how, draftOf(data).amount], ['plan', '5000']);
  const less = make({}, 1700000);
  assert.deepEqual([draftOf(less).how, draftOf(less).amount], ['rest', '3000']);
  const minus = make({}, 2100000);
  assert.deepEqual([saving.saveState(minus, TODAY).rest, saving.saveState(minus, TODAY).over], [0, 100000]);
  assert.deepEqual([draftOf(minus).how, draftOf(minus).amount], ['own', '']);
  const done = put(data, {});
  assert.equal(saving.monthRest(done, '2026-12').rest, 300000);
  assert.deepEqual([saving.saveState(done, TODAY).saved, saving.saveState(done, TODAY).streak, saving.saveState(done, TODAY).year], [500000, 1, 500000]);
  assert.equal(totals(done.operations).expense, 1200000, 'это не расход');
  assert.deepEqual(readBackup(toBackup(done, new Date())).data, done);
});

test('больше остатка — предупреждение, со второго нажатия можно', () => {
  const data = make();
  const draft = draftOf(data, { amount: '9000' });
  const go = () => saving.buildPut(data, draft, 'n', TODAY);
  assert.throws(go, /Свободно только 8.000.₴/);
  draft.amount = '9500';
  assert.throws(go, FormError, 'другую сумму подтверждаем заново');
  assert.equal(go().amount, 950000);
  assert.equal(put(data, { amount: '8000' }).settings.length, 2, 'ровно остаток — без вопросов');
  assert.throws(() => put(make({}, 2100000), { amount: '1' }), /Свободно только 0/);
  // Месяц берётся из даты: в ноябре остатка нет
  assert.throws(() => put(data, { amount: '100', date: '2026-11-30' }), FormError);
});

test('переводом на счёт: уменьшает остаток один раз; удаление операции возвращает', () => {
  const data = make({ accountId: 'a1', toAccountId: 'box' });
  const done = put(data, {});
  assert.deepEqual([done.operations.at(-1).type, saving.monthRest(done, '2026-12').rest], ['transfer', 300000]);
  assert.equal(saving.savedMarks(done).length, 0);
  assert.equal(saving.monthRest(remove('operations', 'n')(done), '2026-12').rest, 800000);
  // Копилка — счёт вложений: деньги не вычитаются дважды
  const invest = { ...done, accounts: done.accounts.map((a) => (a.id === 'box' ? { ...a, kind: 'invest' } : a)) };
  assert.deepEqual([saving.monthRest(invest, '2026-12').rest, saving.monthRest(invest, '2026-12').invested], [300000, 0]);
});

test('отметка видна в операциях, удаление возвращает сумму в остаток и в цель', () => {
  const data = make({ goalId: 'g' });
  data.goals = [{ id: 'g', name: 'Отпуск', target: 1000000, saved: 0, accountId: null, date: null }];
  const done = put(data, {});
  const [row] = saving.savedMarks(done);
  assert.deepEqual([row.amount, row.note, row.type], [500000, 'Отложено: Отпуск', 'transfer']);
  const back = saving.removeMark(saving.markOf(done, row.id))(done);
  assert.deepEqual([saving.monthRest(back, '2026-12').rest, back.goals[0].saved], [800000, 0]);
  assert.equal(saving.savedMarks(putSetting('features', { off: ['save'] })(done)).length, 0);
});

test('накопления в валюте: остаток пересчитан по курсу, без курса не ограничиваем', () => {
  const data = make({ goalId: 'g', amount: 10000 });
  data.goals = [{ id: 'g', name: 'Доллары', target: 1000000, saved: 0, accountId: null, date: null, currency: 'USD' }];
  assert.equal(saving.saveState(data, TODAY).rest, null);
  assert.equal(put(data, { amount: '900' }).goals[0].saved, 90000);
  const rated = putSetting('rates', { USD: 400000 })(data);
  assert.equal(saving.saveState(rated, TODAY).rest, 20000);
  assert.equal(saving.monthRest(put(rated, {}), '2026-12').rest, 400000);
});

test('подсказка об остатке — в последние пять дней, пока план не выполнен', () => {
  const ending = (data, day) => saving.saveState(data, day).ending;
  assert.deepEqual([ending(make(), '2026-12-26'), ending(make(), '2026-12-27'), ending(make(), '2026-12-31')], [false, true, true]);
  assert.equal(ending(put(make(), {}), '2026-12-31'), false);
  assert.equal(ending(make({}, 2100000), '2026-12-31'), false);
});

test('дневная норма не предлагает потратить отложенное', () => {
  const data = make({}, 1500000);
  data.categories = data.categories.map((c) => (c.id === 'food' ? { ...c, limit: 9000000 } : c));
  const before = allowance(data, TODAY);
  const after = allowance(put(data, { amount: '4000' }), TODAY);
  assert.deepEqual([before.norm, after.norm], [62500, 12500]);
});

// Снимок с телефона: 1 января, на счетах 7 639 ₴, а за декабрь доходы минус расходы — только 4 990 ₴
const NEW_YEAR = '2027-01-01';
const older = (plan) => { const data = make(plan, 1501000); data.accounts[0].start = 264900; return data; };
const late = (data, patch = {}) => saving.buildPut(data, { ...saving.putDraft(data, NEW_YEAR), date: '2026-12-31', ...patch }, 'n', NEW_YEAR);

test('отложить за прошлый месяц можно всё, что лежало на счетах, а не только доход минус расход', () => {
  const data = older();
  assert.equal(saving.monthRest(data, '2026-12').rest, 499000, 'итог самого месяца прежний');
  assert.equal(saving.putChoices(data, { date: '2026-12-31' }, NEW_YEAR).rest, 763900);
  assert.equal(saving.saveState(data, NEW_YEAR).rest, 763900, 'и в новом месяце деньги не пропали');
  const draft = saving.putDraft(data, NEW_YEAR);
  assert.deepEqual([draft.how, draft.amount], ['plan', '5000']);
  const done = validateData(late(data).edit(data)); // без предупреждения
  assert.equal(saving.putChoices(done, { date: '2026-12-31' }, NEW_YEAR).rest, 263900);
  assert.equal(saving.saveState(done, NEW_YEAR).late, false);
  assert.throws(() => late(done, { amount: '3000', how: 'own' }), /только 2.639.₴/);
});

test('если деньги с тех пор потратили, отложить можно только то, что есть сейчас', () => {
  const data = older();
  data.operations.push(op('jan', 'expense', NEW_YEAR, 600000, 'food'));
  assert.equal(saving.putChoices(data, { date: '2026-12-31' }, NEW_YEAR).rest, 163900);
  // А январская зарплата — это деньги января
  const paid = older();
  paid.operations.push(op('pay', 'income', NEW_YEAR, 3000000, 'pay'));
  assert.equal(saving.putChoices(paid, { date: '2026-12-31' }, NEW_YEAR).rest, 763900);
  assert.equal(saving.putChoices(paid, { date: NEW_YEAR }, NEW_YEAR).rest, 3763900);
});

test('отложенное в прошлом месяце не становится свободным в новом', () => {
  const limited = (data) => ({ ...data, categories: data.categories.map((c) => (c.id === 'food' ? { ...c, limit: 9000000 } : c)) });
  const data = limited(older());
  const done = limited(late(data).edit(data));
  assert.deepEqual([saving.setAside(data), saving.setAside(done)], [0, 500000]);
  assert.deepEqual([allowance(data, NEW_YEAR).norm, allowance(done, NEW_YEAR).norm], [24600, 8500]);
  assert.equal(allowance(saving.removeMark(saving.markOf(done, 'put:n'))(done), NEW_YEAR).norm, 24600, 'удалили — деньги снова свободны');
  assert.equal(saving.setAside(putSetting('features', { off: ['save'] })(done)), 0);
  // Переводом на обычный счёт — так же; сняли со счёта — отложенного стало меньше
  const moved = older({ accountId: 'a1', toAccountId: 'box' });
  const there = late(moved).edit(moved);
  assert.equal(saving.setAside(there), 500000);
  assert.equal(saving.setAside({ ...there, operations: [...there.operations, op('out', 'expense', NEW_YEAR, 200000, 'food', { accountId: 'box' })] }), 300000);
  assert.equal(saving.setAside({ ...there, accounts: there.accounts.map((a) => (a.id === 'box' ? { ...a, kind: 'invest' } : a)) }), 0, 'вложения и так не в остатке');
  // В цель: взяли из цели или закрыли её — столько и свободно
  const goal = { id: 'g', name: 'Отпуск', target: 1000000, saved: 0, accountId: null, date: null };
  const aim = { ...older({ goalId: 'g' }), goals: [goal] };
  const kept = late(aim).edit(aim);
  assert.equal(saving.setAside(kept), 500000);
  assert.equal(saving.setAside({ ...kept, goals: [{ ...kept.goals[0], saved: 100000 }] }), 100000);
  assert.equal(saving.setAside({ ...kept, goals: [] }), 0);
});

test('трата, записанная на будущее, уже занимает деньги, а будущий доход — ещё нет', () => {
  const data = older();
  data.operations.push(op('f', 'expense', '2027-01-20', 100000, 'food'));
  assert.equal(saving.putChoices(data, { date: NEW_YEAR }, NEW_YEAR).rest, 663900);
  const paid = older();
  paid.operations.push(op('f', 'income', '2027-01-20', 100000, 'pay'));
  assert.equal(saving.putChoices(paid, { date: NEW_YEAR }, NEW_YEAR).rest, 763900);
});

test('остаток: свободные деньги, отложенное отдельно; кто хочет, видит все деньги', () => {
  const data = older();
  assert.deepEqual(saving.purse(data), { all: 763900, aside: 0, free: 763900, shown: 763900 });
  const done = late(data).edit(data);
  assert.deepEqual(saving.purse(done), { all: 763900, aside: 500000, free: 263900, shown: 263900 });
  const whole = putSetting('aside', { whole: true })(done);
  assert.equal(saving.purse(validateData(whole)).shown, 763900);
  assert.deepEqual(readBackup(toBackup(whole, new Date())).data, whole);
  assert.throws(() => validateData(putSetting('aside', { whole: 'да' })(done)), DataError);
  // Отложенное уже потратили: «Остаток» не уходит в минус, а настоящий минус виден
  const spent = (sum) => saving.purse({ ...done, operations: [...done.operations, op('z', 'expense', NEW_YEAR, sum, 'food')] });
  assert.deepEqual(spent(463900), { all: 300000, aside: 300000, free: 0, shown: 0 });
  assert.equal(spent(773900).shown, -10000);
  const answer = (d) => askAnswer(d, 'сколько осталось', NEW_YEAR).facts.map(([name, sum]) => `${name} ${sum.replace(/\s/g, '')}`);
  assert.deepEqual(answer(done), ['Свободно 2639₴', 'Отложено 5000₴', 'Всего на счетах 7639₴']);
  assert.deepEqual(answer(data), ['Сейчас 7639₴']);
});
