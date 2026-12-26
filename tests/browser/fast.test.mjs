// Быстрая запись и главный экран
import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, settle, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const type = async (page, line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };
const save = (page) => page.getByRole('button', { name: 'Сохранить', exact: true });
const count = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.operations.length);
const ids = (page) => page.evaluate(() => [...document.querySelectorAll('.page > *')].map((x) => x.querySelector('#balance') ? 'balance' : x.querySelector('#allowance, a[href="#limits"]') ? 'daily' : x.querySelector('#quick') ? 'quick' : x.matches('.month') ? 'month' : x.querySelector('h2')?.textContent === 'Расходы по категориям' ? 'expenses' : null).filter(Boolean));
const PHONE = { viewport: { width: 430, height: 932 } };
// Видно целиком внутри прокручиваемой части
const inside = (page, selector) => page.evaluate((s) => { const a = document.querySelector(s).getBoundingClientRect(); const b = document.getElementById('content').getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; }, selector);

test('понятная строка записывается сразу: отмена, правка; сомнительная открывает форму', async (t) => {
  const { page, errors } = await open(t, PHONE);
  await load(page, sample());
  await tab(page, 'overview');
  const before = await count(page);
  await type(page, 'еда 1 000 вчера');
  await message(page, 'Записано: 1');
  const text = (await page.locator('#message').textContent()).replace(/\s/g, ' ');
  assert.match(text, /Записано: 1 000 ₴, Еда, Общий, 20 декабря 2026/);
  assert.equal(await count(page), before + 1);
  assert.equal(await page.locator('#quick').inputValue(), '');
  await page.locator('#message').getByRole('button', { name: 'Отменить' }).click();
  await message(page, 'Отменено');
  assert.equal(await count(page), before);

  await type(page, 'еда 90');
  await message(page, 'Записано: 90');
  await page.locator('#message').getByRole('button', { name: 'Изменить' }).click();
  await page.getByRole('heading', { level: 1, name: 'Операция' }).waitFor();
  assert.equal(await page.locator('#amount').inputValue(), '90');
  await page.locator('#amount').fill('95');
  await save(page).click();
  await message(page, 'Изменено: Еда, 95');

  await tab(page, 'overview');
  await type(page, 'еда 2 85');
  await page.locator('#quick-hint', { hasText: 'Чисел несколько' }).waitFor();
  assert.equal(await count(page), before + 1);
  assert.deepEqual(errors, []);
});

test('«25 долларов книга»: без курса просит гривны у нужного поля, с курсом подставляет', async (t) => {
  const { page } = await open(t, PHONE);
  await load(page, sample());
  await tab(page, 'overview');
  await type(page, '25 долларов книга');
  await page.locator('#base-error, #base-note').first().waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'base');
  await save(page).click();
  const alert = page.getByRole('alert');
  assert.doesNotMatch(await page.locator('#operation-form').textContent(), /false|undefined|null/);
  await alert.getByText('Курс $ не задан').waitFor();
  assert.ok(await inside(page, '[role="alert"]'), 'ошибка на экране');
  const [a, b] = [await alert.boundingBox(), await page.locator('#base').boundingBox()];
  assert.ok(a.y - b.y - b.height < 40 && a.y > b.y, 'ошибка сразу под полем');
  await page.locator('#base').fill('1000');
  await save(page).click();
  await alert.getByText('Выберите категорию').waitFor();
  assert.ok(await inside(page, '[role="alert"]'));
  await page.getByRole('radio', { name: 'Другое' }).check();
  await save(page).click();
  await message(page, 'Добавлено: Другое, 25 $');

  const data = sample();
  data.settings.push({ id: 'rates', value: { USD: 400000, EUR: null, at: '2026-12-21' } });
  await tab(page, 'more');
  await load(page, data);
  await tab(page, 'overview');
  await type(page, '25 долларов книга');
  await page.locator('#base').waitFor();
  assert.equal(await page.locator('#base').inputValue(), '1000');
});

