import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTIONS, sectionFromHash } from '../js/sections.js';
import { renderNav } from '../js/shell.js';
import { renderSection as render } from '../js/views.js';
import { emptyData } from '../js/data.js';
import { offlineLabel, hasUpdate } from '../js/offline.js';
import { VERSION } from '../js/version.js';
import { doc, node } from './dom.mjs';

const TODAY = '2026-12-21';
const renderSection = (d, content, section, { offline, ...actions }) => render(d, content, section,
  { offline, data: emptyData(), previous: null, pending: null, message: '', month: '2026-12', today: TODAY }, actions);
const ready = { supported: true, version: VERSION };

test('адрес открывает свой раздел, неизвестный — первый', () => {
  for (const s of SECTIONS) assert.equal(sectionFromHash(`#${s.id}`), s);
  for (const bad of ['', '#', '#нет', undefined]) assert.equal(sectionFromHash(bad), SECTIONS[0]);
});

test('в панели все разделы, отмечен ровно один', () => {
  const nav = node();
  renderNav(doc, nav, 'budget');
  assert.deepEqual(nav.children.map((a) => a.textContent), SECTIONS.map((s) => s.title));
  assert.deepEqual(nav.children.filter((a) => a.getAttribute('aria-current')).map((a) => a.getAttribute('href')), ['#budget']);
});

test('в разделе «Ещё» виден номер версии', () => {
  const content = node();
  renderSection(doc, content, sectionFromHash('#more'), { offline: ready });
  assert.equal(content.find((n) => n.attrs.id === 'version').textContent, VERSION);
  assert.equal(content.find((n) => n.attrs.id === 'offline').textContent, 'Готова');
});

test('у каждого раздела есть содержимое', () => {
  for (const s of SECTIONS) {
    const content = node();
    renderSection(doc, content, s, { offline: ready });
    assert.doesNotMatch(content.textContent, /undefined|null/);
  }
});

test('карточка обновления появляется, только когда сохранена другая версия', () => {
  let clicked = 0;
  const show = (offline) => {
    const content = node();
    renderSection(doc, content, SECTIONS[0], { offline, onUpdate: () => { clicked += 1; } });
    return content.find((n) => n.attrs.id === 'update');
  };
  assert.equal(show(ready), null);
  assert.equal(show({ supported: true, version: null }), null);
  show({ supported: true, version: '999.0.0' }).find((n) => n.tag === 'button').listeners.click();
  assert.equal(clicked, 1);
});

test('состояние офлайн-копии', () => {
  assert.equal(offlineLabel({ supported: false, version: null }), 'Недоступна');
  assert.equal(offlineLabel({ supported: true, version: null }), 'Готовится…');
  assert.equal(offlineLabel(ready), 'Готова');
  assert.equal(hasUpdate(ready, VERSION), false);
});
