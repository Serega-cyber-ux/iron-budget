// Обновление на движке Safari. Chromium здешнюю ошибку не показывает: WebKit держит модули
// в памяти по адресу и после обновления подставлял файлы прежней версии.
// Нужны WebKitWebDriver и MiniBrowser (Ubuntu: webkit2gtk-driver, xvfb); без них тест пропускается.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { startServer } from '../../tools/server.mjs';

const BROWSER = ['x86_64', 'aarch64'].map((a) => `/usr/lib/${a}-linux-gnu/webkit2gtk-4.1/MiniBrowser`).find(existsSync);
const ready = BROWSER && existsSync('/usr/bin/WebKitWebDriver') && existsSync('/usr/bin/xvfb-run');
const PORT = 4460;
const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function driver(method, path, body) {
  const response = await fetch(`http://127.0.0.1:${PORT}${path}`, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const { value } = await response.json();
  if (value?.error) throw new Error(value.message);
  return value;
}

test('WebKit: обновление с новым набором функций открывается, а не зависает', { skip: !ready && 'нет WebKitWebDriver' }, async (t) => {
  // Следующая версия: app.js просит у stats.js то, чего в прежнем stats.js нет
  const next = {
    'js/stats.js': `${await read('js/stats.js')}\nexport const brandNew = 1;\n`,
    'js/app.js': `import { brandNew } from './stats.js';\nwindow.brandNew = brandNew;\n${await read('js/app.js')}`,
  };
  const release = JSON.parse(await read('release.json'));
  for (const [path, body] of Object.entries(next)) release.files[path] = createHash('sha256').update(body).digest('hex');
  next['release.json'] = JSON.stringify({ ...release, id: 'next-test' });
  let updated = false;
  const { server, url } = await startServer({ intercept: async (path) => (updated ? next[path] : undefined) });
  const process_ = spawn('xvfb-run', ['-a', 'WebKitWebDriver', `--port=${PORT}`], {
    stdio: 'ignore', detached: true, env: { ...process.env, WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', WEBKIT_DISABLE_COMPOSITING_MODE: '1' },
  });
  let session = '';
  t.after(async () => {
    if (session) await driver('DELETE', session).catch(() => {});
    try { process.kill(-process_.pid); } catch { /* уже закрылся */ }
    server.closeAllConnections();
    server.close();
  });
  for (let i = 0; i < 40; i += 1) {
    if (await driver('GET', '/status').then(() => true, () => false)) break;
    await pause(200);
  }
  const { sessionId } = await driver('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none', 'webkitgtk:browserOptions': { binary: BROWSER, args: ['--automation'] } } } });
  session = `/session/${sessionId}`;
  const run = (script) => driver('POST', `${session}/execute/sync`, { script, args: [] }).catch(() => null);
  const until = async (script, what) => {
    for (const end = Date.now() + 9000; Date.now() < end; await pause(50)) if (await run(script)) return;
    assert.fail(what);
  };
  const visit = async (n) => {
    await driver('POST', `${session}/url`, { url: `${url}?${n}` });
    await until(`return location.search === '?${n}' && !document.querySelector('.boot') && Boolean(document.querySelector('h1'))`, `открытие ${n}: приложение не запустилось`);
  };
  await visit(1);
  await until('return Boolean(navigator.serviceWorker.controller)', 'офлайн-копия не включилась');
  await visit(2);
  updated = true;
  await visit(3);
  await visit(4);
  assert.equal(await run('return window.brandNew'), 1, 'открылась новая версия');
});
