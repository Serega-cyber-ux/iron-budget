// Две покупки одной строкой, поиск, привычки, платежи и настройка словами — на экранах
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { emptyData } from '../../js/data.js';
import { putSetting } from '../../js/settings.js';

let n = 0;
const op = (date, amount, more = {}) => ({ id: `m${n += 1}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const sample = () => ({ ...putSetting('main', { accountId: 'a2' })(emptyData()),
  payments: [['Интернет', '2026-12-22', 30000], ['Аренда', '2026-12-25', 1000000]].map(([name, next, amount], i) => ({ id: `p${i}`, type: 'expense', name, amount, accountId: 'a2', categoryId: 'e1', every: 'month', next, day: Number(next.slice(8)), archived: false })),
  operations: [op('2026-11-20', 4000000, { type: 'income', categoryId: 'i1' }), op('2026-11-25', 40000, { note: 'атб' }), op('2026-12-10', 30000, { note: 'атб' }), op('2026-12-20', 25000, { note: 'атб' }), op('2026-12-20', 8500, { note: 'кофе' })] });
const clean = async (at) => (await at.innerText()).replace(/\s+/g, ' ');
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);

for (const width of [430, 320]) {
  test(`две покупки, поиск и настройка словами, ширина ${width}`, async (t) => {
    const { page, errors } = await open(t, { viewport: { width, height: width === 430 ? 932 : 568 }, hasTouch: true });
    await load(page, sample());
    const say = async (line, name) => {
      await tab(page, 'overview');
      await page.locator('#quick').fill(line);
      await page.locator('#quick').press('Enter');
      await page.locator('#offer').waitFor();
      await settle(page);
      assert.ok(await page.evaluate(() => document.getElementById('content').scrollWidth <= document.getElementById('content').clientWidth), `${name}: вбок не ездит`);
      if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/f-${width}-${name}.png` }); }
      return clean(page.locator('#offer'));
    };
    const press = (name) => page.locator('#offer').getByRole('button', { name, exact: true }).click();
    const message = (text) => page.locator('#message', { hasText: text }).waitFor();
    const count = (await saved(page)).operations.length;

    assert.match(await say('атб 300 сильпо 200', 'several'), /2 записи, 500 ₴.*атб — 300 ₴.*сильпо — 200 ₴/);
    await press('Записать'); await message('Записано: 2 записи');
    assert.equal((await saved(page)).operations.length, count + 2);
    await page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
    await page.waitForFunction((k) => JSON.parse(localStorage.getItem('iron-budget:data')).data.operations.length === k, count);

    assert.match(await say('покажи атб', 'show'), /Найдено записей: 3/);
    await press('Записи');
    await page.locator('#found').waitFor();
    assert.match(await clean(page.locator('#found')), /Найдено: 3.*«атб»/);
    assert.match(await say('когда последний раз был в атб', 'last'), /20 декабря, вчера/);
    assert.match(await say('что оплатить на этой неделе', 'due'), /Интернет.*Аренда.*10 300 ₴/);
    assert.match(await say('добавь категорию кот', 'add'), /«Кот»/);
    await press('Добавить'); await message('Кот');
    assert.match(await say('перенеси атб в кот', 'move'), /Перенести 3 записи в «Кот»/);
    await press('Перенести'); await message('Перенесено');
    const now = await saved(page);
    const cat = now.categories.find((c) => c.name === 'Кот').id;
    assert.equal(now.operations.filter((o) => o.categoryId === cat).length, 3);
    assert.match(await say('переименуй кот в животные', 'rename'), /«Кот» → «животные»|«Кот» → «Животные»/);
    await press('Изменить'); await message('Животные');
    assert.ok((await saved(page)).categories.some((c) => c.name === 'Животные'));
    // Обычная форма осталась под рукой
    await say('атб 300 сильпо 200', 'again');
    await press('Одной записью');
    await page.locator('#amount').waitFor();
    assert.equal(await page.locator('#amount').inputValue(), '200');
    assert.deepEqual(errors, []);
  });
}
