// Будущие платежи: запланировать трату, увидеть её в сумме на день и в расчёте, записать в срок
import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const plain = (s) => s.replace(/\s/g, ' ');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();

test('разовая трата: план, сумма на день, три месяца, запись в срок, правка и отмена', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 430, height: 932 } });
  await load(page, sample());
  await tab(page, 'overview');
  const before = await page.locator('#allowance').innerText();
  await tab(page, 'goals');
  await page.getByRole('link', { name: 'Запланировать трату' }).click();
  await page.locator('#name').fill('Страховка');
  await page.locator('#amount').fill('500');
  await page.getByRole('radio', { name: 'Еда' }).check();
  assert.equal(await page.locator('#every').inputValue(), 'once');
  await click(page, 'Сохранить');
  await page.getByRole('alert').getByText('Укажите дату').waitFor();
  await page.locator('#next').fill('2026-12-28');
  await click(page, 'Сохранить');
  await page.locator('#message', { hasText: 'Платёж «Страховка» сохранён' }).waitFor();

  await page.getByRole('link', { name: 'Сколько останется' }).click();
  await page.getByRole('heading', { level: 1, name: 'Будущие платежи' }).waitFor();
  const months = await page.locator('.page .card h2').allInnerTexts();
  assert.deepEqual(months.slice(0, 3), ['Декабрь 2026', 'Январь 2027', 'Февраль 2027']);
  assert.match(plain(await page.locator('.page .card').first().innerText()), /Уйдёт по плану −500 ₴[\s\S]*Страховка/);

  await tab(page, 'overview');
  assert.notEqual(await page.locator('#allowance').innerText(), before, 'сумма на день стала меньше');
  await page.getByText(/Платежи до конца месяца уже вычтены: 500/).waitFor();
  const had = await balance(page);

  await tab(page, 'overview');
  await page.clock.setFixedTime(new Date('2026-12-28T10:00:00Z'));
  await page.reload();
  await page.locator('#due', { hasText: 'Пора записать' }).waitFor();
  const today = await page.locator('#allowance').innerText();
  await page.locator('#due').getByRole('button', { name: 'Записать' }).click();
  await page.locator('#message', { hasText: 'Записано: Страховка' }).waitFor();
  assert.equal(await page.locator('#due').count(), 0);
  assert.equal(await page.locator('#allowance').innerText(), today, 'запись по плану не съедает сегодняшнюю норму');
  // Заплатили другую сумму
  await page.locator('#message').getByRole('button', { name: 'Изменить' }).click();
  await page.locator('#amount').fill('480');
  await click(page, 'Сохранить');
  await page.locator('#message', { hasText: 'сохранен' }).or(page.locator('#message', { hasText: '480' })).first().waitFor();
  await click(page, 'Отменить');
  await page.locator('#message', { hasText: 'Отменено' }).waitFor();
  await tab(page, 'more');
  await click(page, 'Отменить');
  await page.locator('#message', { hasText: 'Отменено' }).waitFor();
  assert.equal(await balance(page), had);
  await tab(page, 'overview');
  await page.locator('#due', { hasText: 'Страховка' }).waitFor();
  assert.deepEqual(errors, []);
});
