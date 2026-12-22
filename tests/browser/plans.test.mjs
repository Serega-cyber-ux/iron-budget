import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const go = (page, name) => page.getByRole('link', { name }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();

test('цель: добавить, отложить, взять лишнее нельзя', async (t) => {
  const { page, errors } = await open(t);
  await tab(page, 'goals');
  await go(page, 'Добавить цель');
  await page.locator('#name').fill('Сноуборд');
  await page.locator('#target').fill('1000');
  await click(page, 'Сохранить');
  await go(page, /Сноуборд/);
  await page.locator('#amount').fill('250');
  await click(page, 'Взять');
  await page.getByRole('alert').getByText('больше, чем отложено').waitFor();
  await click(page, 'Отложить');
  await message(page, 'отложено 250');
  await page.getByText('Осталось 750').waitFor();
  await go(page, /Сноуборд/);
  await page.locator('#accountId').selectOption({ label: 'На счёте «Накопления»' });
  assert.equal(await page.locator('#saved').count(), 0);
  await click(page, 'Сохранить');
  await page.getByText('Осталось 1 000').waitFor();
  assert.deepEqual(errors, []);
});

test('платёж: напоминание в «Обзоре», запись одним касанием, отмена возвращает и срок', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await tab(page, 'goals');
  await go(page, 'Добавить платёж');
  await page.locator('#name').fill('Подписка');
  await page.locator('#amount').fill('26,55');
  await page.getByRole('radio', { name: 'Другое' }).check();
  await click(page, 'Сохранить');
  await tab(page, 'overview');
  await page.getByRole('heading', { name: 'Пора записать' }).waitFor();
  await page.locator('#due').getByRole('button', { name: 'Записать' }).evaluate((b) => { b.click(); b.click(); });
  await message(page, 'Записано: Подписка');
  assert.equal(await page.locator('#due').count(), 0);
  assert.equal(await balance(page), '4 100 ₴');
  await tab(page, 'more');
  await click(page, 'Отменить');
  await message(page, 'Отменено');
  assert.equal(await balance(page), '4 126,55 ₴');
  await page.locator('#due').getByRole('button', { name: 'Пропустить' }).click();
  await message(page, 'Пропущено');
  assert.equal(await balance(page), '4 126,55 ₴');
  assert.equal(await page.locator('#due').count(), 0);
});

test('долг: вернуть частями с записью в операции, удалить возврат', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await tab(page, 'goals');
  await go(page, 'Добавить долг');
  await page.locator('#name').fill('Мама');
  await page.locator('#amount').fill('350');
  await click(page, 'Сохранить');
  await go(page, /Мама/);
  await page.locator('#repay-amount').fill('126,55');
  await page.locator('#accountId').selectOption({ label: 'Общий' });
  await page.getByRole('radio', { name: 'Другое' }).check();
  await click(page, 'Записать возврат');
  await message(page, 'Возврат: Мама');
  await page.getByText('Я должен 223,45').waitFor();
  assert.equal(await balance(page), '4 000 ₴');
  await tab(page, 'goals');
  await go(page, /Мама/);
  await page.locator('.back-row').getByRole('button', { name: 'Удалить' }).click();
  await page.getByText('Я должен 350').waitFor();
  assert.equal(await balance(page), '4 000 ₴', 'операция осталась');
});
