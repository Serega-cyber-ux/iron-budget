import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, settle, tab } from './helpers.mjs';
import { putSetting } from '../../js/settings.js';
import { sample } from '../sample.mjs';

const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const go = (page, name) => page.locator('#content').getByRole('link', { name }).first().click();
const undo = async (page) => { await page.locator('#message button').click(); await message(page, 'Отменено'); };

test('откладывать из остатка: отметкой, потом переводом на счёт; удаление возвращает сумму', async (t) => {
  const { page, errors } = await open(t);
  const data = sample();
  data.accounts.push({ id: 'a3', name: 'Копилка', currency: 'UAH', start: 0, archived: false });
  data.operations.push({ ...data.operations[0], id: 'dec', date: '2026-12-02', amount: 1000000, base: 1000000 });
  await load(page, data);
  await tab(page, 'goals');
  await go(page, 'Задать сумму');
  await click(page, 'Сохранить');
  await page.getByText('Укажите сколько откладывать.').waitFor();
  await page.locator('#amount').fill('3000');
  await page.locator('#day').selectOption('25');
  await click(page, 'Сохранить');
  await message(page, 'сохранён');
  await page.locator('#save-rest', { hasText: 'Можно отложить: 14 126,55 ₴' }).waitFor();
  await page.locator('#saving-card', { hasText: 'До 31 декабря, осталось 3 000 ₴' }).waitFor();
  await go(page, 'Отложить из остатка');
  assert.equal(await page.locator('#put-amount').inputValue(), '3000');
  await page.locator('label', { hasText: 'Весь остаток' }).click();
  assert.equal(await page.locator('#put-amount').inputValue(), '14126,55');
  await page.locator('#put-amount').fill('15000');
  assert.ok(await page.locator('#how-own').isChecked());
  await click(page, 'Отложить');
  await page.getByText('Свободно только 14 126,55 ₴').waitFor();
  await page.getByRole('button', { name: 'Всё равно отложить' }).waitFor();
  await page.locator('#put-amount').fill('1000');
  await click(page, 'Отложить');
  await message(page, 'Отложено 1');
  await page.locator('#saving-card', { hasText: 'До 31 декабря, осталось 2 000 ₴' }).waitFor();
  await page.locator('#save-rest', { hasText: '13 126,55 ₴' }).waitFor();
  assert.equal(await page.locator('#save-streak').textContent(), '1');
  assert.equal(await balance(page), '13 126,55 ₴', 'отложенное — отдельно от остатка');
  await page.locator('#all-money', { hasText: '14 126,55 ₴' }).waitFor();
  await page.locator('#saving-card').waitFor(); // и на главном экране
  await page.locator('#month-rest', { hasText: '8 126,55 ₴' }).waitFor();
  await tab(page, 'budget');
  await page.locator('#month-rest', { hasText: '8 126,55 ₴' }).waitFor();

  // Отметку видно в «Операциях», удаление возвращает сумму
  await tab(page, 'operations');
  await page.locator('a.op', { hasText: 'В копилку' }).click();
  await click(page, 'Удалить');
  await message(page, 'Удалена отметка');
  assert.equal(await page.locator('a.op', { hasText: 'В копилку' }).count(), 0);
  await tab(page, 'goals');
  await page.locator('#save-rest', { hasText: '14 126,55 ₴' }).waitFor();

  await go(page, 'Настроить план');
  await page.locator('#to').selectOption({ label: 'Копилка' });
  await page.locator('#accountId').selectOption({ label: 'Общий' });
  await page.locator('#amount').fill('5000');
  await click(page, 'Сохранить');
  await message(page, 'сохранён');
  await go(page, 'Отложить из остатка');
  await click(page, 'Отложить');
  await page.locator('#saving-card', { hasText: 'В этом месяце отложено' }).waitFor();
  await tab(page, 'operations');
  await page.locator('a.op', { hasText: 'Откладываю каждый месяц' }).click();
  await click(page, 'Удалить операцию');
  await message(page, 'Удалено');
  await tab(page, 'goals');
  await page.locator('#saving-card', { hasText: 'осталось 5 000 ₴' }).waitFor();
  assert.deepEqual(errors, []);
});

