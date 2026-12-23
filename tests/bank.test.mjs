import test from 'node:test';
import assert from 'node:assert/strict';
import { applyReview, bankAccount, closeGap, decode, gap, parseCsv, readStatement, review } from '../js/bank.js';
import { DataError, emptyData, validateData } from '../js/data.js';
import { putSetting } from '../js/settings.js';
import { accountBalances } from '../js/stats.js';

// Выдуманная выписка в том виде, как её выгружает банк
const HEAD = '"Дата i час операції","Деталі операції",MCC,"Сума в валюті картки (UAH)","Сума в валюті операції",Валюта,Курс,"Сума комісій (UAH)","Сума кешбеку (UAH)","Залишок після операції"';
const ROWS = [
  '"21.12.2026 14:05:33","Кав\'ярня ""Ранок""",5814,-85.00,-85.00,UAH,—,—,—,3915.00',
  '"21.12.2026 09:00:01",Uklon,4121,-240.50,-240.50,UAH,—,—,—,4000.00',
  '"20.12.2026 18:00:00","Невідомо",1234,-59.50,-59.50,UAH,—,—,—,4240.50',
  '"20.12.2026 12:00:00","Банкомат",6011,-1000.00,-1000.00,UAH,—,—,—,4300.00',
  '"19.12.2026 10:00:00","Від: Тест",4829,5300.00,5300.00,UAH,—,—,—,5300.00',
];
const CSV = [HEAD, ...ROWS].join('\r\n');
const data = () => emptyData();
const plan = (d = data(), changes = {}, items = readStatement(CSV).items) => review(d, changes, items, 'a2');
const manual = (rest) => ({ id: 'm', type: 'expense', date: '2026-12-21', amount: 8500, currency: 'UAH', base: 8500, accountId: 'a2', toAccountId: null, categoryId: 'e9', note: 'кофе', ...rest });

test('CSV: кавычки, разделители, переносы, кодировка', () => {
  assert.deepEqual(parseCsv('a;"б;""в""\nг";1\r\n\r\nд;е;2'), [['a', 'б;"в"\nг', '1'], ['д', 'е', '2']]);
  const cp = Uint8Array.from([0xc4, 0xe0, 0xf2, 0xe0]);
  assert.equal(decode(cp), 'Дата');
  for (const bad of ['%PDF-1.4', 'PK\u0003\u0004']) assert.throws(() => decode(new TextEncoder().encode(bad)), /CSV/);
});

test('выписка читается на разных языках, чужой файл — понятная ошибка', () => {
  const { currency, items } = readStatement(`\uFEFF${CSV}`);
  assert.equal(currency, 'UAH');
  assert.deepEqual(items[0], { minute: '2026-12-21T14:05', amount: -8500, note: 'Кав\'ярня "Ранок"', mcc: 5814, balance: 391500 });
  const en = 'Date and time;Description;MCC;Card currency amount, (USD);Balance\n2026-12-21 14:05:33;Shop;5411;-1 000,50;5';
  assert.deepEqual(readStatement(en), { currency: 'USD', items: [{ minute: '2026-12-21T14:05', amount: -100050, note: 'Shop', mcc: 5411, balance: 500 }] });
  assert.throws(() => readStatement('a,b\n1,2'), DataError);
  assert.throws(() => readStatement(`${CSV}\nерунда,x,1,2`), /строка 7/);
});

test('категории по коду, снятие наличных — перевод, остальное — «Другое» с пометкой', () => {
  const d = data();
  const p = plan(d);
  const name = (id) => d.categories.find((c) => c.id === id)?.name;
  assert.deepEqual(p.rows.map((r) => [r.operation.type, name(r.operation.categoryId) ?? null, r.sure]), [
    ['income', 'Другое', false], ['transfer', null, true], ['expense', 'Другое', false], ['expense', 'Транспорт', true], ['expense', 'Еда', true]]);
  assert.equal(p.rows[1].operation.toAccountId, 'a1');
  validateData(applyReview(d, p));
  const learned = { ...d, operations: [manual({ note: 'невідомо', categoryId: 'e12', date: '2026-01-01' })] };
  assert.equal(plan(learned).rows.find((r) => r.operation.note === 'Невідомо').sure, true, 'как в прошлый раз');
});

