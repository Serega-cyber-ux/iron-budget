// Пример, голос, чек, «могу ли купить», закалка.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, load, open, settle, setup, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const phone = { viewport: { width: 430, height: 932 } };
const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const stored = (page) => page.evaluate(() => localStorage.getItem('iron-budget:data'));

// QR-код выдуманного чека на 780,50 ₴ от 19 декабря
const QR = '11111110001011011110001101000010101010101010001111111,10000010010000100011001110101010010110010111001000001,10111010011110001001011001110011101111000101001011101,10111010011000011101100011010010010010000110101011101,10111010010000011000101011111111000000110110001011101,10000010110110100001110010001000001110011110001000001,11111110101010101010101010101010101010101010101111111,00000000011000000010011110001011011010000100100000000,10010110110111110110101111111010011111001001110100000,10101100000011001011101111010100010001010001010011001,01111011011111001010110000110101111010000001011010010,10001101100000100101011000101110010001110001111110110,11100110101110010000011001011000110111011101010010000,10001100011000011010010000000010011011001100011011010,00100110110110010110101000001111010110001000110110011,11011000000110111001110101010000110010111111010011011,11001110000111001101000110000111110010110111000010010,11000000111110111101011101111101010000111000110000111,00001010000110000111001001111001111010010101110011111,11001101001010010011001000000101100011100100011010011,00001111111110100010001101101110000010101010100111111,11111000111101101111000100100101000000111100010000001,00000010001011000111110110100101101011110100011111000,00000101100111001010001001100001000100111010010010100,10101111101101110001111111111100111010111111111110001,00001000111100110000100110001100101000011101100011010,11011010101110010001001110101001001110111000101010011,11101000101101101100110110001001010011001101100010001,11101111101000000010000111111010001011100111111110011,10100001110011111010001100010001010101100101110101011,00111110011110101011011000110101010011001000001100111,01111000010100110000111011001100111101000011000101010,10100110011111000100011100000011001011001010100000110,01111001111010011010011000000100010001010101011000011,01000111000001000110111011111111001010000101000011000,10100001111111110010111010010001101110111000111000110,00010011011100100110101001111111100011111000110100101,10010100100101010010100000110101000100001100000101100,00101111010001011110010100010100001111100000011011011,10101001000010101010111101010100100111001110111011000,10100110111101001100111001100011111110100111000100000,11000101011010010010010110010001100001100001010000001,11011110011011011100011010100100100111101001101000001,01100000101100110010101100101101101101100111000100001,00010010010011011101101011111101000000111110111111101,00000000111101010011001110001100110110011100100010011,11111110011001111001000010101100011100010100101011100,10000010101000000011000110001100110111110000100010101,10111010011101010000001111111110101010111001111111001,10111010110110000100001111000101001000011001101011001,10111010011010101000010000010100001001111100000111000,10000010000111110111100010110011100010001101010100010,11111110101101011000011010111000101011000011111111010'.split(',');
// Рисуем «фото»: длинный чек, код внизу под углом
const photo = (page, code) => page.evaluate(async (rows) => {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 1500, height: 3000 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#cfcabf'; ctx.fillRect(0, 0, 1500, 3000);
  ctx.fillStyle = '#f7f5ef'; ctx.fillRect(250, 100, 1000, 2800);
  ctx.fillStyle = '#444'; for (let y = 200; y < 1900; y += 70) ctx.fillRect(330, y, 500 + (y % 300), 24);
  if (rows) {
    ctx.translate(750, 2350); ctx.rotate(0.12);
    const size = 11; const half = rows.length * size / 2;
    ctx.fillStyle = '#333';
    rows.forEach((row, y) => [...row].forEach((on, x) => { if (on === '1') ctx.fillRect(x * size - half, y * size - half, size + 0.5, size + 0.5); }));
  }
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
}, code).then((text) => ({ name: 'check.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(text, 'base64') }));

test('пример: открывается до настройки, ничего не пишет в телефон, выход возвращает к началу', async (t) => {
  const { page, url, errors } = await setup(t, phone);
  await page.clock.setFixedTime(NOW);
  await page.goto(url);
  const before = await stored(page);
  await click(page, 'Посмотреть пример');
  await page.locator('#demo').waitFor();
  await page.locator('#allowance').waitFor();
  await page.locator('#quick').fill('такси двести сорок');
  await page.locator('#quick').press('Enter');
  await message(page, 'Записано: 240');
  await tab(page, 'more');
  await click(page, 'Сохранить в файл');
  await message(page, 'Это пример');
  await page.evaluate(() => { location.hash = 'goals'; });
  await page.getByText('Отпуск').first().waitFor();
  assert.equal(await stored(page), before, 'настоящие записи не тронуты');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), []);
  await page.locator('#demo button').click();
  await page.getByRole('button', { name: 'Настроить', exact: true }).waitFor();
  assert.ok(!(await page.locator('#demo').isVisible()));
  assert.deepEqual(errors, []);
});

test('пример не дотягивается до уже сохранённых записей', async (t) => {
  const { page } = await open(t, phone);
  await load(page, sample());
  const before = await stored(page);
  await page.evaluate(() => { sessionStorage.setItem('iron-budget:demo', '1'); });
  await page.reload();
  await tab(page, 'overview');
  await page.locator('#quick').fill('кофе 85');
  await page.locator('#quick').press('Enter');
  await message(page, 'Записано');
  assert.equal(await stored(page), before);
  await page.locator('#demo button').click();
  await page.locator('#demo').waitFor({ state: 'hidden' });
  await page.getByText('Обед').first().waitFor();
  assert.equal(await stored(page), before);
});

test('голосом: курсор в строке и подсказка про микрофон', async (t) => {
  const { page } = await open(t, phone);
  await load(page, sample());
  await tab(page, 'overview');
  await page.locator('#tool-voice').click();
  await page.locator('#voice-hint').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'quick');
});

