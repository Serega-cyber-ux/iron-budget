import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { balance, load, open, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const go = async (page, password) => {
  await page.evaluate(() => { location.hash = 'sync'; });
  if (password) await page.locator('#password').fill(password);
};
async function save(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), click(page, 'Сохранить зашифрованный файл')]);
  await message(page, 'Файл готов');
  return { name: download.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await download.path()) };
}
async function spend(page, amount) {
  await tab(page, 'add');
  await page.locator('#amount').fill(amount);
  await page.getByRole('radio', { name: 'Еда' }).check();
  await click(page, 'Сохранить');
  await message(page, 'Добавлено');
}

test('два устройства без сети: файл туда и обратно, записи сложились', async (t) => {
  const [a, b] = [await open(t), await open(t)];
  await a.ctx.setOffline(true);
  await b.ctx.setOffline(true);
  await load(a.page, sample());
  await spend(a.page, '100');
  await go(a.page, 'коротко');
  await click(a.page, 'Сохранить зашифрованный файл');
  await message(a.page, 'не короче 8');
  await go(a.page, 'общий пароль');
  const first = await save(a.page);
  assert.ok(!/обед|Зарплата/.test(first.buffer.toString()));

  await go(b.page, 'не тот пароль');
  await b.page.locator('#sync-file').setInputFiles(first);
  await message(b.page, 'пароль не подошёл');
  await b.page.locator('#password').fill('общий пароль');
  await b.page.locator('#sync-file').setInputFiles(first);
  await b.page.getByRole('heading', { name: 'Объединить' }).waitFor();
  await click(b.page, 'Объединить');
  await message(b.page, 'Данные объединены');
  assert.equal(await balance(b.page), '4 026,55 ₴');

  await spend(b.page, '26,55');
  await go(b.page);
  assert.equal(await b.page.locator('#password').inputValue(), 'общий пароль', 'пока открыто, пароль не спрашивается снова');
  const second = await save(b.page);
  await a.page.locator('#sync-file').setInputFiles(second);
  assert.equal(await a.page.locator('#added').textContent(), '1');
  assert.equal(await a.page.locator('#removed').textContent(), '0');
  await click(a.page, 'Объединить');
  await message(a.page, 'Данные объединены');
  assert.equal(await balance(a.page), '4 000 ₴');
  await go(a.page);
  await a.page.locator('#sync-file').setInputFiles(second);
  await message(a.page, 'Новых записей в файле нет');
  await tab(a.page, 'more');
  await click(a.page, 'Вернуть прежние данные');
  assert.equal(await balance(a.page), '4 026,55 ₴');
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('телефон просит второе касание: файл предлагается ещё раз', async (t) => {
  const { page } = await open(t, { hasTouch: true, isMobile: true });
  await page.evaluate(() => {
    window.shared = 0;
    navigator.canShare = () => true;
    navigator.share = async () => { window.shared += 1; if (window.shared === 1) throw new DOMException('', 'NotAllowedError'); };
  });
  await go(page, 'общий пароль');
  await click(page, 'Сохранить зашифрованный файл');
  await page.locator('#message').getByRole('button', { name: 'Сохранить' }).click();
  await message(page, 'Откройте его на другом устройстве');
  assert.equal(await page.evaluate(() => window.shared), 2);
});
