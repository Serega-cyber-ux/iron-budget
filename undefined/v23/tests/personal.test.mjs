import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCKS, DEFAULTS, THEME, arranged, isSetting, ownThemes, putSetting, setting, visible,
} from '../js/settings.js';
import { FONTS, FONT_NAMES, PALETTES, PRESETS } from '../js/themes.js';
import { ICONS, iconOf } from '../js/icons.js';
import { buildCategory, categoryDraft } from '../js/edit.js';
import { dateWords, greeting, weekday } from '../js/dates.js';
import { analyzeStyle, cleanLook, cleanOverrides, contrast, derivePalette, luminance, palette, readThemeCode, themeCode, tokens, warnings } from '../js/look.js';
import { DataError, validateData } from '../js/data.js';
import { SECTIONS } from '../js/sections.js';
import { renderNav } from '../js/shell.js';
import { LOCK_KEY, createLock } from '../js/lock.js';
import { buildLock, lockDraft } from '../js/lock-view.js';
import { sample } from './sample.mjs';
import { doc, node } from './dom.mjs';

test('шаблон «Прежнее» возвращает цвета версии 1.0', () => {
  const { vars } = palette({ preset: 'classic' });
  for (const [name, value] of Object.entries({ '--bg': '#080808', '--text': '#ffffff', '--accent': '#b51f2b', '--on-accent': '#ffffff', '--bg-image': 'none' })) {
    assert.equal(vars[name], value, name);
  }
});

test('шаблоны WINTER ARC и свои: текст читается, предупреждений нет', () => {
  assert.equal(Object.keys(PRESETS).length, 29);
  assert.deepEqual(FONT_NAMES.map(([id]) => id), Object.keys(FONTS));
  assert.equal(PALETTES.length, 16);
  for (const [id, p] of Object.entries(PRESETS)) {
    const { vars: v, dark } = palette({ preset: id });
    assert.equal(dark, p.dark, id);
    assert.equal(luminance(p.t.bg) < 0.4, p.dark, id);
    assert.deepEqual(warnings({ preset: id }), [], id);
    for (const back of ['--button', '--button-deep']) assert.ok(contrast(v['--on-accent'], v[back]) >= 4.5, `кнопка ${id} ${back}`);
    for (const back of ['--bg', '--card']) for (const name of ['--text', '--muted', '--income', '--warn', '--error']) {
      assert.ok(contrast(v[name], v[back]) >= 4.4, `${id} ${name} ${back} ${contrast(v[name], v[back])}`);
    }
    assert.ok(Object.values(v).every((x) => typeof x === 'string' && !/undefined|NaN/.test(x)), id);
  }
});

test('каждое изменение меняет вид, а свой цвет остаётся точно таким', () => {
  const patches = { bg: '#123456', surface: '#223344', surface2: '#334455', border: '#445566', text: '#fafafa', muted: '#777777', accent: '#00ff00', accent2: '#0000ff', ok: '#00aa00', warn: '#aa8800', bad: '#aa0000',
    bgFx: 'dots', density: 0.8, scale: 1.2, borderW: 3, surfAlpha: 0.5, radius: 7, blur: 12, headWeight: 300, headSpacing: '.1em', headCase: 'uppercase', motion: 0.6, glow: 1, stroke: 2.5, shadow: 'color', font: 'hand', headFont: 'slab' };
  const usual = JSON.stringify(palette({ preset: 'cinematic' }).vars);
  for (const [name, value] of Object.entries(patches)) {
    assert.deepEqual(cleanOverrides({ [name]: value }), { [name]: value }, name);
    assert.notEqual(JSON.stringify(palette({ preset: 'cinematic', overrides: { [name]: value } }).vars), usual, name);
  }
  assert.equal(palette({ preset: 'cinematic', overrides: patches }).vars['--muted'], '#777777');
  for (const [name, value] of [['bgC1', '#00ff00'], ['bgC2', '#00ff00'], ['bgAngle', 90], ['bgAmt', 0.9]]) {
    const at = (o) => palette({ preset: 'cinematic', overrides: { bgFx: 'gradient', ...o } }).vars['--bg-image'];
    assert.notEqual(at({ [name]: value }), at({}), name);
  }
  assert.equal(palette({ preset: 'cinematic', overrides: { motion: 0 } }).motion, 'off');
});

