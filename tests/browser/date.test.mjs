// Дата в формах — по-русски при любом языке телефона.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, settle, tab } from './helpers.mjs';
import { sample } from '../sample.mjs';

const PHONE = { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true };
const shown = (page, id = 'date') => page.locator(`.date:has(#${id}) .when`);
// Свой текст поля (12/21/2026) не должен быть виден
const native = (page, id = 'date') => page.locator(`#${id}`).evaluate((n) => getComputedStyle(n).color);

test('телефон на английском: дата видна словами и меняется вместе с выбором', async (t) => {
  const { page, errors } = await open(t, PHONE);
  await load(page, sample());
  await tab(page, 'add');
  assert.equal(await shown(page).textContent(), '21 декабря, сегодня');
  assert.equal(await native(page), 'rgba(0, 0, 0, 0)');
  await page.locator('#date').fill('2026-12-20');
  assert.equal(await shown(page).textContent(), '20 декабря, вчера');
  assert.equal(await native(page), 'rgba(0, 0, 0, 0)', 'и во время выбора');
  await page.locator('#date').fill('2025-02-28');
  assert.equal(await shown(page).textContent(), '28 февраля 2025, пятница');

  // Касание приходится в само поле, иначе iPhone не откроет выбор даты
  await settle(page);
  const hit = await shown(page).evaluate((n) => { const r = n.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).id; });
  assert.equal(hit, 'date');

  await page.locator('#amount').fill('85');
  await page.getByRole('radio', { name: 'Еда' }).check();
  assert.equal(await shown(page).textContent(), '28 февраля 2025, пятница');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.getByRole('button', { name: 'Всё верно, сохранить', exact: true }).click(); // дата давняя
  await page.locator('#message', { hasText: '28 февраля 2025' }).waitFor();
  assert.deepEqual(errors, []);
});

test('необязательная дата: видно, что её нет; во всех формах одинаково', async (t) => {
  const { page } = await open(t, { ...PHONE, viewport: { width: 320, height: 568 } });
  const data = sample();
  data.debts = [{ id: 'd', direction: 'owe', name: 'Друг', amount: 10000, date: null, note: '', repaid: [] }];
  data.settings.push({ id: 'look', value: { preset: 'terminal', overrides: { scale: 1.3 } } });
  await load(page, data);
  for (const [hash, id, words] of [['goal/new', 'date', 'Не указана'], ['payment/new', 'next', '21 декабря, сегодня'], ['debt/new', 'date', 'Не указана'], ['debt/d', 'repay-date', '21 декабря, сегодня']]) {
    await page.evaluate((x) => { location.hash = x; }, hash);
    await page.locator(`#${id}`).waitFor();
    assert.equal(await shown(page, id).textContent(), words, hash);
    await page.locator(`#${id}`).fill('2027-09-30');
    assert.equal(await shown(page, id).textContent(), '30 сентября 2027, четверг');
    const box = await shown(page, id).evaluate((n) => [n.getBoundingClientRect().right, n.parentElement.getBoundingClientRect().right]);
    assert.ok(box[0] <= box[1], `${hash}: подпись внутри поля`);
  }
});

test('компьютер: при вводе с клавиатуры видны цифры, потом снова слова', async (t) => {
  const { page } = await open(t, { viewport: { width: 1280, height: 800 } });
  await tab(page, 'add');
  await page.locator('#date').focus();
  assert.ok(await shown(page).isHidden());
  assert.notEqual(await native(page), 'rgba(0, 0, 0, 0)');
  await page.keyboard.type('12052026');
  await page.locator('#amount').focus();
  assert.equal(await shown(page).textContent(), '5 декабря, суббота');
  assert.ok(await shown(page).isVisible());
});
