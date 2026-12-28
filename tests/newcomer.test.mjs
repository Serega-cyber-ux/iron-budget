// Простой старт: что включено у новичка и почему это не задевает тех, у кого уже есть данные.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStart, startDraft } from '../js/start-view.js';
import { NEWCOMER, isOn, newcomer, switched } from '../js/features.js';
import { emptyData, readBackup, toBackup, validateData } from '../js/data.js';
import { merge } from '../js/merge.js';
import { putSetting, setting } from '../js/settings.js';
import { sample } from './sample.mjs';

const OFF = ['invest', 'cushion', 'wishes', 'quiet', 'work', 'steel'];
const offIn = (data) => setting(data, 'features').off;

test('у новичка выключены лишние функции, у остальных — ничего', () => {
  assert.deepEqual(NEWCOMER, OFF);
  assert.deepEqual(startDraft(emptyData()).off, OFF);
  const next = validateData(buildStart(emptyData(), startDraft(emptyData()), '2026-12-21')(emptyData()));
  assert.deepEqual(offIn(next), OFF);
  assert.ok(isOn(next, 'budget') && isOn(next, 'bank'));
  assert.deepEqual(offIn(validateData(newcomer(emptyData()))), OFF);
  assert.deepEqual(offIn(readBackup(toBackup(sample(), new Date())).data), [], 'старая копия');
  assert.deepEqual(startDraft(putSetting('features', { off: ['debts'] })(emptyData())).off, ['debts'], 'свой выбор');
  assert.deepEqual(switched(next, 'quiet', true), { off: ['invest', 'cushion', 'wishes', 'work', 'steel'] });
});

test('новый телефон не выключает функции там, где уже есть данные', () => {
  const fresh = { data: newcomer(emptyData()), changes: { 'settings/features': 2000 } };
  const joined = { mine: true, theirs: false };
  const old = { data: sample(), changes: { 'operations/1': 1000 } };
  const empty = { data: putSetting('features', { off: [] })(sample()), changes: { 'settings/features': 1000 } };
  const chosen = { data: putSetting('features', { off: ['debts'] })(sample()), changes: { 'settings/features': 1000 } };
  for (const drop of [undefined, joined]) {
    for (const [there, off] of [[old, []], [empty, []], [chosen, ['debts']]]) {
      const both = merge(fresh, there, drop);
      assert.deepEqual(offIn(validateData(both.data)), off);
      // Второе устройство получает то же и дальше ничего не меняется
      assert.deepEqual(offIn(merge(there, both, { mine: false, theirs: false }).data), off);
    }
  }
  assert.deepEqual(offIn(merge(old, fresh).data), []);
  assert.deepEqual(offIn(merge({ data: emptyData(), changes: {} }, fresh, joined).data), OFF, 'второй телефон новичка');
});
