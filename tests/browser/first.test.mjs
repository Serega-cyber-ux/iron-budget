// Первый день и возвращение: один вопрос на экран, «кофе 85» без формы, долг строкой, одно напоминание
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, load, open, settle, setup, tab } from './helpers.mjs';
import { emptyData } from '../../js/data.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const write = async (page, line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };
const size = async (page) => { await settle(page); return page.evaluate(() => { const c = document.getElementById('content'); return { wide: c.scrollWidth <= c.clientWidth, screens: c.scrollHeight / c.clientHeight }; }); };
async function first(t, options = {}) {
  const env = await setup(t, { viewport: { width: 430, height: 932 }, hasTouch: true, ...options });
  await env.page.clock.setFixedTime(NOW);
  await env.page.goto(env.url);
  await env.page.locator('h1', { hasText: 'Добро пожаловать' }).waitFor();
  return env;
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data);

for (const viewport of [{ width: 430, height: 932 }, { width: 320, height: 568 }]) {
  test(`первый экран — только выбор, дальше по одному вопросу (${viewport.width})`, async (t) => {
    const { page, errors } = await first(t, { viewport, userAgent: IPHONE });
    assert.deepEqual(await page.locator('#content .button').allTextContents(), ['Настроить', 'Посмотреть пример', 'Перенести данные', 'Пропустить']);
    assert.deepEqual({ ...await size(page), screens: undefined }, { wide: true, screens: undefined });
    assert.ok((await size(page)).screens <= (viewport.width > 400 ? 1 : 1.12), 'почти без прокрутки и на самом маленьком экране');
    await click(page, 'Перенести данные');
    await page.locator('#home-hint').waitFor();
    await click(page, 'Назад');
    await click(page, 'Настроить');
    await page.locator('#home-hint').waitFor();
    assert.equal(await page.locator('#start-a1').count(), 0, 'сначала один вопрос');
    await click(page, 'Продолжить здесь');
    await page.getByText('Шаг 1 из 5').waitFor();
    await page.locator('#start-a2').fill('12000');
    for (const heading of ['Чем платите чаще', 'Что вам нужно', 'Когда приходит зарплата', 'Сколько тратить в месяц']) {
      await click(page, 'Дальше');
      await page.getByRole('heading', { name: heading }).waitFor();
      assert.equal(await page.locator('#content h2:visible').count(), 1, heading);
      assert.ok((await size(page)).wide);
      assert.ok(await page.getByRole('button', { name: 'Назад', exact: true }).evaluate((b) => b.getBoundingClientRect().height < 50), '«Назад» в одну строку');
    }
    await click(page, 'Назад');
    await page.getByRole('heading', { name: 'Когда приходит зарплата' }).waitFor();
    await click(page, 'Дальше');
    await page.locator('#start-total').fill('20000');
    await click(page, 'Готово');
    await message(page, 'Готово');
    assert.deepEqual(errors, []);
  });
}

test('«Перенести данные» ведёт к файлу и к другому устройству', async (t) => {
  const { page } = await first(t);
  await click(page, 'Перенести данные');
  await page.getByRole('link', { name: 'Загрузить из файла' }).waitFor();
  await click(page, 'Есть на другом устройстве');
  await page.locator('h1', { hasText: 'Синхронизация' }).waitFor();
});

test('пропустил настройку: «кофе 85» спрашивает только, чем платили, и запоминает', async (t) => {
  const { page, errors } = await first(t, { viewport: { width: 320, height: 568 } });
  await click(page, 'Пропустить');
  await page.locator('#quick').waitFor();
  await write(page, 'кофе 85');
  await page.locator('#pay-with').waitFor();
  assert.ok(!page.url().endsWith('#add'));
  assert.ok((await size(page)).wide);
  assert.ok(await page.evaluate(() => document.getElementById('pay-with').getBoundingClientRect().bottom <= document.getElementById('content').getBoundingClientRect().bottom + 1), 'вопрос виден целиком');
  assert.deepEqual(await page.locator('#pay-with button').allTextContents(), ['Наличные', 'Карта', 'Открыть форму']);
  await click(page, 'Карта');
  await message(page, 'Записано: 85');
  await write(page, 'такси 140');
  await message(page, 'Записано: 140');
  const data = await saved(page);
  assert.deepEqual(data.operations.map((o) => o.accountId), ['a2', 'a2']);
  assert.equal(data.settings.find((s) => s.id === 'main').value.accountId, 'a2');
  assert.deepEqual(errors, []);
});

