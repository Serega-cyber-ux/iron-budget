import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab, openGroups } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const go = (page, id) => page.evaluate((x) => { location.hash = x; }, id);
const sum = async (page) => (await page.locator('#balance').textContent()).replace(/\s/g, ' ');

test('шаблон из частых: создать, записать одним нажатием, отменить', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  await tab(page, 'overview');
  assert.equal(await page.locator('#templates').count(), 0, 'без шаблонов ничего лишнего');
  await go(page, 'templates');
  await page.getByRole('link', { name: 'Обед' }).click();
  await page.locator('#amount').fill('120');
  await click(page, 'Сохранить');
  await message(page, 'Шаблон «Обед» сохранён');

  await tab(page, 'overview');
  const before = await sum(page);
  await page.locator('[data-template]').click();
  await message(page, 'Добавлено: Обед');
  assert.notEqual(await sum(page), before);
  await click(page, 'Отменить');
  await message(page, 'Отменено');
  assert.equal(await sum(page), before);
  assert.deepEqual(errors, []);
});

test('начатая запись переживает нажатие на шаблон; без суммы — форма', async (t) => {
  const { page } = await open(t);
  const data = sample();
  const tpl = (id, name, amount) => ({ id: `tpl:${id}`, value: { name, type: 'expense', amount, currency: 'UAH', accountId: 'a1', toAccountId: null, categoryId: 'food', note: name, at: amount } });
  data.settings.push(tpl('a', 'Кофе', 8500), tpl('b', 'Очень длинное название шаблона для узкого экрана', 100), tpl('c', 'Рынок', 0));
  await page.setViewportSize({ width: 320, height: 568 });
  await load(page, data);
  await tab(page, 'add');
  await page.locator('#note').fill('черновик');
  await page.locator('[data-template="tpl:a"]').click();
  await message(page, 'Добавлено: Кофе');
  assert.equal(await page.locator('#note').inputValue(), 'черновик');
  await settle(page);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth && [...document.querySelectorAll('[data-template], .tune')].every((b) => b.getBoundingClientRect().height >= 44); }));
  await tab(page, 'overview');
  await page.locator('[data-template="tpl:c"]').click();
  await page.locator('#quick-hint', { hasText: 'Шаблон «Рынок». Укажите сумму' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'amount');

  await go(page, 'order-templates');
  await page.locator('[id="down-tpl:c"]').click();
  await click(page, 'Сохранить');
  await message(page, 'порядок шаблонов');
  await tab(page, 'overview');
  assert.equal(await page.locator('[data-template]').first().getAttribute('data-template'), 'tpl:b');
  await go(page, `template/${encodeURIComponent('tpl:a')}`);
  await click(page, 'Удалить шаблон');
  await message(page, 'Удалён шаблон «Кофе»');
  await go(page, 'features');
  await openGroups(page);
  await page.getByRole('checkbox', { name: 'Шаблоны' }).uncheck();
  await message(page, 'Шаблоны: выключено');
  await tab(page, 'overview');
  assert.equal(await page.locator('#templates').count(), 0);
});

test('повторить запись и сделать из неё шаблон', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  await go(page, 'edit/2');
  await click(page, 'Повторить сегодня');
  await page.locator('#quick-hint', { hasText: 'Копия записи' }).waitFor();
  assert.deepEqual([await page.locator('#date').inputValue(), await page.locator('#amount').inputValue()], ['2026-12-21', '123,45']);
  await click(page, 'Сохранить');
  await message(page, 'Добавлено: Еда');
  await go(page, 'edit/2');
  assert.equal(await page.locator('#date').inputValue(), '2026-12-01', 'исходная запись не изменилась');
  await page.getByRole('link', { name: 'Сделать шаблоном' }).click();
  await page.locator('#name').fill('Мой обед');
  await click(page, 'Сохранить');
  await message(page, 'Шаблон «Мой обед» сохранён');
  await page.getByRole('link', { name: 'Мой обед' }).waitFor();
  assert.deepEqual(errors, []);
});
