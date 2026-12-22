import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, tab, settle } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const chip = (page, name) => page.getByRole('radio', { name, exact: true }).check();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();

test('новый человек: расход, доход и перевод за несколько касаний', async (t) => {
  const { page, errors } = await open(t);
  await tab(page, 'add');
  await page.locator('#amount').fill('1000');
  await chip(page, 'Доход');
  await chip(page, 'Зарплата');
  await page.locator('#accountId').selectOption({ label: 'Карта' });
  await click(page, 'Сохранить');
  await message(page, 'Добавлено: Зарплата');

  await tab(page, 'add');
  await page.locator('#amount').fill('125,50');
  await chip(page, 'Еда');
  await page.keyboard.press('Tab');
  await click(page, 'Сохранить');
  await message(page, 'Добавлено: Еда');
  assert.equal(await balance(page), '874,50 ₴');

  await tab(page, 'add');
  await chip(page, 'Перевод');
  await page.locator('#amount').fill('300');
  await page.locator('#toAccountId').selectOption({ label: 'Накопления' });
  await click(page, 'Сохранить');
  await page.getByText('Карта → Накопления').waitFor();
  assert.equal(await balance(page), '874,50 ₴');
  const facts = (await page.locator('.facts').first().innerText()).replaceAll('\u00a0', ' ').split(/\n+/);
  assert.deepEqual(facts, ['Наличные', '0 ₴', 'Карта', '574,50 ₴', 'Накопления', '300 ₴']);
  await page.reload();
  assert.equal(await balance(page), '874,50 ₴');
  assert.deepEqual(errors, []);
});

test('ошибка в форме: введённое остаётся', async (t) => {
  const { page } = await open(t);
  await tab(page, 'add');
  await page.locator('#amount').fill('77');
  await page.locator('#note').fill('важное');
  await click(page, 'Сохранить');
  await page.getByRole('alert').getByText('Выберите категорию').waitFor();
  assert.equal(await page.locator('#amount').inputValue(), '77');
  await tab(page, 'overview');
  await tab(page, 'add');
  assert.equal(await page.locator('#note').inputValue(), 'важное', 'начатая запись не пропала при переходе');
});

test('двойное касание «Сохранить» не создаёт две записи', async (t) => {
  const { page } = await open(t);
  await tab(page, 'add');
  await page.locator('#amount').fill('10');
  await chip(page, 'Еда');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).evaluate((b) => { b.click(); b.click(); });
  await message(page, 'Добавлено');
  assert.equal(await page.locator('.list .op').count(), 1);
});

test('правка и удаление отменяются и возвращаются, в том числе после перезапуска', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await tab(page, 'operations');
  await page.getByText('обед <b>дома</b>').click();
  assert.equal(await page.locator('#amount').inputValue(), '123,45');
  await page.locator('#amount').fill('100');
  await click(page, 'Сохранить');
  assert.equal(await balance(page), '4 150 ₴');

  await tab(page, 'operations');
  await page.getByText('обед <b>дома</b>').click();
  await click(page, 'Удалить операцию');
  await message(page, 'Удалено: Еда');
  await click(page, 'Отменить');
  await message(page, 'Отменено');
  await page.getByText('обед <b>дома</b>').waitFor();
  await click(page, 'Вернуть');
  await message(page, /^Удалено/);
  assert.equal(await page.getByText('обед <b>дома</b>').count(), 0);

  await page.reload();
  await tab(page, 'more');
  await click(page, 'Отменить'); // удаление
  await message(page, 'Отменено');
  await page.reload();
  await click(page, 'Отменить'); // правка
  await message(page, 'Отменено');
  assert.equal(await balance(page), '4 126,55 ₴');
});

test('счета и категории: добавить, скрыть, удалить; последний счёт удалить нельзя', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await page.getByRole('link', { name: 'Счета' }).click();
  await page.getByRole('link', { name: /Общий/ }).click();
  assert.equal(await page.getByRole('button', { name: 'Удалить' }).count(), 0, 'на счёте есть операции');
  await click(page, 'Скрыть из выбора');
  await message(page, 'нужен хотя бы один счёт');
  await page.getByRole('link', { name: '‹ Назад' }).click();
  await page.getByRole('link', { name: 'Добавить счёт' }).click();
  await page.locator('#name').fill('Карта');
  await page.locator('#start').fill('500');
  await click(page, 'Сохранить');
  await message(page, 'Счёт «Карта» сохранён');
  assert.equal(await balance(page), '4 626,55 ₴');

  await tab(page, 'more');
  await page.getByRole('link', { name: 'Категории' }).click();
  await page.getByRole('link', { name: /^Кино/ }).click();
  await click(page, 'Скрыть из выбора');
  await message(page, 'скрыто');
  await page.getByRole('link', { name: 'Добавить категорию' }).click();
  await page.locator('#name').fill('Спорт');
  await page.locator('#limit').fill('200');
  await click(page, 'Сохранить');
  await tab(page, 'add');
  const names = await page.locator('.chips').nth(1).locator('label').allInnerTexts();
  assert.deepEqual(names, ['Еда', 'Другое', 'Спорт']);
});

test('панель и сообщение не перекрывают содержимое', async (t) => {
  for (const [width, height] of [[375, 812], [932, 430]]) {
    const { page } = await open(t, { viewport: { width, height } });
    await load(page, sample());
    await settle(page);
    const m = await page.evaluate(() => ['content', 'message', 'nav'].map((id) => document.getElementById(id).getBoundingClientRect().toJSON()));
    assert.ok(m[0].bottom <= m[1].top && m[1].bottom <= height && m[1].right <= width);
    if (width < 640) assert.ok(m[1].bottom <= m[2].top);
    else assert.ok(m[1].left >= m[2].right);
  }
});
