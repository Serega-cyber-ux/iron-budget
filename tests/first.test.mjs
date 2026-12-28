// Первые дни новичка: слова, долг строкой, чем платят, итог недели, группы функций
import test from 'node:test';
import assert from 'node:assert/strict';
import * as quick from '../js/quick.js';
import * as features from '../js/features.js';
import { nextStep, startDraft } from '../js/start-view.js';
import { emptyData, validateData } from '../js/data.js';
import { buildDebt, buildLoan, debtDraft } from '../js/plans.js';
import { putSetting } from '../js/settings.js';
import { weekReport } from '../js/week.js';
import { monthReport } from '../js/month-end.js';

const TODAY = '2026-12-21'; // понедельник
const main = (data = emptyData()) => putSetting('main', { accountId: 'a2' })(data);
const spend = (date, more = {}) => ({ id: `${date}${more.note ?? ''}`, type: 'expense', date, amount: 8500, currency: 'UAH', base: 8500, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const lend = async (text, data = main()) => (await import('../js/lend.js')).parseDebt(data, text, TODAY);

test('частые слова находят категорию', () => {
  const data = main();
  const name = (text) => { const d = quick.parseQuick(data, text, TODAY); return [data.categories.find((c) => c.id === d.categoryId)?.name, d.sure]; };
  for (const [text, category] of [['wolt 300', 'Еда'], ['волт 300', 'Еда'], ['інет 250', 'Связь'], ['инет 250', 'Связь'], ['епицентр 800', 'Дом'], ['эпицентр 800', 'Дом'], ['бытовая химия 220', 'Дом'], ['корм коту 400', 'Другое'], ['корм 400', 'Другое'], ['ветеринар 700', 'Другое'],
    ['донат 100', 'Другое'], ['штраф 340', 'Другое'], ['новая почта 95', 'Другое'], ['сигареты 120', 'Другое']]) assert.deepEqual(name(text), [category, true], text);
  // В большом магазине покупают разное: категорию подсказываем, но показываем форму
  for (const text of ['rozetka 1200', 'розетка 1200', 'olx 500']) assert.deepEqual(name(text), ['Другое', false], text);
  // Своя категория точнее «Другого»
  const own = { ...data, categories: [...data.categories, { id: 'cat', type: 'expense', name: 'Питомцы', limit: null, archived: false }] };
  assert.equal(quick.parseQuick(own, 'корм коту 400', TODAY).categoryId, 'cat');
  // Запомненное человеком важнее правил
  const past = { ...data, operations: [spend('2026-12-01', { note: 'корм', categoryId: 'e3' })] };
  assert.equal(quick.parseQuick(past, 'корм 400', TODAY).categoryId, 'e3');
  // Для выписки и «Могу купить?» запасное «Другое» — не ответ
  assert.equal(quick.guessCategory(data, 'Rozetka', 'expense'), null);
  assert.equal(quick.guessCategory(data, 'wolt', 'expense').name, 'Еда');
});

test('долг строкой: кто кому, имя, сумма', async () => {
  const at = async (text) => { const x = await lend(text); return x && [x.draft.direction, x.draft.name, x.draft.amount]; };
  for (const [text, want] of [
    ['дал в долг Саше 500', ['owed', 'Саша', '500']], ['дала взаймы Олегу 1 000', ['owed', 'Олег', '1000']], ['одолжил Пете 500', ['owed', 'Петя', '500']],
    ['одолжил у Пети 500', ['owe', 'Петя', '500']], ['взял в долг у Олега 1000', ['owe', 'Олег', '1000']], ['занял у мамы 700', ['owe', 'Мама', '700']],
    ['позичив Андрею 300', ['owed', 'Андрей', '300']], ['Саша должен 500', ['owed', 'Саша', '500']], ['я должен Свете 500', ['owe', 'Света', '500']], ['долг 500', ['owe', '', '500']],
    ['дал в долг 500 Игорю', ['owed', 'Игорь', '500']]]) assert.deepEqual(await at(text), want, text);
  for (const text of ['кофе 85', 'маме 500', 'отдал за квартиру 9000', 'вернул куртку 900', 'вернул долг Саше 500', 'подарок другу 500', '500', '']) assert.equal(await lend(text), null, text);
  const { draft } = await lend('дал в долг Саше 500 за билеты вчера с карты');
  assert.deepEqual([draft.accountId, draft.note, draft.when], ['a2', 'За билеты', '2026-12-20']);
  assert.match((await lend('долг 500')).draft.hint, /кто кому/i);
  // Запись по-прежнему проходит обычную проверку, деньги уходят в тот день, который назвали
  const data = main();
  const saved = validateData(buildLoan(data, draft, buildDebt(draft, undefined, 'd'), 'o', draft.when).edit(data));
  assert.deepEqual([saved.debts[0].amount, saved.debts[0].direction, saved.operations[0].date, saved.operations[0].type], [50000, 'owed', '2026-12-20', 'expense']);
});

test('возврат строкой открывает нужный долг; своя категория «Долги» остаётся за человеком', async () => {
  const debt = (id, direction, name) => buildDebt({ ...debtDraft(null, TODAY), direction, name, amount: '800' }, undefined, id);
  const data = { ...main(), debts: [debt('d1', 'owed', 'Саша'), debt('d2', 'owe', 'Олег')] };
  const at = async (text) => { const x = await lend(text, data); return x && [x.debt?.id, x.draft.repay?.amount]; };
  assert.deepEqual(await at('Саша вернул 500'), ['d1', '500']);
  assert.deepEqual(await at('вернул долг Олегу 300'), ['d2', '300']);
  assert.deepEqual(await at('отдал Олегу 300'), ['d2', '300']);
  assert.deepEqual(await at('Саша вернул долг'), ['d1', '800']);
  assert.equal(await at('вернул 500'), null);
  const own = { ...main(), categories: [...emptyData().categories, { id: 'x', type: 'expense', name: 'Долги', limit: null, archived: false }] };
  assert.equal(await lend('долг 500', own), null);
  const habit = { ...main(), operations: [spend('2026-12-01', { note: 'долг' })] };
  assert.equal(await lend('долг 500', habit), null, 'раньше так записывали трату');
  assert.equal(await lend('долг 500', putSetting('features', { off: ['debts'] })(main())), null, 'долги выключены');
});

test('после «Пропустить» спрашиваем только, чем платят', () => {
  const ids = (text, data = emptyData()) => quick.payWith(data, text, TODAY).map((a) => a.id);
  assert.deepEqual(ids('кофе 85'), ['a1', 'a2']);
  for (const text of ['кофе', 'кофе 85 картой', 'велосипед 5000', 'снял 1000', '']) assert.deepEqual(ids(text), [], text);
  assert.deepEqual(ids('кофе 85', main()), [], 'основной счёт уже есть');
  assert.deepEqual(ids('кофе 85', putSetting('main', { accountId: null })(emptyData())), [], 'сам выбрал «без основного»');
  // Назвал счёт сам или счёт один — спрашивать не о чем
  assert.equal(quick.parseQuick(emptyData(), 'кофе 85 картой', TODAY).sure, true);
  const one = { ...emptyData(), accounts: emptyData().accounts.slice(0, 1) };
  assert.equal(quick.parseQuick(one, 'кофе 85', TODAY).sure, true);
});

test('итог недели и месяца не появляется из-за одной вчерашней траты', () => {
  const of = (...dates) => ({ ...emptyData(), operations: dates.map((d) => spend(d)) });
  assert.equal(weekReport(of('2026-12-20'), TODAY), null);
  assert.equal(weekReport(of('2026-12-19', '2026-12-20'), TODAY), null);
  assert.equal(weekReport(of('2026-12-18', '2026-12-19', '2026-12-20'), TODAY).spent, 25500);
  assert.equal(weekReport(of('2026-12-01', '2026-12-20'), TODAY).spent, 8500, 'ведёт учёт давно');
  assert.equal(monthReport(of('2026-12-31'), '2027-01-01'), null);
  assert.equal(monthReport(of('2026-12-29', '2026-12-30', '2026-12-31'), '2027-01-01').spent, 25500);
  assert.equal(monthReport(of('2026-11-30', '2026-12-31'), '2027-01-01').spent, 8500);
});

test('каждая функция — ровно в одной группе', () => {
  assert.deepEqual(features.GROUPS.map((g) => g.title), ['Запись', 'Бюджет и планы', 'Отчёты', 'Защита и связь']);
  assert.deepEqual(features.GROUPS.flatMap((g) => g.ids).sort(), features.FEATURES.map((f) => f.id).sort());
});

test('настройка: по одному вопросу на экран', () => {
  const data = emptyData();
  const walk = (change = () => {}) => { const draft = startDraft(data); change(draft); let n = 1; while (!nextStep(data, draft)) n += 1; return n; };
  assert.equal(walk(), 5); // счета, чем платите, функции, зарплата, сумма на месяц
  assert.equal(walk((d) => { d.accounts[0].on = false; }), 4, 'счёт один — не спрашиваем, чем платите');
  assert.equal(walk((d) => { d.off = ['budget', 'payments']; }), 3);
});
