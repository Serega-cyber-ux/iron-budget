import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT, BLOCKS, DEFAULTS, THEME, THEMES, arranged, isSetting, ownThemes, putSetting, setting, visible,
} from '../js/settings.js';
import { TEMPLATES, isTemplate } from '../js/themes.js';
import { ICONS, iconOf } from '../js/icons.js';
import { buildCategory, categoryDraft } from '../js/edit.js';
import { greeting, weekday } from '../js/dates.js';
import { contrast, palette } from '../js/look.js';
import { DataError, validateData } from '../js/data.js';
import { SECTIONS } from '../js/sections.js';
import { renderNav } from '../js/shell.js';
import { LOCK_KEY, createLock } from '../js/lock.js';
import { buildLock, lockDraft } from '../js/lock-view.js';
import { sample } from './sample.mjs';
import { doc, node } from './dom.mjs';

test('шаблон «Прежнее» возвращает цвета версии 1.0', () => {
  const { vars } = palette({ ...DEFAULTS.look, ...TEMPLATES.find(([id]) => id === 'classic')[3] });
  for (const [name, value] of Object.entries({ '--bg': '#080808', '--text': '#ffffff', '--accent': '#b51f2b', '--on-accent': '#ffffff', '--bg-image': 'none' })) {
    assert.equal(vars[name], value, name);
  }
});

test('шаблоны: значения допустимы, текст читается, имя не трогают', () => {
  assert.equal(new Set(TEMPLATES.map(([id]) => id)).size, TEMPLATES.length);
  for (const [id, , dark, look] of TEMPLATES) {
    assert.ok(isSetting({ id: 'look', value: look }), id);
    assert.ok(!('name' in look) && !('size' in look), id);
    const { vars: v, dark: isDark } = palette({ ...DEFAULTS.look, ...look });
    assert.equal(isDark, dark, id);
    assert.ok(contrast(v['--on-accent'], v['--accent']) >= 4.5, `кнопка ${id}`);
    for (const back of ['--bg', '--card', '--raised']) assert.ok(contrast(v['--muted'], v[back]) >= 4.5, `${id} ${back}`);
  }
  assert.ok(isTemplate(DEFAULTS.look, TEMPLATES[0][3]), 'первый шаблон — обычное оформление');
});

test('оформление из версии 1.0 остаётся и дополняется новым', () => {
  const old = { theme: 'light', accent: '#1c6dd0', background: '#101820', size: '1.15', corners: 'soft' };
  const look = setting(validateData(putSetting('look', old)(sample())), 'look');
  assert.deepEqual(look, { ...DEFAULTS.look, ...old });
  const { vars } = palette(look);
  assert.deepEqual([vars['--bg'], vars['--accent'], vars['--radius']], ['#f2f2f4', '#1c6dd0', '10px']);
});

test('своя тема — отдельная запись; испорченная не принимается', () => {
  const value = { name: 'Моя', look: { accent: '#123456' } };
  const data = validateData(putSetting(`${THEME}1`, value)(putSetting(`${THEME}2`, { ...value, name: 'Вторая' })(sample())));
  assert.deepEqual(ownThemes(data).map((t) => [t.name, t.look.accent, t.look.fx]).sort(), [['Вторая', '#123456', 'glow'], ['Моя', '#123456', 'glow']]);
  for (const bad of [{ name: '', look: {} }, { name: 'х' }, { name: 'х', look: { fx: 'url(x)' } }]) {
    assert.throws(() => validateData(putSetting(`${THEME}1`, bad)(sample())), DataError);
  }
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
  const colors = ['#000000', '#ffffff', '#777777', '#ffff00', '#0000ff', '#ff0000', '#123456', '#c0ffee', ACCENT];
  for (const [theme] of THEMES) for (const background of colors) for (const accent of colors) for (const dark of [true, false]) for (const fx of ['glow', 'aurora']) {
    const { vars: v } = palette({ ...DEFAULTS.look, theme, background, accent, fx }, dark);
    const where = `${theme} ${background} ${accent} ${fx}`;
    assert.ok(contrast(v['--text'], v['--soft']) >= 4.4, `выбранное ${where}`);
    for (const back of ['--bg', '--card', '--raised']) {
      assert.ok(contrast(v['--text'], v[back]) >= 4.5, `текст ${where}`);
      for (const name of ['--muted', '--income', '--error', '--warn']) assert.ok(contrast(v[name], v[back]) >= 4.4, `${name} ${where}`);
      if (accent !== ACCENT) assert.ok(contrast(v['--mark'], v[back]) >= 3, `шкалы ${where}`);
    }
    assert.ok(contrast(v['--on-accent'], v['--accent']) >= 4.5, `кнопка ${where}`);
  }
});

test('порядок и скрытые блоки; новое не теряется', () => {
  const ids = (value) => visible(BLOCKS, value).map((b) => b.id);
  assert.ok(!ids(DEFAULTS.overview).includes('goals'));
  assert.equal(ids(DEFAULTS.overview)[0], 'balance');
  assert.deepEqual(ids({ order: ['top', 'balance'], hidden: ['due', 'нет такого'] }).slice(0, 3), ['top', 'balance', 'month']);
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
  const data = putSetting('look', { accent: '#123456' })(sample());
  assert.deepEqual(setting(validateData(data), 'look'), { ...DEFAULTS.look, accent: '#123456' });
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
  assert.ok(!/1379|Рыжий/i.test(dev.map.get(LOCK_KEY)));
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
