// Каждая надпись и каждый значок видны на своём фоне: все экраны, все шаблоны и трудные цвета.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, open } from './helpers.mjs';
import { sample } from '../sample.mjs';
import { PALETTES, PRESETS } from '../../js/themes.js';

const HARD = ['#ededed', '#ffffff', '#000000', '#ffe600', '#07080b', '#888888', '#0000ff'];
const LOOKS = [
  ...Object.keys(PRESETS).map((preset) => ({ preset })),
  ...['cinematic', 'light', 'glass'].flatMap((preset) => [...HARD.map((accent) => ({ accent })), ...PALETTES.map(([accent, accent2]) => ({ accent, accent2 }))]
    .map((colors) => ({ preset, overrides: { ...colors, glow: 1, shadow: 'color' } }))),
];
const SCREENS = {
  пусто: ['start', 'overview', 'operations', 'budget', 'goals'],
  главные: ['overview', 'reports', 'operations', 'add', 'budget', 'goals', 'more'],
  вложенные: ['accounts', 'account/new', 'categories', 'category/food', 'limits', 'goal/new', 'saving', 'put', 'invest', 'account/new-invest', 'cushion', 'wish/new', 'order-plans', 'payment/new', 'debt/new', 'rates', 'order-overview', 'order-nav', 'lock', 'sync', 'push', 'features', 'ahead', 'payment/new-once', 'table', 'bank', 'year', 'templates', 'template/new'],
  оформление: ['look'],
};

// Выполняется на странице
async function dim({ looks, id }) {
  const { applyLook } = await import(new URL('js/look.js', location.href.split('#')[0]).href);
  const parse = (c) => {
    const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number);
    return c.startsWith('color(') ? [r * 255, g * 255, b * 255, a] : [r, g, b, a];
  };
  const over = ([r, g, b, a], back) => [r, g, b].map((v, i) => v * a + back[i] * (1 - a)).concat(1);
  const light = (c) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const colors = /(?:rgba?|color)\([^)]*\)/g;
  // Какие цвета могут оказаться под надписью
  const backs = (n) => {
    if (!n || n === document.body) return [parse(getComputedStyle(document.body.parentElement).backgroundColor)];
    const s = getComputedStyle(n);
    const under = backs(n.parentElement).map((b) => over(parse(s.backgroundColor), b));
    const stops = n.id === 'shell' ? [] : s.backgroundImage.match(colors) ?? [];
    return stops.length ? stops.flatMap((c) => under.map((b) => over(parse(c), b))) : under;
  };
  const nodes = [...document.querySelectorAll('body *')].filter((n) => n.getClientRects().length && !n.closest('.theme, :disabled, option, .pairs')
    && (n.matches('svg.icon') || n.matches('input:not([type=radio], [type=checkbox], [type=range], [type=color], [type=file], [type=date]), select')
      || [...n.childNodes].some((x) => x.nodeType === 3 && x.data.trim())));
  const bad = new Set();
  for (const look of looks) {
    applyLook(window, look);
    document.documentElement.setAttribute('data-motion', 'off');
    for (const n of nodes) {
      const color = parse(getComputedStyle(n).color);
      const least = Math.min(...backs(n).map((b) => contrast(over(color, b), b)));
      if (least < 2.95) bad.add(`${id} ${JSON.stringify(look)}: ${n.tagName}.${n.getAttribute('class') ?? ''} «${n.textContent.slice(0, 25)}» в ${n.parentElement.className} — ${least.toFixed(1)}`);
    }
  }
  return [nodes.length, ...bad];
}

for (const [name, ids] of Object.entries(SCREENS)) {
  test(`надписи и значки видны: ${name}`, async (t) => {
    const { page } = await open(t);
    if (name !== 'пусто') await load(page, sample());
    const bad = [];
    for (const id of ids) {
      await page.evaluate((x) => { location.hash = x; }, id);
      await page.waitForTimeout(80);
      const [count, ...found] = await page.evaluate(dim, { looks: LOOKS, id });
      assert.ok(count > 10, id);
      bad.push(...found);
    }
    assert.equal(bad.length, 0, `${bad.length}:\n${bad.slice(0, 12).join('\n')}`);
  });
}

// iPhone красит строку состояния по верху страницы, поэтому узор начинается ниже, а верх — ровный цвет фона
test('самый верх страницы — цвет фона, без полосы от узора', async (t) => {
  const { page } = await open(t);
  const top = () => page.screenshot({ clip: { x: 0, y: 0, width: 400, height: 1 } });
  for (const preset of Object.keys(PRESETS)) {
    await page.evaluate(async (look) => (await import(new URL('js/look.js', location.href.split('#')[0]).href)).applyLook(window, look), { preset });
    const usual = await top();
    await page.evaluate(() => document.documentElement.style.setProperty('--bg-image', 'none'));
    assert.ok(usual.equals(await top()), preset);
    const { image, color, bg } = await page.evaluate(() => { const s = getComputedStyle(document.getElementById('shell')); return { image: s.backgroundImage, color: s.backgroundColor, bg: getComputedStyle(document.body).backgroundColor }; });
    assert.equal(color, bg, preset);
    assert.ok(image.startsWith(`linear-gradient(${bg}`), `${preset} ${image}`);
  }
});
