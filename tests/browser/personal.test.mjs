import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, load, open, settle, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const go = async (page, id) => { await page.evaluate((x) => { location.hash = x; }, id); await page.locator('.back').waitFor(); };
const color = (page, selector, name = 'backgroundColor') => page.locator(selector).first().evaluate((n, x) => getComputedStyle(n)[x], name);
const plain = async (locator) => (await locator.textContent()).replaceAll('\u00a0', ' ');

test('валюта: счёт с курсом, обмен, трата, смена курса', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  await tab(page, 'add');
  assert.equal(await page.getByRole('radio', { name: '$' }).count(), 0, 'без курса выбор валюты не мешает');
  await go(page, 'account/new');
  await page.getByLabel('Название').fill('Доллары');
  await page.getByRole('radio', { name: '$' }).check();
  await page.locator('#rate').fill('40');
  await click(page, 'Сохранить');
  await message(page, 'Доллары');

  // Обмен: 1000 ₴ → 25 $ по курсу, но в обменнике дали 24
  await tab(page, 'add');
  await page.getByRole('radio', { name: 'Перевод' }).check();
  await page.locator('#toAccountId').selectOption({ label: 'Доллары' });
  await page.locator('#amount').fill('1000');
  assert.equal(await page.locator('#toAmount').inputValue(), '25');
  await page.locator('#toAmount').fill('24');
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  assert.match(await plain(page.locator('#results')), /пришло 24 \$/);
  assert.equal(await balance(page), '4 086,55 ₴');

  await tab(page, 'add');
  await page.locator('#accountId').selectOption({ label: 'Доллары' });
  await page.locator('#amount').fill('1,50');
  assert.equal(await page.locator('#base').inputValue(), '60');
  await page.getByRole('radio', { name: 'Еда' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
  assert.equal(await balance(page), '4 026,55 ₴');
  assert.match(await plain(page.locator('.card', { has: page.locator('#balance') })), /Доллары22,50 \$.*1 \$ = 40 ₴/);

  await go(page, 'rates');
  await page.locator('#USD').fill('50');
  await click(page, 'Сохранить');
  await message(page, 'Курсы сохранены');
  assert.equal(await balance(page), '4 251,55 ₴');
  assert.deepEqual(errors, []);
});

const slide = (page, label, value) => page.getByRole('slider', { name: label }).fill(String(value));
const variable = (page, name) => page.evaluate((n) => document.documentElement.style.getPropertyValue(n), name);
const leave = async (page) => { await page.locator('.back').click(); await message(page, 'Оформление изменено'); };

test('оформление: видно сразу, сохраняется само, отменяется, переживает перезапуск', async (t) => {
  const { page, errors } = await open(t);
  const before = await color(page, 'body');
  await go(page, 'look');
  await page.locator('.back').click();
  await page.locator('#version').waitFor();
  assert.ok(await page.locator('#message').isHidden(), 'без изменений и сохранять нечего');

  await go(page, 'look');
  await page.locator('#all-themes').click();
  await click(page, 'Мятный');
  assert.equal(await color(page, 'body'), 'rgb(241, 250, 246)');
  await leave(page);
  await page.locator('#message button').click();
  await message(page, 'Отменено');
  assert.equal(await color(page, 'body'), before);

  await go(page, 'look');
  await click(page, 'Цвета');
  await page.getByLabel('Фон', { exact: true }).fill('#ffeedd');
  await page.getByLabel('Акцент', { exact: true }).fill('#1c6dd0');
  await click(page, 'Текст');
  await slide(page, 'Размер текста', 130);
  await page.getByLabel('Имя для приветствия').fill('Оля');
  await click(page, 'Форма и плотность');
  await slide(page, 'Скругление углов', 0);
  await leave(page);
  await page.reload();
  await page.locator('#version').waitFor();
  assert.equal(await color(page, 'body'), 'rgb(255, 238, 221)');
  assert.equal(await color(page, '.button:not(.plain)'), 'rgb(28, 109, 208)');
  assert.equal(await color(page, '.card', 'borderRadius'), '0px');
  assert.equal(await variable(page, '--size'), '1.3');
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), '#ffeedd');
  await tab(page, 'overview');
  assert.equal(await page.locator('#today').textContent(), 'Добрый день, Оля · понедельник, 21 декабря');
  assert.deepEqual(errors, []);
});

test('закрыли приложение на странице оформления — изменения не пропали', async (t) => {
  const { page } = await open(t);
  await go(page, 'look');
  await click(page, 'Океан');
  await page.reload();
  await page.locator('.back').waitFor();
  assert.equal(await color(page, 'body'), 'rgb(4, 20, 28)');
});