test('порядок «Обзора» по умолчанию; первые три блока помещаются на экран; свой порядок не меняется', async (t) => {
  const { page } = await open(t, PHONE);
  const data = sample();
  data.accounts.push({ id: 'cash', name: 'Наличные', currency: 'UAH', start: 5000, archived: false }, { id: 'c3', name: 'Белая карта', currency: 'UAH', start: 5000, archived: false }, { id: 'usd', name: 'Вложения', currency: 'USD', start: 10000, archived: false, kind: 'invest' });
  data.operations.push({ ...data.operations[1], id: 'o', categoryId: 'other', date: '2026-12-03' });
  data.categories.push({ id: 'gift', type: 'expense', name: 'Подарки', limit: null, archived: false });
  data.operations.push({ ...data.operations[1], id: 'g', categoryId: 'gift', amount: 100, base: 100, date: '2026-12-03' });
  data.settings.push({ id: 'rates', value: { USD: 400000, EUR: null, at: '2026-12-21' } });
  await load(page, data);
  await tab(page, 'overview');
  // Вырез и полоса «Домой», как на iPhone 14 Pro Max
  await page.evaluate(() => { const s = document.documentElement.style; s.setProperty('--safe-top', '59px'); s.setProperty('--safe-bottom', '34px'); });
  await settle(page);
  assert.deepEqual(await ids(page), ['balance', 'daily', 'quick', 'month', 'expenses']);
  assert.ok(await inside(page, '.card.quick'), 'быстрый ввод виден без прокрутки');
  const rows = page.locator('#top-expenses > li');
  assert.equal(await rows.count(), 3);
  await page.getByText('Ещё категорий: 1').click();
  await page.getByRole('link', { name: /^Подарки/ }).first().waitFor();

  const none = structuredClone(data);
  none.categories.forEach((c) => { c.limit = null; });
  await tab(page, 'more');
  await load(page, none);
  await tab(page, 'overview');
  await page.getByRole('link', { name: 'Задать лимит' }).waitFor();
  assert.deepEqual((await ids(page)).slice(0, 3), ['balance', 'daily', 'quick']);

  const own = structuredClone(data);
  own.settings.push({ id: 'overview', value: { order: ['month', 'expenses', 'balance', 'quick', 'daily'], hidden: ['goals'] } });
  await tab(page, 'more');
  await load(page, own);
  await tab(page, 'overview');
  assert.deepEqual(await ids(page), ['month', 'expenses', 'balance', 'quick', 'daily']);
});

test('«Сохранить» в форме всегда на экране, не закрывает поля и держится над клавиатурой', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  for (const [width, height] of [[320, 568], [430, 932], [932, 430], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await tab(page, 'add');
    await settle(page);
    const look = () => page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const [bar, content, nav] = [box('#save-bar button'), box('#content'), box('#nav')];
      return { bar, content, nav, side: nav.height > nav.width };
    });
    for (const where of ['верх', 'низ']) {
      if (where === 'низ') await page.locator('#content').evaluate((c) => { c.scrollTop = c.scrollHeight; });
      const { bar, content, nav, side } = await look();
      assert.ok(bar.top >= content.bottom - 1, `${width} ${where}: не закрывает поля`);
      assert.ok(bar.bottom <= (side ? height : nav.top) + 1 && bar.height >= 44, `${width} ${where}: над панелью`);
    }
    await page.locator('#note').scrollIntoViewIfNeeded();
    assert.ok(await inside(page, '#note'), `${width}: комментарий доступен`);
  }
  // Клавиатура iPhone закрывает низ, не меняя размера страницы
  await page.setViewportSize({ width: 430, height: 932 });
  await page.locator('#note').focus();
  await page.evaluate(() => {
    const seen = window.visualViewport;
    Object.defineProperty(seen, 'height', { configurable: true, get: () => 560 });
    Object.defineProperty(seen, 'offsetTop', { configurable: true, get: () => 90 });
    seen.dispatchEvent(new Event('resize'));
  });
  await settle(page);
  const bar = await page.locator('#save-bar button').boundingBox();
  assert.ok(bar.y >= 90 && bar.y + bar.height <= 650, `кнопка над клавиатурой: ${bar.y}`);
  assert.ok(await inside(page, '#note'), 'поле, в которое пишут, видно');
  await page.evaluate(() => { delete window.visualViewport.height; delete window.visualViewport.offsetTop; document.activeElement.blur(); window.visualViewport.dispatchEvent(new Event('resize')); });
  await page.waitForFunction(() => document.getElementById('shell').getBoundingClientRect().height === innerHeight);
  await tab(page, 'overview');
  assert.ok(await page.locator('#save-bar').isHidden());
  assert.equal(await balance(page), '4 126,55 ₴');
});