test('перерасход показан, отложить можно только осознанно', async (t) => {
  const { page, errors } = await open(t);
  await load(page, putSetting('save', { amount: 500000, day: 1, accountId: null, toAccountId: null, goalId: null })(sample()));
  await tab(page, 'goals');
  await page.locator('#save-over', { hasText: 'Перерасход месяца: 873,45 ₴' }).waitFor();
  assert.ok(!(await page.locator('#saving-card').textContent()).includes('Срок был'));
  await go(page, 'Отложить из остатка');
  // Прежние деньги отложить можно, но не больше, чем есть
  await page.locator('#put-rest', { hasText: 'Можно отложить: 4 126,55 ₴' }).waitFor();
  assert.equal(await page.locator('#put-amount').inputValue(), '4126,55');
  await page.locator('#put-amount').fill('4200');
  await click(page, 'Отложить');
  await page.getByText('Свободно только 4 126,55 ₴').waitFor();
  await page.locator('#put-date').fill('2026-11-30');
  await page.locator('#put-rest', { hasText: 'Ноябрь 2026: можно отложить 4 126,55 ₴' }).waitFor();
  await page.locator('#put-have', { hasText: '5 000 ₴' }).waitFor();
  await page.locator('#put-date').fill('2026-12-21');
  await click(page, 'Отложить');
  await click(page, 'Всё равно отложить');
  await message(page, 'Отложено 4');
  await page.locator('#save-over', { hasText: 'Перерасход месяца: 873,45 ₴' }).waitFor();
  assert.deepEqual(errors, []);
});

