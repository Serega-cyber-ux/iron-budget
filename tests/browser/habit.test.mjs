// «Ещё», привычка и внешний вид.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const go = async (page, id) => { await page.evaluate((x) => { location.hash = x; }, id); await page.locator('.back').waitFor(); };
const phone = { viewport: { width: 430, height: 932 } };

test('«Сегодня без трат» одним нажатием, с отменой; после траты отметка уходит', async (t) => {
  const { page, errors } = await open(t, phone);
  await load(page, sample());
  await tab(page, 'overview');
  await click(page, 'Сегодня без трат');
  await message(page, 'Сегодня без трат');
  await page.locator('#quiet-done').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Сегодня без трат' }).count(), 0);
  await click(page, 'Отменить');
  await message(page, 'Отменено');
  await click(page, 'Сегодня без трат');
  await page.locator('#quiet-done').waitFor();
  await tab(page, 'add');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await page.locator('#amount').fill('50');
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  await tab(page, 'overview');
  await page.locator('#last').waitFor();
  assert.equal(await page.locator('#quiet-done').count(), 0);
  assert.deepEqual(errors, []);
});

test('дата последней копии видна и честная', async (t) => {
  const { page } = await open(t, phone);
  const line = page.locator('#last-backup');
  await tab(page, 'add');
  await page.getByRole('radio', { name: 'Доход' }).check();
  await page.getByRole('radio', { name: 'Зарплата' }).check();
  await page.locator('#amount').fill('5000');
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  await tab(page, 'more');
  await line.filter({ hasText: 'Копию ещё не сохраняли' }).waitFor();
  await Promise.all([page.waitForEvent('download'), page.locator('#content').getByRole('button', { name: 'Сохранить в файл' }).click()]);
  await line.filter({ hasText: 'Последняя копия: 21 декабря 2026. В ней всё' }).waitFor();
  await tab(page, 'overview');
  await click(page, 'Сегодня без трат');
  await message(page, 'Сегодня без трат');
  await tab(page, 'more');
  await line.filter({ hasText: 'После неё были изменения' }).waitFor();
});

test('ошибка гаснет, когда поле исправляют, и не гаснет от правки другого поля', async (t) => {
  const { page, errors } = await open(t, phone);
  await load(page, sample());
  await tab(page, 'add');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await click(page, 'Сохранить');
  await page.locator('#amount-error').waitFor();
  await page.locator('#note').fill('кофе');
  assert.equal(await page.locator('#amount-error').count(), 1);
  await page.locator('#amount').pressSequentially('5');
  assert.equal(await page.locator('#amount-error').count(), 0);
  await go(page, 'goal/new');
  await click(page, 'Сохранить');
  await page.getByRole('alert').waitFor();
  await page.locator('#name').pressSequentially('Отпуск');
  assert.equal(await page.getByRole('alert').count(), 0);
  assert.equal(await page.locator('#name').inputValue(), 'Отпуск', 'фокус и текст на месте');
  // И не возвращается после перерисовки
  await tab(page, 'overview');
  await go(page, 'goal/new');
  assert.equal(await page.getByRole('alert').count(), 0);
  assert.deepEqual(errors, []);
});

test('на 320 точках «Перевод» — в одну строку, и крупным шрифтом тоже', async (t) => {
  const { page } = await open(t, { viewport: { width: 320, height: 640 } });
  const data = sample();
  data.accounts.push({ ...data.accounts[0], id: 'a2', name: 'Карта' });
  for (const scale of [1, 1.3]) {
    data.settings = [{ id: 'look', value: { preset: 'iron', overrides: { scale } } }];
    await tab(page, 'more');
    await load(page, data);
    await tab(page, 'add');
    const box = await page.locator('.segments label > span').evaluateAll((list) => list.map((x) => {
      const r = document.createRange(); r.selectNodeContents(x);
      const w = r.getBoundingClientRect(); const own = x.getBoundingClientRect();
      return { lines: new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size, inside: w.left >= own.left && w.right <= own.right + 0.5 };
    }));
    assert.deepEqual(box, Array(3).fill({ lines: 1, inside: true }), String(scale));
  }
});

test('«Ещё» короче: редкое сложено, простые слова, ничего не пропало', async (t) => {
  const { page } = await open(t, phone);
  await load(page, sample());
  await tab(page, 'more');
  const extra = page.locator('#more-extra');
  assert.ok(!(await extra.getByRole('link', { name: 'Уведомления' }).isVisible()));
  const links = await page.locator('.menu a').evaluateAll((list) => list.map((a) => a.getAttribute('href')));
  for (const id of ['accounts', 'categories', 'reports', 'year', 'templates', 'bank', 'rates', 'features', 'look', 'push', 'order-overview', 'order-nav', 'lock', 'sync']) assert.ok(links.includes(`#${id}`), id);
  await extra.locator('summary').click();
  await extra.getByRole('link', { name: 'Уведомления' }).click();
  await page.getByText('Для опытных: нужен свой сервер').waitFor();
  await tab(page, 'more');
  await extra.getByRole('link', { name: 'Уведомления' }).waitFor(); // раскрытое помнится
  for (const id of ['more', 'bank', 'push', 'sync', 'features']) {
    await page.evaluate((x) => { location.hash = x; }, id);
    await page.locator('#content h1').waitFor();
    const words = await page.locator('#content').innerText();
    assert.doesNotMatch(words, /Токен|\(CSV\)|имя\.workers\.dev/, id);
  }
});

test('оформление: сначала 6 тем, остальные под «Все темы», выбранная видна всегда', async (t) => {
  const { page } = await open(t, phone);
  await go(page, 'look');
  const shown = page.locator('.themes .theme');
  assert.equal(await shown.count(), 6);
  assert.doesNotMatch(await page.locator('#content').innerText(), /false|undefined|null/);
  await page.locator('#all-themes').click();
  assert.equal(await shown.count(), 29);
  await page.locator('#theme-coffee').click();
  await page.getByRole('radio', { name: 'Светлые' }).check();
  assert.equal(await page.locator('#theme-coffee').count(), 0);
  await page.locator('#all-themes').click();
  assert.equal(await shown.count(), 6);
  assert.equal(await page.locator('#theme-coffee').getAttribute('aria-pressed'), 'true');
});
