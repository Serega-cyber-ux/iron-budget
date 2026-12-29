// Непонятный вопрос, лимит и удаление строкой, движения по счёту, объединение категорий — на экранах
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { emptyData } from '../../js/data.js';
import { putSetting } from '../../js/settings.js';

let n = 0;
const op = (date, amount, more = {}) => ({ id: `m${n += 1}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const pad = (x) => String(x).padStart(2, '0');
const sample = () => ({ ...putSetting('main', { accountId: 'a2' })(emptyData()), operations: [
  op('2026-11-20', 4000000, { type: 'income', categoryId: 'i1' }), op('2026-12-01', 4200000, { type: 'income', categoryId: 'i1' }), op('2026-12-03', 200000, { type: 'transfer', categoryId: null, toAccountId: 'a1' }),
  ...Array.from({ length: 20 }, (_, i) => op(`2026-12-${pad(i + 1)}`, 30000, { note: i % 2 ? 'атб' : 'сильпо' })), op('2026-12-20', 25000, { note: 'корм коту', categoryId: 'e12' })] });
const clean = async (at) => (await at.innerText()).replace(/\s+/g, ' ');
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);

for (const width of [430, 320]) {
  test(`вопросы, лимит, счёт, объединение, ширина ${width}`, async (t) => {
    const { page, errors } = await open(t, { viewport: { width, height: width === 430 ? 932 : 568 }, hasTouch: true });
    await load(page, sample());
    const shot = async (name) => {
      await settle(page);
      assert.ok(await page.evaluate(() => document.getElementById('content').scrollWidth <= document.getElementById('content').clientWidth), `${name}: вбок не ездит`);
      if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/f-${width}-${name}.png` }); }
    };
    const say = async (line, name) => {
      await tab(page, 'overview');
      await page.locator('#quick').fill(line);
      await page.locator('#quick').press('Enter');
      await page.locator('#offer').waitFor();
      await shot(name);
      return clean(page.locator('#offer'));
    };
    const press = (name) => page.locator('#offer').getByRole('button', { name, exact: true }).click();
    const message = (text) => page.locator('#message', { hasText: text }).waitFor();
    const before = await saved(page);

    assert.match(await say('почему так мало денег', 'puzzled'), /Не понял вопрос.*Что умеет строка/);
    assert.match(await say('хватит ли денег до конца месяца', 'enough'), /Останется к 31 декабря.*хватит/);
    assert.deepEqual((await saved(page)).operations, before.operations);
    assert.match(await say('лимит на еду 5000', 'cap'), /Лимит на «Еда», 5 000 ₴.*потрачено 6 000 ₴/);
    await press('Задать'); await message('Лимит «Еда»');
    assert.match(await say('удали атб', 'drop'), /Удалить эту запись\?.*20 декабря.*ещё 9/);
    await press('Удалить'); await message('Удалено');
    assert.equal((await saved(page)).operations.length, before.operations.length - 1);
    await page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
    await page.waitForFunction((k) => JSON.parse(localStorage.getItem('iron-budget:data')).data.operations.length === k, before.operations.length);

    await page.evaluate(() => { location.hash = 'account/a2'; });
    await page.locator('#moves').waitFor();
    assert.match(await clean(page.locator('#moves')), /Было на начало месяца 40 000 ₴ Пришло 42 000 ₴ Ушло 8 250 ₴/);
    await shot('moves');
    await page.getByRole('link', { name: 'Все записи счёта: 24' }).click();
    await page.locator('#found').waitFor();
    assert.match(await clean(page.locator('#found')), /Найдено: 24/);

    await page.evaluate(() => { location.hash = 'category/e12'; });
    await page.locator('#join summary').click();
    await page.locator('#join').getByRole('button', { name: 'Объединить' }).click();
    await page.locator('#join .error').waitFor();
    await page.locator('#joinTo').selectOption('e1');
    await page.locator('#join .error').waitFor({ state: 'detached' });
    await page.locator('#joinTo').scrollIntoViewIfNeeded();
    await shot('join');
    await page.locator('#join').getByRole('button', { name: 'Объединить' }).click();
    await message('«Другое» теперь в «Еда»');
    let now = await saved(page);
    assert.ok(!now.categories.some((c) => c.id === 'e12') && !now.operations.some((o) => o.categoryId === 'e12') && now.operations.length === before.operations.length);
    await page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.categories.some((c) => c.id === 'e12'));
    now = await saved(page);
    assert.equal(now.operations.filter((o) => o.categoryId === 'e12').length, 1, 'отмена вернула всё');
    assert.deepEqual(errors, []);
  });
}