test('чек: сумма и дата попадают в форму, в сеть ничего не уходит, без кода — понятный ответ', async (t) => {
  const { page, url, errors } = await open(t, phone);
  await load(page, sample());
  await tab(page, 'overview');
  const away = [];
  page.on('request', (r) => { if (!r.url().startsWith(url) && !/^(blob|data):/.test(r.url())) away.push(r.url()); });
  await page.locator('#receipt').setInputFiles(await photo(page, QR));
  await page.locator('#quick-hint', { hasText: 'Из чека' }).waitFor();
  assert.deepEqual([await page.locator('#amount').inputValue(), await page.locator('#date').inputValue()], ['780,50', '2026-12-19']);
  await page.getByRole('radio', { name: 'Еда' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  await tab(page, 'overview');
  await page.locator('#receipt').setInputFiles(await photo(page, null));
  await message(page, 'Не вижу QR-код');
  assert.deepEqual(away.filter((x) => !x.includes('/bank/currency')), []);
  assert.deepEqual(errors, []);
});

test('чек читается и без интернета', async (t) => {
  const { page, server, ctx } = await open(t, phone);
  await load(page, sample());
  await page.reload();
  await page.locator('#offline', { hasText: 'Готова' }).waitFor();
  const shot = await photo(page, QR);
  server.closeAllConnections();
  server.close();
  await ctx.setOffline(true);
  await tab(page, 'overview');
  await page.locator('#receipt').setInputFiles(shot);
  await page.locator('#quick-hint', { hasText: 'Из чека' }).waitFor();
});

test('могу ли купить: ответ сразу, запись, желание, дни работы', async (t) => {
  const { page, errors } = await open(t, phone);
  const data = sample();
  data.accounts[0].start = 5000000;
  await load(page, data);
  await tab(page, 'overview');
  await page.locator('#tool-buy').click();
  await page.locator('#amount').fill('1');
  assert.equal(await page.locator('#verdict').textContent(), '✓ Да, можно');
  await page.locator('#amount').fill('99999999');
  assert.match(await page.locator('#verdict').textContent(), /не хватает/);
  await page.getByText('Как считаются дни работы').click();
  await page.locator('#work-days').fill('0');
  await page.locator('#work').getByRole('button', { name: 'Сохранить' }).click();
  await page.getByRole('alert').getByText('от 1 до 31').waitFor();
  await page.locator('#work-days').fill('20');
  await page.locator('#work-income').fill('20000');
  await page.locator('#work').getByRole('button', { name: 'Сохранить' }).click();
  await message(page, 'настроена');
  await page.locator('#amount').fill('2500');
  assert.equal(await page.locator('#verdict-work').textContent(), 'Это 2,5 дня работы.');
  await click(page, 'Подумать 30 дней');
  await page.getByRole('alert').getByText('Укажите').waitFor();
  await page.locator('#name').fill('Наушники');
  await click(page, 'Подумать 30 дней');
  await message(page, 'Наушники');
  await page.locator('small', { hasText: '2,5 дня работы' }).waitFor();
  await page.evaluate(() => { location.hash = 'buy'; });
  await page.locator('#amount').fill('300');
  await click(page, 'Записать покупку');
  await page.locator('#operation-form').waitFor();
  assert.equal(await page.locator('#amount').inputValue(), '300');
  assert.deepEqual(errors, []);
});

test('закалка: уровень виден в «Планах» и поздравляет один раз', async (t) => {
  const { page } = await open(t, phone);
  const data = sample();
  data.operations = [1, 2, 3, 4, 5, 6].map((d) => ({ ...data.operations[1], id: `d${d}`, date: `2026-12-0${d}` }));
  await load(page, data);
  await tab(page, 'overview');
  await page.locator('#quick').fill('еда 50');
  await page.locator('#quick').press('Enter');
  await message(page, 'Новый уровень закалки: «Железо»');
  await page.locator('#quick').fill('еда 60');
  await page.locator('#quick').press('Enter');
  await message(page, 'Записано: 60');
  assert.ok(!(await page.locator('#message').textContent()).includes('уровень'));
  await tab(page, 'goals');
  assert.equal(await page.locator('#steel-level').textContent(), 'Железо');
  assert.match(await plain(page.locator('#steel-card')), /Дней учёта: 7\. До уровня «Сталь» — ещё 23 дня/);
});

test('на 320 точках новое помещается, выключенное пропадает', async (t) => {
  const { page } = await open(t, { viewport: { width: 320, height: 640 } });
  const data = sample();
  await load(page, data);
  for (const id of ['overview', 'buy', 'goals', 'add']) {
    await page.evaluate((x) => { location.hash = x; }, id);
    await page.locator('#content h1').waitFor();
    await settle(page);
    assert.ok(await page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; }), id);
  }
  data.settings = [{ id: 'features', value: { off: ['voice', 'receipt', 'buy', 'steel', 'work'] } }];
  await tab(page, 'more');
  await load(page, data);
  await tab(page, 'overview');
  await page.locator('#quick').waitFor();
  assert.equal(await page.locator('.tools, #steel-card').count(), 0);
});
