// Таблица CSV и две колонки на большом экране
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load, open, settle, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const save = (page) => page.getByRole('button', { name: 'Сохранить таблицу' }).click();

test('таблица сохраняется файлом за выбранный период', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 430, height: 932 } });
  await load(page, sample());
  await page.getByRole('link', { name: 'Операции в таблицу (CSV)' }).click();
  await page.getByRole('heading', { level: 1, name: 'Таблица операций' }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), save(page)]);
  await page.locator('#message', { hasText: 'Таблица готова, операций: 4' }).waitFor();
  assert.equal(download.suggestedFilename(), 'iron-budget-2026-12-01_2026-12-31.csv');
  const bytes = await readFile(await download.path());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'метка UTF-8: без неё Excel испортит кириллицу');
  assert.match(bytes.toString('utf8'), /2026-12-01;Расход;123,45;UAH;Общий;Еда;обед <b>дома<\/b>\r\n/);

  await page.locator('#period').selectOption('own');
  await page.locator('#from').fill('2020-01-01');
  await page.locator('#to').fill('2020-01-31');
  await save(page);
  await page.getByRole('alert').getByText('операций нет').waitFor();
  assert.deepEqual(errors, []);
});

test('от 1200 — две колонки, уже — одна, порядок блоков тот же', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 1280, height: 800 } });
  const data = sample();
  data.operations.push({ ...data.operations[1], id: 'nov', date: '2026-11-10' });
  await load(page, data);
  await tab(page, 'overview');
  await settle(page);
  const look = () => page.evaluate(() => {
    const cards = [...document.querySelectorAll('.page .card:not(.tiles .card)')].filter((x) => x.offsetHeight).map((x) => x.getBoundingClientRect());
    const c = document.getElementById('content');
    return { lefts: new Set(cards.map((r) => Math.round(r.left)).filter((x, i) => cards[i].width > 300)).size, sideways: c.scrollWidth > c.clientWidth, titles: [...document.querySelectorAll('.page h2')].map((x) => x.textContent), columns: [...document.querySelectorAll('.column')].map((x) => x.offsetHeight), first: document.querySelector('.column #balance') !== null };
  });
  const big = await look();
  assert.deepEqual([big.lefts, big.sideways, big.columns.length, big.first], [2, false, 2, true]);
  assert.ok(Math.min(...big.columns) > Math.max(...big.columns) * 0.5, `колонки похожей длины: ${big.columns}`);
  for (const width of [1199, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForFunction(() => !document.querySelector('.column'));
    await settle(page);
    const small = await look();
    assert.deepEqual([small.lefts, small.sideways], [1, false], String(width));
    assert.deepEqual(small.titles, big.titles);
  }
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.locator('.column').first().waitFor();
  await tab(page, 'operations');
  assert.equal(await page.locator('.column').count(), 0);
  assert.deepEqual(errors, []);
});
