import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTIONS, link, routeFromHash } from '../js/sections.js';
import { operationDraft } from '../js/edit.js';
import { renderNav } from '../js/shell.js';
import { renderSection as render } from '../js/views.js';
import { emptyData } from '../js/data.js';
import { offlineLabel, hasUpdate } from '../js/offline.js';
import { noFilter } from '../js/stats.js';
import { VERSION } from '../js/version.js';
import { doc, node } from './dom.mjs';

const TODAY = '2026-12-21';
const renderSection = (d, content, section, { offline, ...actions }) => render(d, content, section,
  { offline, data: emptyData(), previous: null, pending: null, item: '', draft: operationDraft(emptyData(), null, TODAY), month: '2026-12', today: TODAY, filter: noFilter(), lock: { on: false }, push: { on: false } }, actions);
const ready = { supported: true, version: VERSION };

test('адрес открывает свой раздел, неизвестный — первый', () => {
  for (const s of SECTIONS) assert.equal(routeFromHash(`#${s.id}`).page, s);
  for (const bad of ['', '#', '#нет', '#%', undefined]) assert.equal(routeFromHash(bad).page, SECTIONS[0]);
  const { page, tab, item } = routeFromHash(link('edit', 'а/б %'));
  assert.deepEqual([page.id, tab, item], ['edit', 'operations', 'а/б %']);
});

test('в панели все разделы, отмечен ровно один', () => {
  const nav = node();
  renderNav(doc, nav, 'budget');
  assert.deepEqual(nav.children.map((a) => a.textContent), SECTIONS.map((s) => s.label ?? s.title));
  assert.deepEqual(nav.children.filter((a) => a.getAttribute('aria-current')).map((a) => a.getAttribute('href')), ['#budget']);
});

test('в разделе «Ещё» виден номер версии', () => {
  const content = node();
  renderSection(doc, content, routeFromHash('#more').page, { offline: ready });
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