test('вкладки оформления: каждая настройка действует, шаг назад, сброс', async (t) => {
  const { page, errors } = await open(t);
  await go(page, 'look');
  await page.locator('#all-themes').click();
  assert.equal(await page.locator('.theme').count(), 29);
  await page.getByRole('radio', { name: 'Светлые' }).check();
  const light = await page.locator('.theme').count();
  await page.getByRole('radio', { name: 'Тёмные' }).check();
  assert.equal(light + await page.locator('.theme').count(), 29);

  await page.getByLabel('Какой вид вы хотите').fill('светлый, мятные акценты, без анимации');
  await click(page, 'Подобрать по описанию');
  await page.getByText('Учтено: основа «Светлый минимализм»').waitFor();
  assert.equal(await variable(page, '--accent'), '#3ddc84');
  await click(page, 'Отменить шаг');
  assert.equal(await variable(page, '--bg'), '#07080B'.toLowerCase());

  await click(page, 'Цвета');
  await click(page, 'Пара цветов 3');
  assert.equal(await page.getByRole('button', { name: 'Пара цветов 3', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByLabel('Текст', { exact: true }).fill('#222222');
  await page.locator('#look-warning', { hasText: 'плохо читается' }).waitFor();
  await click(page, 'Вернуть как в шаблоне: Текст');
  assert.equal(await page.locator('#look-warning').count(), 0);
  await click(page, 'Светлая');
  assert.ok(await page.evaluate(() => document.documentElement.style.colorScheme === 'light'));
  await click(page, 'Сбросить к шаблону');
  assert.equal(await variable(page, '--bg'), '#07080b');

  await click(page, 'Фон');
  await page.getByRole('radio', { name: 'Градиент' }).check();
  await slide(page, 'Угол', 90);
  await slide(page, 'Яркость узора', 100);
  await page.getByLabel('Цвет 1').fill('#00ff00');
  assert.match(await variable(page, '--bg-image'), /linear-gradient\(90deg, ?rgba\(0, ?255, ?0, ?1\)/);

  await click(page, 'Текст');
  await page.getByLabel('Шрифт заголовков и сумм').selectOption({ label: 'Моноширинный' });
  await slide(page, 'Жирность заголовков', 300);
  await page.getByRole('radio', { name: 'Широко' }).check();
  await slide(page, 'Толщина значков', 3);
  await page.getByLabel('Заголовки заглавными').check();
  const h1 = await page.locator('h1').evaluate((n) => { const s = getComputedStyle(n); return [s.fontWeight, s.textTransform, s.letterSpacing !== 'normal', s.fontFamily.includes('Menlo')]; });
  assert.deepEqual(h1, ['300', 'uppercase', true, true]);
  assert.equal(await color(page, '#nav a[href="#more"] svg', 'strokeWidth'), '3px');

  await click(page, 'Форма и плотность');
  await page.getByRole('radio', { name: 'Компактно' }).check();
  await slide(page, 'Толщина рамок', 3);
  await page.getByRole('radio', { name: 'Без теней' }).check();
  await slide(page, 'Непрозрачность карточек', 50);
  await slide(page, 'Размытие под карточками', 20);
  await page.getByLabel('Свечение акцентов').check();
  const card = await page.locator('.card').first().evaluate((n) => { const s = getComputedStyle(n); return [s.borderTopWidth, s.paddingTop, s.backdropFilter, s.backgroundColor]; });
  assert.deepEqual([card[0], card[1]], ['3px', '12.8px']);
  assert.match(card[2], /blur\(20px\)/);
  assert.match(card[3], /0\.5\)/);

  await click(page, '🎲 Случайная тема');
  await click(page, 'Отменить шаг');
  assert.equal(await variable(page, '--border'), '3px');
  assert.deepEqual(errors, []);
});

test('код темы: скопировать, вставить, неверный не ломает', async (t) => {
  const { page, errors } = await open(t, { permissions: ['clipboard-read', 'clipboard-write'] });
  await go(page, 'look');
  await page.locator('#all-themes').click();
  await click(page, 'Ретро-волна');
  await click(page, 'Мои темы');
  await click(page, 'Скопировать код');
  await message(page, 'Код темы скопирован');
  const code = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByLabel('Вставить код').fill('не код');
  await click(page, 'Применить код');
  await page.getByRole('alert').getByText('не похоже на код').waitFor();
  assert.equal(await page.getByLabel('Вставить код').inputValue(), 'не код');
  const retro = await color(page, 'body');
  await click(page, 'Шаблоны');
  await click(page, 'Мятный');
  await click(page, 'Мои темы');
  await page.getByLabel('Вставить код').fill(code);
  await click(page, 'Применить код');
  assert.equal(await color(page, 'body'), retro);
  assert.deepEqual(errors, []);
});

test('главный экран и панель: переставить, скрыть, вернуть', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await go(page, 'order-overview');
  // Опускаем «Остаток» под «Доход и расход», сколько бы блоков между ними ни было
  const below = () => page.evaluate(() => Boolean(document.getElementById('down-month').compareDocumentPosition(document.getElementById('down-balance')) & Node.DOCUMENT_POSITION_FOLLOWING));
  for (let i = 0; i < 10 && !(await below()); i++) await click(page, 'Ниже: Остаток и счета');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'down-balance');
  await page.getByRole('checkbox', { name: 'Крупные траты' }).uncheck();
  await click(page, 'Сохранить');
  await message(page, 'главный экран');
  await tab(page, 'overview');
  const titles = await page.locator('.page h2').allTextContents();
  assert.ok(titles.indexOf('Остаток') > titles.indexOf('Расход'));
  assert.ok(!titles.includes('Крупные траты'));

  await go(page, 'order-nav');
  await page.getByRole('checkbox', { name: 'Планы' }).uncheck();
  assert.equal(await page.getByRole('checkbox', { name: 'Ещё' }).count(), 0);
  await click(page, 'Выше: Ещё');
  await click(page, 'Сохранить');
  await message(page, 'панель');
  const links = () => page.locator('#nav a').allTextContents();
  assert.deepEqual(await links(), ['Обзор', 'Операции', 'Добавить', 'Бюджет', 'Ещё']);
  await page.locator('.menu').getByRole('link', { name: 'Планы' }).click();
  await page.getByRole('heading', { name: 'Копилка' }).waitFor();
  assert.equal(await page.locator('#nav a[aria-current]').textContent(), 'Ещё');
  await tab(page, 'more');
  await click(page, 'Отменить');
  await message(page, 'Отменено');
  assert.equal((await links()).length, 6);
});

test('порядок категорий действует в выборе', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await go(page, 'order-expense');
  await click(page, 'Выше: Другое');
  await click(page, 'Выше: Другое');
  await click(page, 'Сохранить');
  await message(page, 'порядок расходов');
  await tab(page, 'add');
  assert.deepEqual(await page.locator('input[name="categoryId"] + span').allTextContents(), ['Другое', 'Еда', 'Кино']);
});

