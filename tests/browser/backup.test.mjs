import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setup, offlineReady } from './helpers.mjs';
import { fromBackup, toBackup } from '../../js/data.js';
import { sample } from '../sample.mjs';

const NOW = new Date('2026-12-21T10:00:00Z');
const file = (data) => ({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : toBackup(data, NOW)) });
const smaller = () => { const d = sample(); d.operations = d.operations.slice(0, 1); return d; };

async function open(t, options) {
  const env = await setup(t, options);
  await env.page.clock.setFixedTime(NOW);
  await env.page.goto(`${env.url}#more`);
  await offlineReady(env.page);
  return env;
}

async function load(page, data) {
  await page.locator('#file').setInputFiles(file(data));
  await page.getByRole('button', { name: 'Загрузить', exact: true }).click();
  await page.locator('#message', { hasText: 'Загружено операций' }).waitFor();
}

const balance = async (page) => {
  await page.locator('#nav a[href="#overview"]').click();
  return (await page.locator('#balance').textContent()).replaceAll('\u00a0', ' ');
};

test('файл загружается, данные остаются после перезапуска и очистки localStorage', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  assert.equal(await balance(page), '4 126,55 ₴');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  assert.equal(await balance(page), '4 126,55 ₴');
  assert.deepEqual(errors, []);
});

test('до подтверждения и после отмены данные не меняются', async (t) => {
  const { page } = await open(t);
  await page.locator('#file').setInputFiles(file(sample()));
  await page.getByRole('button', { name: 'Отмена' }).click();
  await page.locator('#nav a[href="#overview"]').click();
  await page.getByRole('heading', { name: 'Пока пусто' }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.length), 0);
});

test('неподходящий файл: понятная ошибка, данные целы', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await page.locator('#file').setInputFiles(file('{"app":"winter-arc"}'));
  await page.locator('#message', { hasText: 'это не копия Iron Budget' }).waitFor();
  assert.equal(await balance(page), '4 126,55 ₴');
});

test('загрузку другого файла можно отменить', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await load(page, smaller());
  assert.equal(await balance(page), '5 000 ₴');
  await page.locator('#nav a[href="#more"]').click();
  await page.getByRole('button', { name: 'Вернуть прежние данные' }).click();
  await page.locator('#message', { hasText: 'возвращены' }).waitFor();
  assert.equal(await balance(page), '4 126,55 ₴');
});

test('сохранённый файл открывается без потерь', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Сохранить в файл' }).click(),
  ]);
  assert.equal(download.suggestedFilename(), 'iron-budget-2026-12-21.json');
  assert.deepEqual(fromBackup(await readFile(await download.path(), 'utf8')), sample());
});

test('месяцы переключаются', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await balance(page);
  assert.equal(await page.locator('#month').textContent(), 'Декабрь 2026');
  await page.getByRole('button', { name: 'Предыдущий месяц' }).click();
  assert.equal(await page.locator('#month').textContent(), 'Ноябрь 2026');
  assert.ok(await page.getByRole('button', { name: 'Предыдущий месяц' }).isDisabled());
});

test('с данными ничего не вылезает вбок', async (t) => {
  for (const [width, height] of [[320, 568], [430, 932], [932, 430], [1440, 900]]) {
    const { page } = await open(t, { viewport: { width, height } });
    const data = sample();
    Object.assign(data.operations[1], { note: 'о'.repeat(200), amount: 999999999999, base: 999999999999 });
    await load(page, data);
    for (const id of ['overview', 'operations', 'budget', 'more']) {
      await page.locator(`#nav a[href="#${id}"]`).click();
      const wide = await page.evaluate(() => [...document.querySelectorAll('.content, .card')].filter((n) => n.scrollWidth > n.clientWidth).length);
      assert.equal(wide, 0, `${id} ${width}x${height}`);
    }
  }
});
