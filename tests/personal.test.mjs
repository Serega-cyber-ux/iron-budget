import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCENT, BLOCKS, DEFAULTS, THEMES, arranged, putSetting, setting, visible } from '../js/settings.js';
import { contrast, palette } from '../js/look.js';
import { DataError, validateData } from '../js/data.js';
import { SECTIONS } from '../js/sections.js';
import { renderNav } from '../js/shell.js';
import { LOCK_KEY, createLock } from '../js/lock.js';
import { buildLock, lockDraft } from '../js/lock-view.js';
import { sample } from './sample.mjs';
import { doc, node } from './dom.mjs';

test('обычное оформление — точно прежние цвета', () => {
  const { vars } = palette(DEFAULTS.look);
  for (const [name, value] of Object.entries({ '--bg': '#080808', '--card': '#141414', '--line': '#242424', '--text': '#ffffff', '--muted': '#9a9a9a',
    '--accent': '#b51f2b', '--on-accent': '#ffffff', '--accent-text': '#b51f2b', '--mark': '#cf3340', '--income': '#4cc27f', '--error': '#ff8a8a' })) {
    assert.equal(vars[name], value, name);
  }
});

test('текст читается при любом цвете и фоне', () => {
  const colors = ['#000000', '#ffffff', '#777777', '#ffff00', '#0000ff', '#ff0000', '#123456', '#c0ffee', ACCENT];
  for (const [theme] of THEMES) for (const background of colors) for (const accent of colors) for (const dark of [true, false]) {
    const { vars: v } = palette({ ...DEFAULTS.look, theme, background, accent }, dark);
    const where = `${theme} ${background} ${accent}`;
    for (const back of ['--bg', '--card']) {
      assert.ok(contrast(v['--text'], v[back]) >= 4.5, `текст ${where}`);
      for (const name of ['--muted', '--income', '--error']) assert.ok(contrast(v[name], v[back]) >= 4.4, `${name} ${where}`);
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
