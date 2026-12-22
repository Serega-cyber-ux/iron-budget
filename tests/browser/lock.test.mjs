import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, open, tab } from './helpers.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const type = async (page, code) => { for (const n of code) await click(page, n); };
const locked = (page) => page.getByRole('heading', { name: 'Введите код' }).waitFor();
const visibility = (page, state) => page.evaluate((s) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);
const hiddenApp = async (page) => {
  assert.equal(await page.locator('#nav').isVisible(), false);
  assert.equal(await page.locator('#content').isVisible(), false);
};

async function withCode(t, options) {
  const env = await open(t, options);
  const { page } = env;
  await page.evaluate(() => { location.hash = 'lock'; });
  await page.locator('#code').fill('1379');
  await page.locator('#again').fill('1378');
  await page.locator('#answer').fill('Рекс');
  await click(page, 'Сохранить');
  await page.getByRole('alert').getByText('не совпадают').waitFor();
  await page.locator('#again').fill('1379');
  await click(page, 'Сохранить');
  await page.locator('#message', { hasText: 'Код включён' }).waitFor();
  return env;
}

test('код спрашивается при запуске и скрывает всё приложение', async (t) => {
  const { page, errors } = await withCode(t);
  await page.reload();
  await locked(page);
  await hiddenApp(page);
  assert.equal(await page.locator('#content').textContent(), '', 'данные даже не нарисованы');
  await type(page, '0000');
  await page.getByText('Код не подошёл').waitFor();
  await page.keyboard.type('1379');
  await page.locator('#version').waitFor();
  assert.equal(await page.locator('#lock').isVisible(), false);
  assert.deepEqual(errors, []);
});

test('свернули: экран закрыт сразу; вернулись быстро — ввод цел, долго — нужен код', async (t) => {
  const { page } = await withCode(t);
  await tab(page, 'add');
  await page.locator('#amount').fill('12');
  await visibility(page, 'hidden');
  await hiddenApp(page);
  await page.clock.setFixedTime(new Date(NOW.getTime() + 30000));
  await visibility(page, 'visible');
  assert.equal(await page.locator('#amount').inputValue(), '12');
  assert.ok(await page.locator('#nav').isVisible());

  await visibility(page, 'hidden');
  await page.clock.setFixedTime(new Date(NOW.getTime() + 100000));
  await visibility(page, 'visible');
  await locked(page);
  await hiddenApp(page);
  // Свернуть и развернуть экран с кодом — не обход
  await visibility(page, 'hidden');
  await visibility(page, 'visible');
  await hiddenApp(page);
  await type(page, '1379');
  assert.equal(await page.locator('#amount').inputValue(), '12');
});

test('пять ошибок — пауза; ответ на вопрос снимает код', async (t) => {
  const { page } = await withCode(t);
  await page.reload();
  await locked(page);
  for (let i = 0; i < 5; i += 1) {
    await type(page, '0000');
    await page.locator('.status', { hasText: i < 4 ? 'не подошёл' : 'Подождите 30' }).waitFor();
    await page.locator('.dots .on').first().waitFor({ state: 'detached' });
  }
  assert.ok(await page.getByRole('button', { name: '1', exact: true }).isDisabled());
  await page.clock.setFixedTime(new Date(NOW.getTime() + 31000));
  await page.reload();
  await click(page, 'Забыли код?');
  await page.getByText('Как звали первого питомца?').waitFor();
  await page.locator('#lock-answer').fill('рекс ');
  await click(page, 'Снять код');
  await page.locator('#version').waitFor();
  await page.reload();
  await page.locator('#version').waitFor();
});

test('выключить код можно, только зная его; экран помещается на маленьком телефоне', async (t) => {
  const { page } = await withCode(t, { viewport: { width: 320, height: 568 } });
  await page.evaluate(() => { location.hash = 'lock'; });
  await page.locator('#current').fill('0000');
  await click(page, 'Выключить код');
  await page.getByRole('alert').getByText('не подошёл').waitFor();
  await page.reload();
  await locked(page);
  const fits = await page.locator('#lock').evaluate((n) => n.scrollHeight <= n.clientHeight && n.scrollWidth <= n.clientWidth);
  assert.ok(fits);
  await type(page, '1379');
  await page.locator('#current').fill('1379');
  await click(page, 'Выключить код');
  await page.locator('#message', { hasText: 'Код выключен' }).waitFor();
  await page.reload();
  await page.locator('#version').waitFor();
});

test('быстрый набор двумя пальцами: клавиши не пересоздаются между цифрами', async (t) => {
  const { page } = await withCode(t);
  await page.reload();
  await locked(page);
  const left = await page.evaluate(() => {
    // Кнопки взяты до набора: второе касание начинается раньше, чем закончилось первое
    const keys = [...document.querySelectorAll('.keys button')];
    for (const n of '1379') keys.find((k) => k.textContent === n).click();
    return keys.filter((k) => k.isConnected).length;
  });
  assert.equal(left, 11);
  await page.locator('#version').waitFor();
});
