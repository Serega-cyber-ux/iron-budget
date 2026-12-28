// Строка отвечает на вопросы и записывает сразу несколько вещей; подорожания и мелочь
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, openGroups, settle, tab } from './helpers.mjs';
import { emptyData } from '../../js/data.js';
import { putSetting } from '../../js/settings.js';

const SHOTS = process.env.SHOTS;
const shot = async (page, name) => { if (SHOTS) { await settle(page); await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize().width}.png` }); } };
const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const write = async (page, line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);
const narrow = async (page) => { await settle(page); return page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; }); };
let n = 0;
const op = (date, amount, more = {}) => ({ id: `b${n += 1}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const base = (...operations) => putSetting('main', { accountId: 'a2' })({ ...emptyData(), operations: [op('2026-12-01', 5000000, { type: 'income', categoryId: 'i1' }), ...operations] });

for (const viewport of [{ width: 430, height: 932 }, { width: 320, height: 568 }]) {
  test(`вопрос, пополам, каждый месяц, отложил (${viewport.width})`, async (t) => {
    const { page, errors } = await open(t, { viewport, hasTouch: true });
    await load(page, { ...base(op('2026-12-02', 8500, { note: 'кофе' }), op('2026-03-02', 8500, { note: 'кофе' })), goals: [{ id: 'g', name: 'Отпуск', target: 1000000, saved: 0, accountId: null, date: null }] });
    await tab(page, 'overview');
    await write(page, 'сколько потратил на кофе');
    assert.match(await plain(page.locator('#offer')), /Расход: кофе.*Декабрь85 ₴.*2026 год170 ₴/);
    assert.ok(await narrow(page));
    const box = await page.locator('#offer').boundingBox();
    const nav = await page.locator('nav').boundingBox();
    assert.ok(box.y + box.height <= nav.y + 1, 'ответ не спрятан под нижней панелью');
    await shot(page, 'answer');
    await click(page, 'Записи');
    await page.locator('#results .op').nth(1).waitFor();
    assert.equal(await page.locator('#results .op').count(), 2);

    await tab(page, 'overview');
    await write(page, 'такси 200 пополам с Олегом');
    await page.locator('#offer', { hasText: 'Олег' }).waitFor();
    await shot(page, 'split');
    assert.ok(await narrow(page));
    await click(page, 'Записать');
    await message(page, 'Записано: своя часть 100 ₴, в долг 100 ₴');
    let data = await saved(page);
    assert.deepEqual([data.operations.length, data.debts[0].name, data.debts[0].amount], [5, 'Олег', 10000]);
    await click(page, 'Отменить');
    await message(page, 'Отменено');
    data = await saved(page);
    assert.deepEqual([data.operations.length, data.debts.length], [3, 0], 'одно «Отменить» убирает всё');

    await write(page, 'обед 300 на троих');
    await page.locator('#offerName').waitFor();
    await click(page, 'Записать');
    await page.locator('#offer [role="alert"]', { hasText: 'Кто вернёт' }).waitFor();
    await page.locator('#offerName').fill('Друзья');
    await page.locator('#offerName').press('Enter');
    await message(page, 'Записано: своя часть 100 ₴, в долг 200 ₴');

    await write(page, 'netflix 349 каждый месяц');
    await page.locator('#offer', { hasText: 'следующий раз — 21 января' }).waitFor();
    await shot(page, 'repeat');
    await click(page, 'Записать');
    await message(page, 'платёж «Netflix» — каждый месяц');
    assert.equal((await saved(page)).payments[0].next, '2027-01-21');

    await write(page, 'отложил на отпуск 2000');
    await page.locator('#offer', { hasText: 'станет 2 000 ₴ из 10 000 ₴' }).waitFor();
    await shot(page, 'aside');
    await click(page, 'Отложить');
    await message(page, 'Отложено 2 000 ₴: «Отпуск»');
    assert.equal((await saved(page)).goals[0].saved, 200000);

    await write(page, 'отложил на ремонт 500');
    await click(page, 'Создать цель');
    await page.locator('#name').waitFor();
    assert.deepEqual([await page.locator('#name').inputValue(), await page.locator('#saved').inputValue()], ['Ремонт', '500']);
    // Обычная запись работает как раньше
    await tab(page, 'overview');
    await write(page, 'кофе 85');
    await message(page, 'Записано: 85 ₴');
    assert.deepEqual(errors, []);
  });
}

test('подорожавшая подписка: видно на «Обзоре», платёж обновляется', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 430, height: 932 } });
  const bill = (month, amount) => op(`2026-${month}-10`, amount, { note: 'Netflix', categoryId: 'e10' });
  await load(page, { ...base(bill('09', 22900), bill('10', 22900), bill('11', 22900), bill('12', 34900)),
    payments: [{ id: 'p', type: 'expense', name: 'Netflix', amount: 22900, accountId: 'a2', categoryId: 'e10', every: 'month', next: '2027-01-10', day: 10, archived: false }] });
  await tab(page, 'overview');
  await page.locator('#rise, .later').first().waitFor();
  if (await page.locator('.later summary').count()) await page.locator('.later summary').click();
  assert.match(await plain(page.locator('#rise')), /Подорожало: Netflix229 ₴ → 349 ₴Это \+120 ₴ в месяц, или 1 440 ₴ в год/);
  await page.locator('#rise').scrollIntoViewIfNeeded();
  await shot(page, 'rise');
  await click(page, 'Обновить платёж');
  await message(page, 'теперь 349 ₴');
  assert.equal((await saved(page)).payments[0].amount, 34900);
  assert.equal(await page.locator('#rise').count(), 0);
  assert.deepEqual(errors, []);
});

test('«На что уходит мелочь» — в «Отчётах», выключается', async (t) => {
  const { page } = await open(t, { viewport: { width: 430, height: 932 } });
  await load(page, base(...Array.from({ length: 20 }, (_, i) => op(`2026-12-${String(i + 1).padStart(2, '0')}`, 8500, { note: 'кофе' })), ...Array.from({ length: 10 }, (_, i) => op(`2026-12-${String(i * 2 + 1).padStart(2, '0')}`, 15000, { note: 'такси', categoryId: 'e2' }))));
  await page.evaluate(() => { location.hash = 'reports'; });
  await page.locator('#small').waitFor();
  assert.match(await plain(page.locator('#small')), /Кофе1 700 ₴20 раз · за 30 дней 1 700 ₴Такси1 500 ₴10 раз/);
  assert.match(await plain(page.locator('#small-total')), /3 200 ₴/);
  await page.locator('#small').scrollIntoViewIfNeeded();
  await shot(page, 'small');
  await page.evaluate(() => { location.hash = 'features'; });
  await openGroups(page);
  await page.locator('label', { hasText: 'На что уходит мелочь' }).click();
  await page.evaluate(() => { location.hash = 'reports'; });
  await page.locator('#top-expenses').waitFor();
  assert.equal(await page.locator('#small').count(), 0);
});