test('о плохо читаемых цветах предупреждаем', () => {
  assert.equal(warnings({ preset: 'iron', overrides: { text: '#222222' } }).length, 2);
  assert.match(warnings({ preset: 'iron', overrides: { muted: '#222222', accent: '#08090c' } }).join(), /бледный.*акцент/);
});

test('палитра из любого акцента читается; «как на устройстве» следует за системой', () => {
  for (const accent of ['#000000', '#ffffff', '#ffff00', '#0000ff', '#d8313f', '#777777']) for (const dark of [true, false]) {
    const overrides = derivePalette(accent, dark);
    assert.deepEqual(cleanOverrides(overrides), overrides);
    assert.equal(tokens({ preset: 'iron', overrides }).dark, dark);
    assert.ok(!warnings({ preset: 'iron', overrides }).some((w) => /текст/.test(w)), `${accent} ${dark}`);
    const look = { preset: 'ocean', overrides: { accent }, auto: true };
    assert.equal(palette(look, dark).dark, dark);
    assert.ok(!warnings(look, dark).some((w) => /текст/.test(w)), `сам ${accent} ${dark}`);
  }
});

test('стиль по описанию', () => {
  const { preset, overrides, found } = analyzeStyle('Светлый, спокойный, МЯТНЫЕ акценты, округлый шрифт');
  assert.equal(preset, 'light');
  assert.deepEqual(overrides, { accent: '#3ddc84', radius: 24, font: 'rounded', headFont: 'rounded', motion: 0 });
  assert.equal(found.length, 5);
  assert.equal(analyzeStyle('чёрный фон, зелёный неон').preset, 'cyber');
  for (const text of ['', 'абв']) assert.deepEqual(analyzeStyle(text), { preset: '', overrides: {}, found: [] });
  for (const text of ['роскошный золотой с засечками, жирные иконки', 'плоский синий, острые углы, без анимации']) {
    const o = analyzeStyle(text).overrides;
    assert.deepEqual(cleanOverrides(o), o, text);
  }
});

test('код темы: туда и обратно, из WINTER ARC, чужое и опасное отсеивается', () => {
  for (const look of [{ preset: 'ocean', overrides: {} }, { preset: 'retro', overrides: { accent: '#00ff00', shadow: 'color', radius: 3 } }, { preset: 'paper', overrides: { shadow: 'deep' } }]) {
    assert.deepEqual(readThemeCode(themeCode(look)), { ...look, auto: false });
  }
  // Свои шаблоны в WINTER ARC неизвестны, поэтому уходят как изменения
  const shared = JSON.parse(themeCode({ preset: 'classic', overrides: {} }));
  assert.deepEqual([shared.wa, shared.preset, shared.overrides.bg, shared.overrides.shadow], ['theme', 'cinematic', '#080808', 'none']);
  assert.equal(palette(readThemeCode(JSON.stringify(shared))).vars['--accent'], '#b51f2b');

  assert.deepEqual(readThemeCode('вот: {"wa":"theme","preset":"mint","overrides":{"shadow":"0 24px 60px -20px rgba(0,0,0,.9)","bgFx":"dots"}}'),
    { preset: 'mint', overrides: { shadow: 'deep', bgFx: 'dots' }, auto: false });
  assert.deepEqual(readThemeCode('{"preset":"mint","overrides":{"accent":"url(x)","radius":999,"font":"toString","shadow":"url(//x)","bg2":"url(x)","__proto__":{"glow":1}}}').overrides, {});
  for (const bad of ['', 'привет', '{', '[]', 'null', '{"preset":"toString"}', '{"preset":5}']) assert.equal(readThemeCode(bad), null, bad);
});