test('повторная и пересекающаяся загрузка не задваивает, одинаковые покупки в одну минуту не теряются', () => {
  const items = readStatement(CSV).items;
  const twice = [...items, items[0]];
  const once = applyReview(data(), plan(data(), {}, twice));
  assert.equal(once.operations.length, 6);
  const again = plan(once, {}, twice);
  assert.deepEqual([again.rows.length, again.same], [0, 6]);
  assert.equal(plan(once, {}, [...items].reverse()).rows.length, 0, 'порядок строк не важен');
});

test('похожая ручная запись: спросить, запомнить ответ', () => {
  const d = { ...data(), operations: [manual()] };
  const p = plan(d);
  const twin = p.rows.find((r) => r.status === 'twin');
  assert.deepEqual([twin.twin.id, twin.take], ['m', false]);
  const next = applyReview(d, p);
  assert.equal(next.operations.length, 5, 'вместо ручной вторую не добавили');
  assert.equal(next.operations[0].categoryId, 'e9');
  assert.equal(plan(next).rows.length, 0, 'больше не спрашиваем');
  twin.take = true;
  assert.equal(applyReview(d, p).operations.length, 6);
  for (const other of [{ amount: 8501, base: 8501 }, { date: '2026-12-20' }, { accountId: 'a1' }, { type: 'income', categoryId: 'i1' }]) {
    assert.ok(plan({ ...data(), operations: [manual(other)] }).rows.every((r) => r.status === 'new'), JSON.stringify(other));
  }
});

test('удалённое раньше само не возвращается', () => {
  const id = plan().rows.at(-1).operation.id;
  const p = plan(data(), { [`operations/${id}`]: -5 });
  assert.deepEqual([p.rows.at(-1).status, p.rows.at(-1).take], ['removed', false]);
  const all = Object.fromEntries(plan().rows.map((r) => [`operations/${r.operation.id}`, -5]));
  assert.ok(plan(data(), all).rows.every((r) => r.status === 'removed' && !r.take), 'даже если удалено всё — только по желанию человека');
});

test('остаток подгоняется под банк', () => {
  const p = plan();
  const after = applyReview(data(), p);
  assert.deepEqual(p.balance, { date: '2026-12-21', amount: 391500 });
  assert.equal(gap(after, p), 0);
  const d = { ...data(), operations: [manual({ date: '2026-12-01' }), manual({ id: 'z', date: '2026-12-25' })] };
  const q = plan(d);
  const fixed = closeGap(applyReview(d, q), q);
  assert.equal(gap(fixed, q), 0);
  assert.equal(accountBalances(fixed).get('a2'), 391500 - 8500, 'более поздняя трата учтена');
});

test('счёт для загрузки и валютная карта', () => {
  const d = data();
  assert.equal(bankAccount(d, 'UAH'), 'a2');
  assert.equal(bankAccount(d, 'USD'), null);
  d.accounts.push({ id: 'u', name: 'Mono USD', currency: 'USD', start: 0, archived: false });
  assert.equal(bankAccount(d, 'USD'), 'u');
  const items = [{ minute: '2026-12-21T10:00', amount: -1000, note: 'x', mcc: 5411, balance: null }];
  assert.throws(() => review(d, {}, items, 'u'), /курс USD/);
  const rated = putSetting('rates', { USD: 400000, EUR: null, at: null })(d);
  assert.equal(review(rated, {}, items, 'u').rows[0].operation.base, 40000);
  validateData(applyReview(rated, review(rated, {}, items, 'u')));
});