test('шаблон и своя тема: применить, сохранить, удалить, вернуть', async (t) => {
  const { page, errors } = await open(t);
  await go(page, 'look');
  await click(page, 'Океан');
  assert.equal(await color(page, 'body'), 'rgb(4, 20, 28)');
  await click(page, 'Мои темы');
  await click(page, 'Сохранить как свою тему');
  await page.getByRole('alert').getByText('Укажите название темы').waitFor();
  await page.locator('#themeName').fill('Глубина');
  await click(page, 'Сохранить как свою тему');
  await message(page, 'Тема «Глубина» сохранена');
  await click(page, 'Шаблоны');
  await click(page, 'Бумага');
  await click(page, 'Мои темы');
  await click(page, 'Глубина');
  await leave(page);
  await page.reload();
  await page.locator('#version').waitFor();
  assert.equal(await color(page, 'body'), 'rgb(4, 20, 28)');

  await go(page, 'look');
  await click(page, 'Мои темы');
  await click(page, 'Удалить');
  await message(page, 'Удалена тема');
  assert.equal(await page.locator('.theme').count(), 0);
  await click(page, 'Цвета');
  await click(page, 'Пара цветов 1');
  const picked = await variable(page, '--accent');
  await click(page, 'Отменить');
  await message(page, 'Отменено');
  assert.equal(await variable(page, '--accent'), picked, 'несохранённый цвет остался');
  await click(page, 'Мои темы');
  await page.locator('.theme', { hasText: 'Глубина' }).waitFor();
  assert.deepEqual(errors, []);
});