test('оформление версий 1.0–1.2 остаётся прежним, запись не переписывается', () => {
  assert.deepEqual(setting(sample(), 'look'), cleanLook());
  const old = { theme: 'light', accent: '#1c6dd0', background: '#101820', size: '1.15', corners: 'soft', name: 'Оля' };
  const data = validateData(putSetting('look', old)(sample()));
  assert.deepEqual(data.settings.find((s) => s.id === 'look').value, old);
  const look = setting(data, 'look');
  assert.equal(look.name, 'Оля');
  const { vars } = palette(look);
  assert.deepEqual([vars['--bg'], vars['--card'], vars['--accent'], vars['--radius'], vars['--size']], ['#f2f2f4', '#ffffff', '#1c6dd0', '10px', '1.15']);
  assert.deepEqual(setting(putSetting('look', { name: 'Оля' })(sample()), 'look'), { ...cleanLook(), name: 'Оля' });

  const all = { theme: 'own', background: '#ffeedd', accent2: '#00ff00', fx: 'lines', cards: 'glass', shadow: 'glow', font: 'mono', head: 'serif', density: 'roomy', motion: 'off' };
  const { overrides } = setting(putSetting('look', all)(sample()), 'look');
  assert.deepEqual(cleanOverrides(overrides), overrides, 'все значения допустимы');
  const t = tokens({ preset: 'iron', overrides });
  assert.deepEqual([t.bg, t.accent2, t.bgFx, t.surfAlpha, t.shadowId, t.font, t.headFont, t.density, t.motion], ['#ffeedd', '#00ff00', 'lines', 0.65, 'color', 'mono', 'serif', 1.25, 0]);
  assert.equal(setting(putSetting('look', { theme: 'auto' })(sample()), 'look').auto, true);
});

test('своя тема — отдельная запись; прежняя открывается, испорченная не принимается', () => {
  const data = validateData(putSetting(`${THEME}1`, { name: 'Моя', look: { accent: '#123456' } })(
    putSetting(`${THEME}2`, { name: 'Новая', look: { preset: 'mint', overrides: { radius: 3 } } })(sample())));
  assert.deepEqual(ownThemes(data).map((t) => [t.name, t.look.preset, t.look.overrides.accent ?? t.look.overrides.radius]).sort(), [['Моя', 'iron', '#123456'], ['Новая', 'mint', 3]]);
  for (const bad of [{ name: '', look: {} }, { name: 'х' }, { name: 'х', look: { fx: 'url(x)' } }, { name: 'х', look: { preset: 'mint' } }]) {
    assert.throws(() => validateData(putSetting(`${THEME}1`, bad)(sample())), DataError);
  }
  // Тема из более новой версии не мешает открыть копию
  const later = validateData(putSetting('look', { preset: 'будущий', overrides: { x: 1, radius: 5 } })(sample()));
  assert.deepEqual(setting(later, 'look'), { ...cleanLook(), overrides: { radius: 5 } });
});

test('значок: по названию, а выбранный человеком важнее', () => {
  const same = (item, id) => assert.equal(iconOf(item).d, ICONS.get(id).d, item.name);
  same({ name: 'Еда' }, 'food');
  same({ name: 'На учебу' }, 'study');
  same({ name: 'Картошка' }, 'tag');
  same({ name: 'Непонятное' }, 'tag');
  same({ name: 'Еда', icon: 'coffee' }, 'coffee');
  same({ name: 'Еда', icon: 'нет такого' }, 'food');
  assert.equal(iconOf({ name: 'Еда', color: '#123456' }).color, '#123456');
  for (const [id, x] of ICONS) assert.match(x.d, /^M[\d\s.,a-zA-Z-]+$/, id);
});

