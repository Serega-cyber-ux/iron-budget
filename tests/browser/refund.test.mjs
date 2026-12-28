// Честные цифры на экране: год, сумма, возврат за покупку, обмен валюты
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { emptyData } from '../../js/data.js';
import { putSetting } from '../../js/settings.js';

const SHOTS = process.env.SHOTS;
const shot = async (page, name) => { if (SHOTS) { await settle(page); await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize().width}.png` }); } };
const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const write = async (page, line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);
const wide = async (page) => { await settle(page); return page.evaluate(() => { const c = document.getElementById('content'); const edge = c.getBoundingClientRect().right; return c.scrollWidth <= c.clientWidth ? [] : [...c.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > edge + 1).map((x) => `${x.tagName}.${x.className} ${x.textContent.slice(0, 30)}`); }); };
const op = (id, date, amount, more = {}) => ({ id, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const base = (...operations) => putSetting('main', { accountId: 'a2' })({ ...emptyData(), operations: [op('in', '2026-12-01', 5000000, { type: 'income', categoryId: 'i1' }), ...operations] });

for (const viewport of [{ width: 430, height: 932 }, { width: 320, height: 568 }]) {
  test(`возврат: строкой, в форме, в отчётах (${viewport.width})`, async (t) => {
    const { page, errors } = await open(t, { viewport, hasTouch: true });
    await load(page, base(op('coat', '2026-12-05', 300000, { categoryId: 'e6', note: 'куртка' })));
    await tab(page, 'overview');
    await write(page, 'возврат куртка 1200');
    await message(page, 'Записано: возврат 1 200 ₴, Одежда');
    assert.equal(await plain(page.locator('#expense')), '1 800 ₴');
    assert.equal(await plain(page.locator('#income')), '50 000 ₴');
    await shot(page, 'refund-overview');
    await tab(page, 'operations');
    const row = page.locator('.op', { hasText: 'Возврат: Одежда' });
    assert.match(await plain(row), /Возврат куртка.*\+1 200 ₴/);
    await shot(page, 'refund-operations');
    await row.click();
    assert.equal(await page.locator('input[name="type"]:checked').inputValue(), 'refund');
    await page.locator('#refund-note').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Повторить сегодня' }).count(), 0);
    await shot(page, 'refund-form');
    assert.deepEqual(await wide(page), []);
    // Обычным доходом — и обратно отменой
    await page.locator('.segments label', { hasText: 'Доход' }).click();
    assert.equal(await page.locator('#refund-note').count(), 0);
    await page.locator('.segments label', { hasText: 'Возврат' }).click();
    await page.locator('label', { hasText: /^Спорт$/ }).click();
    await click(page, 'Сохранить');
    await page.locator('.op', { hasText: 'Возврат: Спорт' }).waitFor();
    assert.equal((await saved(page)).operations.at(-1).refund, 'e8');
    assert.deepEqual(errors, []);
  });
}

test('«Возврат» есть рядом с доходом и не мешает расходу', async (t) => {
  const { page } = await open(t);
  await load(page, base());
  await tab(page, 'operations');
  await page.evaluate(() => { location.hash = 'add'; });
  await page.locator('.segments').first().waitFor();
  assert.deepEqual(await page.locator('input[name="type"]').evaluateAll((x) => x.map((i) => i.value)), ['expense', 'income', 'transfer']);
  await page.locator('.segments label', { hasText: 'Доход' }).click();
  await page.locator('.segments label', { hasText: 'Возврат' }).click();
  await page.locator('#amount').fill('300');
  await page.locator('label', { hasText: 'Еда' }).click();
  await click(page, 'Сохранить');
  await page.locator('.op', { hasText: 'Возврат: Еда' }).waitFor();
});

test('срок и «минус» в строке', async (t) => {
  const { page } = await open(t);
  await load(page, base());
  await tab(page, 'overview');
  await write(page, 'аренда 12000 до 5 числа');
  await page.locator('#amount').waitFor();
  assert.equal(await page.locator('#amount').inputValue(), '12000');
  assert.equal(await page.locator('#note').inputValue(), 'аренда до 5 числа');
  await tab(page, 'overview');
  await write(page, 'сильпо 640 минус 100');
  await page.locator('#quick-hint', { hasText: 'Посчитал: 640 − 100 = 540' }).waitFor();
  assert.equal(await page.locator('#amount').inputValue(), '540');
});

test('«купил 50 долларов»: счёта ещё нет — предлагаем завести, есть — обмен', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 430, height: 932 } });
  await load(page, putSetting('rates', { USD: 420000, EUR: null, at: '2026-12-21', auto: false })(base()));
  await tab(page, 'overview');
  await write(page, 'купил 50 долларов');
  await message(page, 'Это обмен, а не трата');
  await shot(page, 'exchange-need');
  await click(page, 'Добавить счёт');
  await page.locator('#name').waitFor();
  assert.equal(await page.locator('#name').inputValue(), 'Доллары');
  await click(page, 'Сохранить');
  await message(page, 'Счёт «Доллары» сохранён');
  await tab(page, 'overview');
  assert.equal(await page.locator('#quick').inputValue(), 'купил 50 долларов', 'строку не надо писать заново');
  await page.locator('#quick').press('Enter');
  await page.locator('#quick-hint', { hasText: 'Это обмен' }).waitFor();
  assert.deepEqual([await page.locator('#amount').inputValue(), await page.locator('#toAmount').inputValue()], ['2100', '50']);
  await shot(page, 'exchange-form');
  await click(page, 'Сохранить');
  await page.locator('.op', { hasText: '→ Доллары' }).waitFor();
  const o = (await saved(page)).operations.at(-1);
  assert.deepEqual([o.type, o.amount, o.toAmount], ['transfer', 210000, 5000]);
  assert.deepEqual(errors, []);
});

test('год сравнивается только с того дня, с которого есть записи', async (t) => {
  const { page } = await open(t, { viewport: { width: 430, height: 932 } });
  await load(page, base(op('1', '2025-11-20', 100000), op('2', '2025-12-10', 100000), op('3', '2026-03-01', 9000000), op('4', '2026-12-02', 220000)));
  await page.evaluate(() => { location.hash = 'year'; });
  await page.locator('#year-versus').waitFor();
  assert.match(await plain(page.locator('#year-versus')), /2025 год, с 20 ноября по 21 декабря: раньше записей не было/);
  const text = await plain(page.locator('#content'));
  assert.match(text, /с 20 ноября: ↑ 10% · было 2 000 ₴/);
  assert.doesNotMatch(text, /↑ \d{3,}%|на будущее/);
  await shot(page, 'year');
});
