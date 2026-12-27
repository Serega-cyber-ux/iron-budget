import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

test('год: открыть с главного, выбрать месяц и категорию, прошлый год', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 320, height: 568 } });
  const data = sample();
  data.operations.push({ ...data.operations[1], id: 'old', date: '2025-05-10', amount: 40000, base: 40000 });
  await load(page, data);
  await tab(page, 'overview');
  await page.getByRole('link', { name: 'Статистика за год' }).click();
  await page.locator('#year', { hasText: '2026' }).waitFor();
  await settle(page);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; }));
  await page.getByText('с 1 января по 21 декабря').waitFor();
  const chart = page.locator('#month-of-years');
  assert.match(await page.locator('#month-of-year').textContent(), /^Декабрь 2026/);
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  await page.mouse.click(box.x + (box.width * 4.5) / 12, box.y + 60);
  assert.match(await page.locator('#month-of-year').textContent(), /^Май 2026: 0.*год назад 400/);
  await page.locator('#what').selectOption({ label: 'Кино' });
  assert.match(await page.locator('#month-of-year').textContent(), /^Май 2026: 0[^·]*$/, 'месяц остался, сравнивать не с чем');
  await page.getByRole('button', { name: 'Прошлый год' }).click();
  await page.locator('#year', { hasText: '2025' }).waitFor();
  assert.match(await page.locator('#year-expense').textContent(), /400/);
  assert.deepEqual(errors, []);
});