test('значок и цвет категории видны в операциях', async (t) => {
  const { page, errors } = await open(t);
  await load(page, sample());
  await go(page, 'category/food');
  await page.getByText('Значок и цвет').click();
  await page.getByRole('radio', { name: 'Кофе' }).check();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'icon-coffee', 'выбор не сбивается');
  await page.getByRole('radio', { name: 'Зелёный' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Категория «Еда» сохранена');
  await tab(page, 'operations');
  assert.equal(await page.locator('.op', { hasText: 'Еда' }).first().locator('.tile').evaluate((n) => n.style.getPropertyValue('--tile')), '#0aac23');
  assert.deepEqual(errors, []);
});

const moving = (page) => page.evaluate(() => document.getElementById('content').getAnimations({ subtree: true }).length);

test('появление — при переходе, а не при каждой перерисовке; выключается', async (t) => {
  const { page } = await open(t);
  await load(page, sample());
  await page.locator('#nav a[href="#overview"]').click();
  assert.ok(await moving(page) > 0);
  await page.waitForFunction(() => !document.getElementById('content').getAnimations({ subtree: true }).some((a) => a.playState === 'running'));

  await go(page, 'look');
  await click(page, 'Форма и плотность');
  await page.getByRole('radio', { name: 'Выключены' }).check();
  await page.locator('#nav a[href="#overview"]').click();
  assert.equal(await moving(page), 0);
});

test('если в системе включено «Уменьшение движения», ничего не движется', async (t) => {
  const { page } = await open(t, { reducedMotion: 'reduce' });
  await page.locator('#nav a[href="#overview"]').click();
  assert.equal(await moving(page), 0);
});

test('на узком экране и с крупным текстом ничего не вылезает', async (t) => {
  const { page } = await open(t, { viewport: { width: 320, height: 568 } });
  const data = sample();
  data.settings.push({ id: 'look', value: { size: '1.3', font: 'mono', head: 'mono', density: 'roomy' } });
  data.categories[0].name = 'Продуктымагазинидоставканадом';
  await load(page, data);
  const bad = [];
  for (const id of ['overview', 'operations', 'add', 'budget', 'goals', 'more', 'look', 'category/food', 'order-overview']) {
    await page.evaluate((x) => { location.hash = x; }, id);
    await page.waitForTimeout(60);
    await settle(page);
    bad.push(...await page.evaluate((where) => [...document.querySelectorAll('.content, .card, .chips.segments, .op')]
      .filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => `${where}: ${n.className} ${n.textContent.slice(0, 30)}`), id));
  }
  for (const name of ['Цвета', 'Фон', 'Текст', 'Форма и плотность', 'Мои темы']) {
    await go(page, 'look');
    await click(page, name);
    if (name === 'Фон') await page.getByRole('radio', { name: 'Градиент' }).check();
    await settle(page);
    bad.push(...await page.evaluate((where) => [...document.querySelectorAll('.content, .card, .color, .theme')]
      .filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => `${where}: ${n.className} ${n.textContent.slice(0, 30)}`), name));
  }
  assert.deepEqual(bad, []);
});

test('курс подставляется сам: в «Курсах», инвестициях и счёте; вписанное не трогает', async (t) => {
  const { ctx, page, errors } = await open(t);
  let asked = 0;
  await ctx.route('https://api.monobank.ua/bank/currency', (route) => {
    asked += 1;
    assert.equal(route.request().headers()['x-token'], undefined);
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [{ currencyCodeA: 840, currencyCodeB: 980, rateSell: 45.2407 }, { currencyCodeA: 978, currencyCodeB: 980, rateSell: 48.5296 }] });
  });
  await load(page, sample());
  const has = (id, value) => page.waitForFunction(([i, v]) => document.getElementById(i)?.value === v, [id, value]);
  const at = (hash) => page.evaluate((h) => { location.hash = h; }, hash);
  await at('invest');
  await has('rate', '45,2407');
  await page.locator('label', { hasText: '€' }).last().click();
  await has('rate', '48,5296');
  await page.locator('#rate').fill('50');
  await page.locator('label', { hasText: '$' }).last().click();
  await has('rate', '45,2407');
  await at('account/new');
  await page.locator('label', { hasText: '$' }).last().click();
  await has('rate', '45,2407');
  await at('rates');
  await has('USD', '45,2407');
  await page.getByText('Курс продажи monobank').waitFor();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.locator('#message', { hasText: 'Курсы сохранены' }).waitFor();
  assert.equal(asked, 1, 'банк спросили один раз');
  assert.deepEqual(errors, []);
});

test('сохранённый курс сам обновляется раз в день, это можно выключить', async (t) => {
  const { ctx, page, errors } = await open(t);
  await ctx.route('https://api.monobank.ua/bank/currency', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [{ currencyCodeA: 840, currencyCodeB: 980, rateSell: 45.2407 }] }));
  const data = (auto) => ({ ...sample(), settings: [{ id: 'rates', value: { USD: 400000, EUR: null, at: '2026-12-20', ...auto } }] });
  const at = (hash) => page.evaluate((h) => { location.hash = h; }, hash);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.settings.find((s) => s.id === 'rates').value);
  await load(page, data({ auto: false }));
  await at('rates');
  assert.equal(await page.locator('#daily').isChecked(), false);
  await page.waitForTimeout(5500);
  assert.equal((await saved()).USD, 400000);
  await at('more');
  await load(page, data());
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.settings.find((s) => s.id === 'rates').value.USD === 452407);
  assert.equal((await saved()).at, '2026-12-21');
  await at('rates');
  await page.getByText('Обновлять каждый день').click();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.locator('#message', { hasText: 'Курсы сохранены' }).waitFor();
  assert.equal((await saved()).auto, false);
  assert.deepEqual(errors, []);
});
