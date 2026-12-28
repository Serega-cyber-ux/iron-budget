// Четвёртый месяц: вопросы про цель и зарплату, похожая запись, причина роста, темп цели, обычный день
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open, tab, settle } from './helpers.mjs';
import { emptyData } from '../../js/data.js';
import { putSetting } from '../../js/settings.js';

let n = 0;
const op = (date, amount, more = {}) => ({ id: `o${n += 1}`, type: 'expense', date, amount, currency: 'UAH', base: amount, accountId: 'a2', toAccountId: null, categoryId: 'e1', note: '', ...more });
const pad = (x) => String(x).padStart(2, '0');
function sample() {
  const operations = [];
  for (const m of [9, 10, 11, 12]) {
    operations.push(op(`2026-${pad(m)}-05`, 4200000, { type: 'income', categoryId: 'i1' }), op(`2026-${pad(m)}-06`, 1200000, { categoryId: 'e3', note: 'аренда' }));
    for (let d = 1; d <= (m === 12 ? 20 : 30); d += 1) operations.push(op(`2026-${pad(m)}-${pad(d)}`, m === 12 && d > 14 ? 90000 : 30000, { note: d % 2 ? 'сильпо' : 'атб' }));
  }
  operations.push(op('2026-12-20', 30000, { note: 'атб' }));
  const log = ['2026-10-05', '2026-11-05', '2026-12-05'].map((date) => ({ date, amount: 1000000 }));
  return { ...putSetting('main', { accountId: 'a2' })(emptyData()), operations, goals: [{ id: 'g', name: 'Отпуск', target: 6000000, saved: 3000000, accountId: null, date: '2027-02-01', log }] };
}
const clean = async (at) => (await at.innerText()).replace(/\s+/g, ' ');

for (const width of [430, 320]) {
  test(`четвёртый месяц, ширина ${width}`, async (t) => {
    const { page, errors } = await open(t, { viewport: { width, height: width === 430 ? 932 : 568 }, hasTouch: true });
    await load(page, sample());
    await tab(page, 'overview');
    const shot = async (name) => { await settle(page); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/f-${width}-${name}.png` }); };
    const fits = async () => { await settle(page); assert.ok(await page.evaluate(() => document.getElementById('content').scrollWidth <= document.getElementById('content').clientWidth), 'вбок не ездит'); };
    const say = async (line) => { await page.locator('#quick').fill(line); await page.locator('#quick').press('Enter'); };

    await say('сколько могу потратить до зарплаты');
    await page.locator('#offer').getByText('До зарплаты 15 дней').waitFor();
    assert.match(await clean(page.locator('#offer')), /Можно потратить.*Это в день.*Отложено на цели −30 000 ₴.*5 января/);
    await fits(); await shot('salary');
    await say('сколько осталось до отпуска');
    await page.locator('#offer').getByText('Цель «Отпуск»').waitFor();
    assert.match(await clean(page.locator('#offer')), /Осталось накопить 30 000 ₴.*март 2027.*позже срока/);
    await fits(); await shot('goal-ask');
    await page.locator('#offer').getByRole('button', { name: 'Закрыть' }).click();

    // Почему вырос расход: нажал — видно записи
    await page.locator('#why').scrollIntoViewIfNeeded();
    assert.match(await clean(page.locator('#why')), /«Еда», \+/);
    await fits(); await shot('why');
    await page.locator('#why a').click();
    await page.locator('#found').waitFor();
    assert.match(await clean(page.locator('#found')), /расход/);

    // Похожая запись: сначала вопрос, потом запись
    await tab(page, 'overview');
    const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('iron-budget:data')).data.operations.length);
    const before = await count();
    await say('атб 300 вчера');
    await page.locator('#doubt').waitFor();
    assert.match(await clean(page.locator('#doubt')), /Такая запись уже есть/);
    assert.equal(await count(), before, 'до ответа не записано');
    await settle(page);
    assert.ok(await page.locator('#doubt').evaluate((d) => { const a = d.getBoundingClientRect(); const c = document.getElementById('content').getBoundingClientRect(); return a.top >= c.top && a.bottom <= c.bottom; }), 'вопрос сразу перед глазами');
    assert.ok(await page.locator('.day-chips button').evaluateAll((all) => all.every((b) => b.scrollHeight <= b.clientHeight && b.scrollWidth <= b.clientWidth)), 'дни не рвутся');
    await fits(); await shot('twin');
    await page.getByRole('button', { name: 'Всё верно, сохранить' }).click();
    await page.getByRole('heading', { level: 1, name: 'Операции' }).waitFor();
    assert.equal(await count(), before + 1);

    await page.evaluate(() => { location.hash = 'goal/g'; });
    await page.locator('#pace').waitFor();
    assert.match(await clean(page.locator('#pace')), /В марте 2027/);
    await page.locator('#pace').scrollIntoViewIfNeeded(); await fits(); await shot('pace');
    await page.evaluate(() => { location.hash = 'reports'; });
    await page.locator('#ordinary').scrollIntoViewIfNeeded(); await page.waitForTimeout(700); await fits(); await shot('ordinary');
    assert.deepEqual(errors, []);
  });
}
