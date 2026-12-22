import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildRelease } from '../tools/release.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('release.json соответствует файлам (иначе обновление не дойдёт) — npm run release', async () => {
  assert.deepEqual(JSON.parse(await read('release.json')), await buildRelease());
});

test('в файлах приложения нет внешних адресов', async () => {
  const { files } = await buildRelease();
  for (const path of [...Object.keys(files), 'sw.js'].filter((p) => !p.endsWith('.png'))) {
    const urls = (await read(path)).match(/\b(?:https?|wss?):\/\/[^\s'"]+/g) || [];
    assert.deepEqual(urls.filter((u) => u !== 'http://www.w3.org/2000/svg'), [], path);
  }
});

test('страница запрещает запросы на чужие адреса', async () => {
  assert.match(await read('index.html'), /Content-Security-Policy" content="default-src 'self'; connect-src 'self' \*\.workers\.dev api\.monobank\.ua; img-src/);
});

test('все модули предзагружаются, чтобы не ждать их по очереди', async () => {
  const html = await read('index.html');
  for (const path of Object.keys((await buildRelease()).files).filter((p) => p.endsWith('.js'))) {
    assert.ok(html.includes(`="${path}"`), path);
  }
});
