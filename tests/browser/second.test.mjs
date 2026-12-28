// Второй месяц с приложением: то, что видно на экранах
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { emptyData } from '../../js/data.js';
import { putSetting } from '../../js/settings.js';

const SHOTS = process.env.SHOTS;
const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);
const go = async (page, id) => { await page.evaluate((x) => { location.hash = x; }, id); await settle(page); };
let n = 0;
const op = (date, amount, more = {}) => ({ id: `b${n += 1}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const day = (i) => `2026-12-${String(i).padStart(2, '0')}`;
const debt = (id, direction, amount, note) => ({ id, direction, name: 'Олег', amount, date: null, note, repaid: [], operationId: `op-${id}` });
const loan = (d) => op('2026-12-10', d.amount, { id: d.operationId, debt: d.id, type: d.direction === 'owed' ? 'expense' : 'income', categoryId: d.direction === 'owed' ? 'e9' : 'i1' });
function data() {
  const debts = [debt('d1', 'owed', 10000, 'такси'), debt('d2', 'owe', 20000, 'кино'), debt('d3', 'owed', 15000, 'обед')];
  return { ...putSetting('main', { accountId: 'a2' })(emptyData()), debts,
    payments: [{ id: 'p', type: 'expense', name: 'Телефон', amount: 200000, accountId: 'a2', categoryId: 'e9', every: 'month', next: '2027-01-21', day: 21, times: 5, archived: false }],
    operations: [op('2026-11-18', 4200000, { type: 'income', categoryId: 'i1' }), op('2026-12-18', 4200000, { type: 'income', categoryId: 'i1' }), op('2026-11-20', 30000),
      ...Array.from({ length: 21 }, (_, i) => op(day(i + 1), 20000, { note: 'сильпо' })), ...Array.from({ length: 10 }, (_, i) => op(day(i + 1), 8500, { note: 'кофе' })), ...Array.from({ length: 7 }, (_, i) => op(day(i + 1), 9000, { note: 'обед' })), ...debts.map(loan)] };
}

for (const viewport of [{ width: 430, height: 932 }, { width: 320, height: 568 }]) {
  test(`второй месяц (${viewport.width})`, async (t) => {
    const { page, errors } = await open(t, { viewport, hasTouch: true });
    await load(page, data());
    const look = async (name) => {
      await settle(page);
      assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; }), `${name}: ничего не вылезает за край`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${viewport.width}.png` });
    };
    // Сравнивать ещё не с чем
    await tab(page, 'overview');
    assert.match(await plain(page.locator('#since')), /Записи начались 18 ноября/);
    assert.equal(await page.locator('#expense-change').count(), 0);

    // Что умеет строка: нажал пример — он в строке, ничего не записано
    const help = await page.locator('#quick-help').boundingBox();
    assert.ok(help.height >= 40, 'в ссылку легко попасть');
    await page.locator('#quick-help').click();
    await page.locator('.phrase').first().waitFor();
    await look('phrases');
    const before = (await saved(page)).operations.length;
    await page.locator('.phrase', { hasText: 'пополам с Олегом' }).click();
    await page.locator('#quick').waitFor();
    assert.equal(await page.locator('#quick').inputValue(), 'такси 200 пополам с Олегом');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'quick');
    assert.equal((await saved(page)).operations.length, before);
    await look('quick-help');

    // Мелочь: продуктов нет, лишнее убирается и возвращается
    await go(page, 'reports');
    assert.match(await plain(page.locator('#small')), /Кофе.*Обед/);
    assert.ok(!/Сильпо/.test(await plain(page.locator('#small'))));
    await page.locator('#not-small summary').click();
    await page.locator('#not-small').scrollIntoViewIfNeeded();
    await look('small2');
    await click(page, 'Обед');
    await message(page, 'убрано из мелочи');
    assert.ok(!/Обед/.test(await plain(page.locator('#small'))));
    await click(page, 'Вернуть убранные: 1');
    await message(page, 'снова полный');
    assert.match(await plain(page.locator('#small')), /Обед/);

    // Зарплата в прогнозе
    await go(page, 'ahead');
    assert.match(await plain(page.locator('#ahead-income')), /Зарплата/);
    await look('income');
    await click(page, 'Добавить');
    await message(page, '«Зарплата» добавлен');
    assert.equal(await page.locator('#ahead-income').count(), 0);
    assert.match(await plain(page.locator('#content')), /Придёт по плану/);

    // Счёт с Олегом
    await go(page, 'goals');
    const row = page.locator('a[href^="#person/"]');
    assert.match(await plain(row), /Олег.*вам должны · долгов: 3.*50 ₴/);
    await row.click();
    await page.locator('#net').waitFor();
    assert.match(await plain(page.locator('#net')), /вам должны 50 ₴/);
    await look('person');
    await click(page, 'Рассчитались');
    await message(page, 'Олег: рассчитались, 50 ₴');
    assert.ok((await saved(page)).debts.every((d) => d.repaid.length === 1));
    await click(page, 'Отменить');
    await message(page, 'Отменено');
    assert.ok((await saved(page)).debts.every((d) => !d.repaid.length), 'отменяется одним нажатием');

    // Рассрочка
    await go(page, 'goals');
    assert.match(await plain(page.locator('#content')), /осталось 5, это 10 000 ₴/);
    await go(page, 'payment/p');
    assert.match(await plain(page.locator('#content')), /последний — 21 мая 2027/);
    await page.getByRole('button', { name: 'Закрыть досрочно' }).scrollIntoViewIfNeeded();
    await look('early');
    await click(page, 'Закрыть досрочно');
    await message(page, '«Телефон» закрыто');
    const now = await saved(page);
    assert.deepEqual([now.payments.map((p) => p.name), now.operations.at(-1).amount], [['Зарплата'], 1000000]);
    assert.deepEqual(errors, []);
  });
}