test('значок категории: без выбора запись прежняя, неверный цвет не принимается', () => {
  const data = sample();
  const food = data.categories[0];
  assert.deepEqual(buildCategory(data, categoryDraft(food), food), food);
  const next = buildCategory(data, { ...categoryDraft(food), icon: 'coffee', color: '#338ced' }, food);
  assert.deepEqual([next.icon, next.color], ['coffee', '#338ced']);
  assert.deepEqual(validateData({ ...data, categories: [next, ...data.categories.slice(1)] }).categories[0], next);
  assert.throws(() => validateData({ ...data, categories: [{ ...food, color: 'red;}' }, ...data.categories.slice(1)] }), DataError);
});

test('дата словами', () => {
  const words = (date) => dateWords(date, '2027-01-01');
  assert.deepEqual(['2027-01-01', '2026-12-31', '2027-01-02', '2027-03-08', '2026-12-30', ''].map(words),
    ['1 января, сегодня', '31 декабря 2026, вчера', '2 января, завтра', '8 марта, понедельник', '30 декабря 2026, среда', 'Не указана']);
});

test('приветствие и день недели', () => {
  assert.deepEqual([4, 5, 12, 18, 23].map(greeting), ['Доброй ночи', 'Доброе утро', 'Добрый день', 'Добрый вечер', 'Добрый вечер']);
  assert.equal(weekday('2026-12-22'), 'вторник');
});

test('панель при переходе не создаётся заново, иначе отметка не движется плавно', () => {
  const nav = node();
  renderNav(doc, nav, 'overview');
  const before = [...nav.children];
  renderNav(doc, nav, 'budget');
  assert.ok(nav.children.every((a, i) => a === before[i]));
  assert.deepEqual(nav.children.filter((a) => a.getAttribute('aria-current')).map((a) => a.getAttribute('href')), ['#budget']);
});

test('текст читается при любом цвете и фоне', () => {
  const colors = ['#000000', '#ffffff', '#777777', '#ffff00', '#0000ff', '#ff0000', '#123456', '#c0ffee', '#d8313f'];
  for (const preset of ['iron', 'glass', 'paper']) for (const bg of colors) for (const accent of colors) for (const bgFx of ['preset', 'glow', 'aurora']) {
    const { vars: v } = palette({ preset, overrides: { bg, surface: bg, surface2: bg, accent, bgFx } });
    const where = `${preset} ${bg} ${accent} ${bgFx}`;
    assert.ok(contrast(v['--text'], v['--soft']) >= 4.4, `выбранное ${where}`);
    for (const back of ['--bg', '--card']) {
      for (const name of ['--text', '--muted', '--income', '--error', '--warn']) assert.ok(contrast(v[name], v[back]) >= 4.4, `${name} ${where}`);
      assert.ok(contrast(v['--mark'], v[back]) >= 3, `шкалы ${where}`);
    }
    for (const back of ['--button', '--button-deep']) assert.ok(contrast(v['--on-accent'], v[back]) >= 4.5, `кнопка ${where} ${back}`);
  }
});

test('порядок и скрытые блоки; новое не теряется', () => {
  const ids = (value) => visible(BLOCKS, value).map((b) => b.id);
  assert.ok(!ids(DEFAULTS.overview).includes('goals'));
  assert.equal(ids(DEFAULTS.overview)[0], 'balance');
  assert.deepEqual(ids({ order: ['top', 'balance'], hidden: ['due', 'нет такого'] }).slice(0, 3), ['top', 'balance', 'quick']);
  assert.ok(visible(SECTIONS, { order: [], hidden: SECTIONS.map((s) => s.id) }).some((s) => s.id === 'more'), '«Ещё» скрыть нельзя');
  const data = putSetting('order', { accounts: [], expense: ['other', 'food'], income: [] })(sample());
  assert.deepEqual(arranged(data).categories.map((c) => c.id), ['other', 'food', 'fun', 'pay']);
});

