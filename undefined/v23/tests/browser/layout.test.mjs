import test from 'node:test';
import assert from 'node:assert/strict';
import { settle, setup } from './helpers.mjs';
import { SECTIONS } from '../../js/sections.js';

const SIZES = [[320, 568], [375, 812], [430, 932], [812, 375], [932, 430], [768, 1024], [1024, 768], [1440, 900]];

for (const [width, height] of SIZES) {
  test(`раскладка ${width}x${height}`, async (t) => {
    const { page, url, errors } = await setup(t, { viewport: { width, height }, hasTouch: width < 1100 });
    await page.goto(url);
    for (const s of SECTIONS) {
      await page.locator(`#nav a[href="#${s.id}"]`).click();
      await page.getByRole('heading', { level: 1, name: s.title }).waitFor();
      await settle(page);
      const m = await page.evaluate(() => {
        // Длинное содержимое: прокручиваться должна только область .content
        const filler = document.createElement('div');
        filler.style.height = '3000px';
        const last = document.createElement('p');
        last.textContent = 'конец';
        const content = document.getElementById('content');
        content.append(filler, last);
        content.scrollTop = 1e6;
        window.scrollTo(0, 500);
        const box = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
        return {
          pageScroll: window.scrollY,
          contentScroll: content.scrollTop,
          sideways: content.scrollWidth - content.clientWidth,
          content: box(content),
          nav: box(document.getElementById('nav')),
          bar: document.querySelector('#save-bar button') ? box(document.getElementById('save-bar')) : null, // «Сохранить» между содержимым и панелью
          navPosition: getComputedStyle(document.getElementById('nav')).position,
          last: box(last),
          links: [...document.querySelectorAll('#nav a')].map((a) => ({ ...box(a), clipped: a.scrollWidth > a.clientWidth })),
        };
      });
      assert.equal(m.pageScroll, 0, 'страница не прокручивается');
      assert.ok(m.contentScroll > 1000, 'содержимое прокручивается');
      assert.ok(m.sideways <= 0, 'нет прокрутки вбок');
      assert.equal(m.navPosition, 'static', 'панель — отдельная строка');
      assert.ok(m.last.b <= m.content.b, 'конец содержимого виден');
      if (width < 640) {
        assert.equal(m.nav.b, height);
        assert.equal(m.content.b, m.bar ? m.bar.t : m.nav.t, 'низ не перекрывает содержимое');
        if (m.bar) assert.equal(m.bar.b, m.nav.t, 'кнопка не перекрывает панель');
      } else {
        assert.equal(m.nav.l, 0);
        assert.equal(m.content.l, m.nav.r, 'панель не перекрывает содержимое');
      }
      for (const a of m.links) {
        assert.ok(a.w >= 44 && a.h >= 44, 'кнопка не меньше 44px');
        assert.ok(!a.clipped, 'подпись помещается');
        assert.ok(a.l >= 0 && a.r <= width && a.t >= 0 && a.b <= height, 'кнопка на экране');
      }
    }
    assert.deepEqual(errors, []);
  });
}

test('страница не может отправить данные на чужой адрес', async (t) => {
  const { page, url } = await setup(t);
  await page.goto(url);
  const violated = await page.evaluate(() => new Promise((resolve) => {
    document.addEventListener('securitypolicyviolation', (e) => resolve(e.effectiveDirective), { once: true });
    fetch('http://127.0.0.1:9/').catch(() => {});
  }));
  assert.equal(violated, 'connect-src');
});
