// Новые фразы строки быстрого ввода — так, как их видит и нажимает человек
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
let n = 0;
const op = (date, amount, more = {}) => ({ id: `b${n += 1}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });

for (const viewport of [{ width: 430, height: 932 }, { width: 320, height: 568 }]) {
  test(`фразы в строке (${viewport.width})`, async (t) => {
    const { page, errors } = await open(t, { viewport, hasTouch: true });
    await load(page, { ...putSetting('main', { accountId: 'a2' })(emptyData()), goals: [{ id: 'g', name: 'Отпуск', target: 1000000, saved: 100000, accountId: null, date: null }],
      operations: [op('2026-12-05', 4200000, { type: 'income', categoryId: 'i1' }), op('2026-11-05', 50000), op('2026-12-06', 70000), op('2026-12-20', 20000, { note: 'такси', categoryId: 'e2' }), op('2026-12-20', 8500, { note: 'кофе' })] });
    await tab(page, 'overview');
    const write = async (line, text, name) => {
      await page.locator('#quick').fill(line);
      await page.locator('#quick').press('Enter');
      await page.locator('#offer', { hasText: text }).waitFor();
      await settle(page);
      const fits = await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; });
      assert.ok(fits, `${line}: ничего не вылезает за край`);
      const box = await page.locator('#offer .pair').boundingBox();
      const nav = await page.locator('nav').boundingBox();
      // Рассрочка на маленьком экране длиннее экрана: до кнопок прокручивают
      assert.ok(box.y + box.height <= nav.y + 1 || (name === 'parts' && viewport.width === 320), `${line}: кнопки видны`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${viewport.width}.png` });
    };
    await write('такси 200 Олег заплатил', 'вы должны 200', 'paid');
    await click(page, 'Записать');
    await message(page, 'долг — Олег');
    assert.deepEqual((await saved(page)).debts.map((d) => [d.name, d.direction, d.amount]), [['Олег', 'owe', 20000]]);
    await click(page, 'Отменить');
    await message(page, 'Отменено');

    await write('телефон 12000 в рассрочку', 'поделю поровну', 'parts');
    await page.locator('#offerCategory').selectOption({ label: 'Другое' });
    await click(page, 'Записать');
    await page.locator('#offer [role="alert"]', { hasText: 'На сколько платежей' }).waitFor();
    await page.locator('#offerTimes').fill('6');
    await page.locator('#offerTimes').press('Enter');
    await message(page, '6 платежей по 2 000 ₴');
    const [payment] = (await saved(page)).payments;
    assert.deepEqual([payment.times, payment.amount], [5, 200000]);
    await page.evaluate(() => { location.hash = 'goals'; });
    await page.locator('#content', { hasText: 'осталось 5' }).waitFor();
    await page.evaluate((id) => { location.hash = `payment/${id}`; }, payment.id);
    await page.locator('#times').waitFor();
    assert.equal(await page.locator('#times').inputValue(), '5');
    await page.locator('#times').fill('4');
    await click(page, 'Сохранить');
    await message(page, 'сохранён');
    assert.equal((await saved(page)).payments[0].times, 4);

    await tab(page, 'overview');
    await write('взял из отпуска 500', 'останется 500 ₴', 'take');
    await click(page, 'Взять');
    await message(page, 'Взято 500 ₴');
    assert.equal((await saved(page)).goals[0].saved, 50000);

    await write('отложил 10% от зарплаты', 'от 42 000 ₴', 'percent');
    await click(page, 'Отложить');
    await message(page, 'Отложено 4 200 ₴');

    await write('повтори вчера', '2 записи', 'again');
    await click(page, 'Записать');
    await message(page, 'Записано: 2 записи');
    const before = (await saved(page)).operations.length;
    await write('отмени последнюю', 'кофе', 'drop');
    await click(page, 'Удалить');
    await message(page, 'Удалено');
    assert.equal((await saved(page)).operations.length, before - 1);

    await write('сравни ноябрь и декабрь', 'Разница', 'compare');
    assert.match(await plain(page.locator('#offer')), /Ноябрь500 ₴/);
    await write('на что я трачу больше всего', 'Больше всего', 'most');
    await click(page, 'Закрыть');

    // Посчитали сами — показываем форму с объяснением
    await page.locator('#quick').fill('2 кофе по 85');
    await page.locator('#quick').press('Enter');
    await page.locator('#amount').waitFor();
    assert.equal(await page.locator('#amount').inputValue(), '170');
    assert.match(await plain(page.locator('#content')), /Посчитал: 2 × 85 = 170/);
    assert.deepEqual(errors, []);
  });
}