test('скрытый раздел отмечается как «Ещё»', () => {
  const nav = node();
  renderNav(doc, nav, 'goals', SECTIONS.filter((s) => s.id !== 'goals'));
  assert.deepEqual(nav.children.filter((a) => a.getAttribute('aria-current')).map((a) => a.getAttribute('href')), ['#more']);
});

test('настройки проверяются и дополняются обычными значениями', () => {
  const data = putSetting('nav', { hidden: ['goals'] })(sample());
  assert.deepEqual(setting(validateData(data), 'nav'), { order: [], hidden: ['goals'] });
  for (const [id, value] of [['look', { accent: 'red;}' }], ['look', { theme: 'x' }], ['rates', { USD: 0 }], ['nav', { order: 'more' }], ['look', null]]) {
    assert.throws(() => validateData(putSetting(id, value)(sample())), DataError, id);
  }
});

function device() {
  const map = new Map();
  const dev = { time: 1e12, map };
  dev.local = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  dev.start = () => createLock({ local: dev.local, now: () => dev.time });
  return dev;
}
const SETTINGS = { code: '1379', question: 'Кот?', answer: ' Рыжий  Ёж ', after: '0' };

test('код: верный открывает, в хранилище его не видно', async () => {
  const dev = device();
  const lock = dev.start();
  assert.equal(lock.on, false);
  await lock.set(SETTINGS);
  assert.deepEqual([lock.on, lock.length, lock.question, lock.after], [true, 4, 'Кот?', '0']);
  // Случайные соль и отпечатки убираем: в них цифры кода могут встретиться сами
  assert.ok(!/1379|Рыжий/i.test(dev.map.get(LOCK_KEY).replace(/"[0-9a-f]{32,}"/g, '')));
  assert.equal(await lock.enter('0000'), 'wrong');
  assert.equal(await lock.enter('1379'), 'ok');
});

test('после пяти ошибок — пауза, перезапуск её не сбрасывает', async () => {
  const dev = device();
  await dev.start().set(SETTINGS);
  for (let i = 0; i < 4; i += 1) assert.equal(await dev.start().enter('0000'), 'wrong');
  assert.equal(await dev.start().enter('0000'), 'wait');
  assert.equal(dev.start().wait, 30);
  assert.equal(await dev.start().enter('1379'), 'wait', 'даже верный код ждёт');
  assert.equal(await dev.start().recover('рыжий еж'), 'wait', 'и ответ тоже');
  dev.time += 30001;
  assert.equal(await dev.start().enter('0000'), 'wait');
  assert.equal(dev.start().wait, 60, 'пауза удваивается');
  dev.time -= 1e9;
  assert.ok(dev.start().wait <= 900, 'перевод часов назад не запирает надолго');
  dev.time += 1e9 + 60001;
  assert.equal(await dev.start().enter('1379'), 'ok');
  assert.equal(await dev.start().enter('0000'), 'wrong', 'счёт ошибок начался заново');
});

test('ответ на вопрос снимает код; регистр, пробелы и «ё» не важны', async () => {
  const lock = device().start();
  await lock.set(SETTINGS);
  assert.equal(await lock.recover('белый'), 'wrong');
  assert.equal(lock.on, true);
  assert.equal(await lock.recover('рыжий еж'), 'ok');
  assert.equal(lock.on, false);
});

test('форма кода', () => {
  const draft = { ...lockDraft(), code: '1379', again: '1379', answer: 'кот' };
  assert.equal(buildLock(draft).code, '1379');
  for (const [rest, message] of [[{ code: '137' }, /от 4/], [{ code: '12ab' }, /цифр/], [{ again: '1' }, /не совпадают/], [{ preset: '' }, /вопрос/], [{ answer: ' ' }, /ответ/]]) {
    assert.throws(() => buildLock({ ...draft, ...rest }), message);
  }
});
