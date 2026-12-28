// Напоминание, цель, правка и вопросы одной строкой — на настоящих экранах
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { emptyData } from '../../js/data.js';
import { putSetting } from '../../js/settings.js';

let n = 0;
const op = (date, amount, more = {}) => ({ id: `w${n += 1}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const pad = (x) => String(x).padStart(2, '0');
const sample = () => ({ ...putSetting('main', { accountId: 'a2' })(emptyData()), operations: [
  op('2026-12-01', 4200000, { type: 'income', categoryId: 'i1' }), op('2026-10-04', 1850000, { note: 'телефон', categoryId: 'e12' }), op('2026-12-06', 1200000, { note: 'аренда', categoryId: 'e3' }),
  ...Array.from({ length: 12 }, (_, i) => op(`2026-${pad(i + 1)}-08`, i > 7 ? 44900 : 29900, { note: 'Netflix', categoryId: 'e9' })),
  op('2026-12-19', 80000, { note: 'сильпо' }), op('2026-12-20', 30000, { note: 'атб' })] });
const clean = async (at) => (await at.innerText()).replace(/\s+/g, ' ');
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);

for (const width of [430, 320]) {
  test(`всё строкой, ширина ${width}`, async (t) => {
    const { page, errors } = await open(t, { viewport: { width, height: width === 430 ? 932 : 568 }, hasTouch: true });
    await load(page, sample());
    const say = async (line, name) => {
      await tab(page, 'overview');
      await page.locator('#quick').fill(line);
      await page.locator('#quick').press('Enter');
      await page.locator('#offer').waitFor();
      await settle(page);
      assert.ok(await page.evaluate(() => document.getElementById('content').scrollWidth <= document.getElementById('content').clientWidth), `${line}: вбок не ездит`);
      if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/f-${width}-${name}.png` }); }
      return clean(page.locator('#offer'));
    };
    const press = (name) => page.locator('#offer').getByRole('button', { name, exact: true }).click();
    const message = (text) => page.locator('#message', { hasText: text }).waitFor();
    const before = await saved(page);

    assert.match(await say('напомни оплатить интернет 5 января 300', 'remind'), /Запланировать: Интернет, 300 ₴.*5 января приложение спросит/);
    await press('Добавить'); await message('Запланировано');
    assert.match(await say('накопить 60000 на море до июня', 'goal'), /Цель «Море».*10 000 ₴ в месяц/);
    await press('Создать цель'); await message('Цель «Море» сохранена');
    assert.match(await say('исправь 300 на 350', 'fix'), /300 ₴ → 350 ₴/);
    assert.deepEqual((await saved(page)).operations, before.operations, 'до кнопки ничего не меняется');
    await press('Исправить'); await message('Исправлено');
    let now = await saved(page);
    assert.deepEqual([now.payments.length, now.goals.length, now.operations.at(-1).amount], [1, 1, 35000]);
    await page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
    await message('');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.operations.at(-1).amount === 30000);
    now = await saved(page);
    assert.equal(now.goals.length, 1, 'отменилась только правка');

    assert.match(await say('сколько потратил за выходные', 'range'), /19 – 20 декабря 1 100 ₴/);
    await press('Записи');
    await page.locator('#found').waitFor();
    assert.match(await clean(page.locator('#found')), /Найдено: 2 · 19 – 20 декабря · расход 1 100 ₴/);
    if (process.env.SHOTS) { await settle(page); await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/f-${width}-found.png` }); }
    await page.getByRole('button', { name: 'Сбросить поиск и фильтры' }).click();
    assert.match(await say('самая большая трата за год', 'top'), /Телефон, 4 октября 18 500 ₴/);
    assert.match(await say('что подорожало', 'rise'), /Netflix 299 ₴ → 449 ₴.*1 800 ₴ в год/);
    assert.deepEqual(errors, []);
  });
}
