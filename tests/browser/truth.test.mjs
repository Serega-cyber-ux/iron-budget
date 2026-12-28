// Новичок с лимитом только на еду: главное число и «Могу купить?» говорят правду
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, settle, setup, tab } from './helpers.mjs';

const plain = async (locator) => (await locator.textContent()).replace(/\s/g, ' ');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const fits = (page) => page.evaluate(() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth; });

async function begin(t, fill, viewport = { width: 430, height: 932 }) {
  const env = await setup(t, { viewport, hasTouch: true });
  const { page, url } = env;
  await page.clock.setFixedTime(NOW);
  await page.goto(url);
  await click(page, 'Настроить');
  await page.getByText('Шаг 1 из 5').waitFor();
  await page.locator('#start-a2').fill('40000');
  for (let i = 0; i < 4; i += 1) await click(page, 'Дальше');
  await fill(page);
  await click(page, 'Готово');
  await page.locator('#allowance').waitFor();
  return env;
}
const food = async (page) => { await page.getByText('Лимиты по категориям').click(); await page.locator('#limit-e1').fill('6200'); };
const write = async (page, line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };

for (const viewport of [{ width: 430, height: 932 }, { width: 320, height: 568 }]) {
  test(`лимит на еду: видно, что сумма про еду, а кино — мимо неё (${viewport.width})`, async (t) => {
    const { page, errors } = await begin(t, food, viewport);
    await write(page, 'кино 3000');
    await page.locator('#message', { hasText: 'Категория без лимита' }).waitFor();
    const hero = await plain(page.locator('.hero'));
    assert.match(hero, /Сегодня ещё можно: Еда/);
    assert.match(hero, /Без лимита сегодня ещё 3 000 ₴/);
    await settle(page);
    assert.ok(await fits(page));
    await tab(page, 'budget');
    await page.getByRole('heading', { name: 'Месяц неполный' }).waitFor();
    assert.match(await plain(page.locator('#content')), /Остальные траты в неё не входят/);
    await settle(page);
    assert.ok(await fits(page));
    await page.getByRole('link', { name: 'Учитывать все траты' }).click();
    await page.locator('#total').fill('20000');
    await click(page, 'Сохранить');
    await page.locator('#message', { hasText: 'Лимиты сохранены' }).waitFor();
    assert.doesNotMatch(await page.locator('.hero h2').textContent(), /Еда|лимит/);
    assert.match(await plain(page.locator('.hero')), /потрачено 3 000 ₴/);
    assert.deepEqual(errors, []);
  });
}

test('могу купить: категорию подсказывает название, свой выбор не меняется', async (t) => {
  const { page, errors } = await begin(t, food);
  await page.locator('#tool-buy').click();
  await page.locator('#amount').fill('10000');
  assert.equal(await page.locator('#verdict').textContent(), '✓ Да, можно');
  assert.match(await plain(page.locator('#verdict-why')), /Выберите категорию/);
  await page.locator('#name').fill('продукты');
  assert.equal(await page.locator('#categoryId').inputValue(), 'e1');
  assert.match(await plain(page.locator('#verdict-why')), /лимит «Еда» будет превышен/);
  await page.locator('#categoryId').selectOption({ label: 'Одежда' });
  assert.match(await plain(page.locator('#verdict-why')), /У этой категории лимита нет/);
  await page.locator('#name').fill('продукты и кофе');
  assert.equal(await page.locator('#categoryId option:checked').textContent(), 'Одежда');
  await click(page, 'Записать покупку');
  await page.locator('#operation-form').waitFor();
  assert.ok(await page.getByRole('radio', { name: 'Одежда' }).isChecked());
  assert.deepEqual(errors, []);
});

test('первый месяц неполный: 1-го числа сумма та же; можно считать целиком и отменить', async (t) => {
  const { page, errors } = await begin(t, (p) => p.locator('#start-total').fill('18600'));
  const sum = () => plain(page.locator('#allowance'));
  assert.match(await sum(), /600/);
  await tab(page, 'budget');
  assert.match(await plain(page.locator('#limits-list')), /из 6 600 ₴/);
  await click(page, 'Считать месяц целиком');
  await page.locator('#message', { hasText: 'целиком' }).waitFor();
  assert.match(await plain(page.locator('#limits-list')), /из 18 600 ₴/);
  await click(page, 'Отменить');
  await page.getByRole('heading', { name: 'Месяц неполный' }).waitFor();
  await page.clock.setFixedTime(new Date('2027-01-01T10:00:00Z'));
  await page.evaluate(() => { location.hash = 'overview'; });
  await page.reload();
  await page.locator('#allowance').waitFor();
  assert.match(await sum(), /600/);
  await tab(page, 'budget');
  assert.match(await plain(page.locator('#limits-list')), /из 18 600 ₴/);
  assert.equal(await page.getByRole('heading', { name: 'Месяц неполный' }).count(), 0);
  assert.deepEqual(errors, []);
});