test('вопрос «чем платите» не мешает открыть форму и гаснет при правке', async (t) => {
  const { page } = await first(t);
  await click(page, 'Пропустить');
  await write(page, 'кофе 85');
  await page.locator('#pay-with').waitFor();
  await page.locator('#quick').fill('велосипед 5000');
  await click(page, 'Карта');
  await page.locator('#amount').waitFor();
  assert.equal(await page.locator('#amount').inputValue(), '5000', 'записано не старое, а то, что в строке');
  await tab(page, 'overview');
  await write(page, 'кофе 85');
  await click(page, 'Открыть форму');
  await page.locator('#amount').waitFor();
  assert.equal(await page.locator('#amount').inputValue(), '85');
});

test('«дал в долг Саше 500» — долг, а «Саша вернул 200» — возврат', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 430, height: 932 } });
  await tab(page, 'overview');
  await write(page, 'дал в долг Саше 500');
  await page.locator('#debt-hint').waitFor();
  assert.equal(await page.locator('#name').inputValue(), 'Саша');
  assert.ok(await page.getByRole('radio', { name: 'Мне должны' }).isChecked());
  await page.locator('#accountId').selectOption('a2');
  await click(page, 'Сохранить');
  await message(page, 'Долг «Саша» сохранён');
  await tab(page, 'overview');
  assert.equal(await page.locator('#quick').inputValue(), '');
  await write(page, 'Саша вернул 200');
  await page.locator('#repay-amount').waitFor();
  assert.equal(await page.locator('#repay-amount').inputValue(), '200');
  await click(page, 'Записать возврат');
  await message(page, 'Возврат: Саша');
  const data = await saved(page);
  assert.deepEqual([data.debts[0].amount, data.debts[0].repaid[0].amount, data.operations.length], [50000, 20000, 2]);
  assert.deepEqual(errors, []);
});

test('после перерыва — одно напоминание, остальные свёрнуты рядом', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 430, height: 932 } });
  const op = (date) => ({ id: date, type: 'expense', date, amount: 8500, currency: 'UAH', base: 8500, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '' });
  await load(page, { ...emptyData(), operations: ['2026-11-25', '2026-12-01', '2026-12-21', '2026-12-23', '2026-12-24'].map(op) });
  await page.clock.setFixedTime(new Date('2027-01-04T10:00:00Z')); // понедельник
  await page.reload();
  await tab(page, 'overview');
  await page.locator('#pause').waitFor();
  assert.ok(!(await page.locator('#month-end').isVisible()));
  await page.getByText(/Ещё напоминани/).click();
  await page.locator('#month-end').waitFor();
  await click(page, 'Скрыть');
  // Ответил — следующее на его месте
  await page.locator('#pause').waitFor({ state: 'detached' });
  await page.locator('#month-end').waitFor();
  assert.deepEqual(errors, []);
});

test('«Функции приложения»: группы вместо длинного списка', async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 320, height: 568 } });
  await page.evaluate(() => { location.hash = 'features'; });
  await page.locator('#group-write').waitFor();
  assert.equal(await page.locator('.feature:visible').count(), 0);
  assert.match(await plain(page.locator('#group-plans summary')), /Бюджет и планы.*включено 10 из 10/);
  await page.locator('#group-plans summary').click();
  await page.locator('#feature-debts').uncheck();
  await message(page, 'Долги: выключено');
  assert.ok(await page.locator('#feature-goals').isVisible(), 'группа не закрылась');
  assert.match(await plain(page.locator('#group-plans summary')), /включено 9 из 10/);
  assert.ok((await size(page)).wide);
  assert.deepEqual(errors, []);
});