for (const width of [430, 320]) {
  test(`отложить за прошлый месяц из прежних денег, ширина ${width}`, async (t) => {
    const { page, errors } = await open(t, { viewport: { width, height: width === 430 ? 932 : 568 }, hasTouch: true });
    const data = putSetting('save', { amount: 500000, day: 1, accountId: null, toAccountId: null, goalId: null, since: '2026-11' })(sample());
    const like = (id, type, date, amount) => ({ ...data.operations[0], id, type, date, amount, base: amount, categoryId: data.categories.find((c) => c.type === type).id });
    data.accounts[0].start = 264900;
    data.operations = [like('i', 'income', '2026-11-02', 2000000), like('e', 'expense', '2026-11-03', 1501000)];
    await load(page, data);
    const shot = async (name) => {
      await settle(page);
      assert.ok(await page.evaluate(() => document.getElementById('content').scrollWidth <= document.getElementById('content').clientWidth), `${name}: вбок не ездит`);
      if (process.env.SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/f-${width}-${name}.png` }); }
    };
    const day = async () => (await page.locator('#allowance').innerText()).replace(/\s/g, '');
    await tab(page, 'overview');
    const before = await day();
    assert.equal(await page.locator('#aside').count(), 0);
    await tab(page, 'goals');
    await go(page, 'Отложить из остатка');
    await page.locator('#put-date').fill('2026-11-30');
    await page.locator('#put-rest', { hasText: 'Ноябрь 2026: можно отложить 7 639 ₴' }).waitFor();
    assert.equal(await page.locator('#put-amount').inputValue(), '5000');
    await shot('put');
    await click(page, 'Отложить'); // денег хватает: без «Всё равно отложить»
    await message(page, 'Отложено 5');
    await page.locator('#save-rest', { hasText: 'Можно отложить: 2 639 ₴' }).waitFor();
    assert.equal(await page.locator('#save-missed').count(), 0);
    await shot('plan');
    await tab(page, 'overview');
    await page.locator('#aside', { hasText: '5 000 ₴' }).waitFor();
    await page.locator('#all-money', { hasText: '7 639 ₴' }).waitFor();
    assert.equal(await balance(page), '2 639 ₴', 'крупно — только свободные');
    await page.locator('#all-money').scrollIntoViewIfNeeded();
    await shot('free');
    const calm = await day();

    // Каждый под себя: в «Главном экране» можно вернуть все деньги вместе
    await page.evaluate(() => { location.hash = 'order-overview'; });
    const order = () => page.locator('.arrange').allInnerTexts();
    await page.locator('#down-daily').click(); // начатая перестановка не сбивается
    const moved = await order();
    await page.locator('label', { hasText: 'Вместе с отложенным' }).click();
    await message(page, 'вместе с отложенным');
    assert.deepEqual(await order(), moved);
    await page.locator('#whole-all').scrollIntoViewIfNeeded();
    await shot('choice');
    assert.equal(await balance(page), '7 639 ₴');
    await page.locator('#free', { hasText: '2 639 ₴' }).waitFor();
    assert.equal(await day(), calm, 'на сумму на день выбор не влияет');
    await shot('whole');
    await page.reload();
    await page.locator('#free').waitFor();
    assert.equal(await balance(page), '7 639 ₴', 'выбор запомнился');
    await page.evaluate(() => { location.hash = 'saving'; });
    await page.locator('label', { hasText: 'Только свободные' }).click();
    await message(page, 'только свободные');
    assert.equal(await balance(page), '2 639 ₴');
    const after = await day();
    assert.ok(parseFloat(after) <= parseFloat(before), `${before} → ${after}`);
    await page.evaluate(() => { location.hash = 'put'; });
    await page.locator('#put-aside', { hasText: '5 000 ₴' }).waitFor();
    await shot('again');
    assert.deepEqual(errors, []);
  });
}

test('подушка и желания: рассчитать, купить, передумать, копить', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  await tab(page, 'goals');
  await go(page, 'Рассчитать');
  await page.getByRole('checkbox', { name: 'Общий' }).check();
  await page.locator('#spend').fill('2000');
  await click(page, 'Сохранить');
  await page.locator('#cushion-card', { hasText: 'Хватит на 2,3 мес.' }).waitFor();
  for (const [name, sum] of [['Наушники', '3400'], ['Лампа', '500'], ['Велосипед', '9000']]) {
    await go(page, 'Добавить желание');
    await page.locator('#name').fill(name);
    await page.locator('#amount').fill(sum);
    await click(page, 'Сохранить');
    await message(page, name);
  }
  await go(page, /Наушники/);
  await click(page, 'Передумать');
  await page.getByText('Передумали и не потратили: 3 400 ₴').waitFor();
  await go(page, /Велосипед/);
  await click(page, 'Копить на это');
  await page.getByText('0 ₴ из 9 000 ₴').waitFor();
  await go(page, /Лампа/);
  await click(page, 'Купить');
  await page.locator('#quick-hint').waitFor();
  assert.deepEqual([await page.locator('#amount').inputValue(), await page.locator('#note').inputValue()], ['500', 'Лампа']);
  await page.getByRole('radio', { name: 'Другое' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  await tab(page, 'goals');
  await page.getByText('куплено').first().waitFor();
  assert.deepEqual(errors, []);
});

test('карточки раздела: убрать, переставить, вернуть', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await tab(page, 'goals');
  const titles = () => page.locator('#content h2').allTextContents();
  const all = await titles();
  assert.equal(all.length, 8, 'копилка, накопления и подушка — одна карточка');
  await go(page, 'Добавить или убрать карточки');
  await page.getByRole('checkbox', { name: 'Дни без трат' }).uncheck();
  await page.getByRole('button', { name: 'Выше: Долги' }).click();
  await click(page, 'Сохранить');
  await message(page, 'Карточки сохранены');
  const now = await titles();
  assert.ok(now.indexOf('Долги') < now.indexOf('Будущие платежи'));
  assert.ok(!(await titles()).includes('Дни без трат'));
  await undo(page);
  assert.deepEqual(await titles(), all);
});
