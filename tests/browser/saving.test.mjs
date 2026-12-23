import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const go = (page, name) => page.locator('#content').getByRole('link', { name }).first().click();
const undo = async (page) => { await page.locator('#message button').click(); await message(page, 'Отменено'); };

test('откладывать каждый месяц: отметкой, потом переводом на счёт; отмена', async (t) => {
  const { page, errors } = await open(t);
  const data = sample();
  data.accounts.push({ id: 'a3', name: 'Копилка', currency: 'UAH', start: 0, archived: false });
  await load(page, data);
  await tab(page, 'goals');
  await go(page, 'Задать сумму');
  await click(page, 'Сохранить');
  await page.getByText('Укажите сколько откладывать.').waitFor();
  await page.locator('#amount').fill('3000');
  await page.locator('#day').selectOption('25');
  await click(page, 'Сохранить');
  await message(page, 'сохранён');
  await go(page, 'Другая сумма');
  await page.locator('#put-amount').fill('1000');
  await click(page, 'Отложить');
  await message(page, 'Отложено 1');
  await page.locator('#saving-card', { hasText: 'До 25 декабря, осталось 2 000 ₴' }).waitFor();
  await page.getByRole('button', { name: /Отложить 2/ }).click();
  await page.locator('#saving-card', { hasText: 'В этом месяце отложено' }).waitFor();
  assert.equal(await page.locator('#save-streak').textContent(), '1');
  assert.equal(await balance(page), '4 126,55 ₴');
  await page.locator('#saving-card').waitFor(); // и на главном экране

  await tab(page, 'goals');
  await go(page, 'Отложить ещё');
  await page.locator('#to').selectOption({ label: 'Копилка' });
  await page.locator('#accountId').selectOption({ label: 'Общий' });
  await page.locator('#amount').fill('5000');
  await click(page, 'Сохранить');
  await message(page, 'сохранён');
  await page.getByRole('button', { name: /Отложить 2/ }).click();
  await page.locator('#saving-card', { hasText: 'В этом месяце отложено' }).waitFor();
  await tab(page, 'operations');
  await page.getByText('Откладываю каждый месяц').waitFor();
  await tab(page, 'more');
  await page.locator('#content').getByRole('button', { name: 'Отменить' }).click();
  await message(page, 'Отменено');
  await tab(page, 'goals');
  await page.getByRole('button', { name: /Отложить 2/ }).waitFor();
  assert.deepEqual(errors, []);
});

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
  assert.equal(all.length, 9);
  await go(page, 'Добавить или убрать карточки');
  await page.getByRole('checkbox', { name: 'Дни без трат' }).uncheck();
  await page.getByRole('button', { name: 'Выше: Накопления' }).click();
  await click(page, 'Сохранить');
  await message(page, 'Карточки сохранены');
  assert.deepEqual((await titles()).slice(0, 2), ['Накопления', 'Откладывать каждый месяц']);
  assert.ok(!(await titles()).includes('Дни без трат'));
  await undo(page);
  assert.deepEqual(await titles(), all);
});
