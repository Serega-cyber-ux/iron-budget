// Офлайн: сначала сеть, но не дольше 3 секунд, иначе сохранённая копия.
//
// Копия сохраняется только целиком: release.json перечисляет файлы версии и их
// SHA-256. Пока все файлы не скачаны и не проверены, работает прежняя версия,
// поэтому старые и новые файлы никогда не смешиваются.
//
// У файлов каждой версии свой адрес: r/<версия>/js/app.js. Safari держит модули в памяти
// и по прежнему адресу подставил бы файл старой версии, минуя этот код.
//
// На этом же адресе github.io живут другие приложения, кэш у них общий:
// трогаем только кэши со своим префиксом.
const PREFIX = 'iron-budget:';
const META = `${PREFIX}meta`;
const VERSIONED = 'r/';
const NETWORK_WAIT = 3000;
const DOWNLOAD_LIMIT = 60000;

const SCOPE = self.registration.scope;
const CURRENT = new URL('__current', SCOPE).href;
const cacheName = (id) => `${PREFIX}release:${id}`;
const fileUrl = (path) => new URL(path, SCOPE).href;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Какая версия открыта в каждом окне
const pins = new Map();
let running = null;
let ready = false; // человек нажал «Обновить»: новая версия уже скачана, сеть не ждём

async function readCurrent() {
  if (!(await caches.has(META))) return null;
  const saved = await (await caches.open(META)).match(CURRENT);
  if (!saved) return null;
  const current = await saved.json();
  return (await caches.has(cacheName(current.id))) ? current : null;
}

async function sha256(buffer) {
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function download(path, expected, signal) {
  const response = await fetch(fileUrl(path), { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const body = await response.arrayBuffer();
  if ((await sha256(body)) !== expected) throw new Error(`${path}: файл не от этой версии`);
  return [path, new Response(body, { headers: { 'Content-Type': response.headers.get('Content-Type') || '' } })];
}

async function fetchRelease() {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), DOWNLOAD_LIMIT);
  try {
    const response = await fetch(fileUrl('release.json'), { cache: 'no-store', signal: abort.signal });
    if (!response.ok) throw new Error(`release.json: ${response.status}`);
    const release = await response.json();
    const previous = await readCurrent();
    if (previous?.id === release.id) return previous;

    const list = Object.entries(release.files);
    let done = 0;
    if (previous) await progress(0, list.length);
    const files = await Promise.all(list.map(async ([path, hash]) => {
      const file = await download(path, hash, abort.signal);
      done += 1;
      if (previous) await progress(done, list.length);
      return file;
    }));
    const cache = await caches.open(cacheName(release.id));
    await Promise.all(files.map(([path, file]) => cache.put(fileUrl(path), file)));

    const current = { id: release.id, version: release.version };
    await (await caches.open(META)).put(CURRENT, new Response(JSON.stringify(current)));

    // Прежнюю версию оставляем: она может быть открыта прямо сейчас
    const keep = new Set([META, ...[release.id, previous?.id, ...pins.values()].map(cacheName)]);
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && !keep.has(name)) await caches.delete(name);
    }
    await announce(await self.clients.matchAll());
    return current;
  } catch (e) {
    await progress(0, 0); // не вышло: полосу убираем, попробуем в другой раз
    throw e;
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
}

// Ход скачивания новой версии; total 0 — скачивание прервалось
async function progress(done, total) {
  for (const client of await self.clients.matchAll()) client.postMessage({ type: 'progress', done, total });
}

function update() {
  running ??= fetchRelease().finally(() => { running = null; });
  return running;
}

async function announce(clients) {
  const current = await readCurrent();
  for (const client of clients) client.postMessage({ type: 'release', version: current?.version ?? null });
}

async function openApp(event) {
  const current = await readCurrent();
  const updating = update().catch(() => null);
  event.waitUntil(updating);
  if (!current) return fetch(event.request);

  const release = (!ready && await Promise.race([updating, wait(NETWORK_WAIT)])) || current;
  ready = false;
  if (event.resultingClientId) pins.set(event.resultingClientId, release.id);
  const page = await (await caches.open(cacheName(release.id))).match(fileUrl('index.html'));
  return page ? versioned(page, release.id) : fetch(event.request);
}

async function versioned(page, id) {
  const html = (await page.text()).replace(/ (src|href)="(js|css)\//g, ` $1="${VERSIONED}${id}/$2/`);
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// Файл версии, названной в самом адресе
async function openVersioned(path) {
  const [id, ...rest] = path.slice(VERSIONED.length).split('/');
  const url = fileUrl(rest.join('/'));
  const saved = (await caches.has(cacheName(id))) && (await (await caches.open(cacheName(id))).match(url));
  return saved || fetch(url, { cache: 'no-store' });
}

async function openFile(event) {
  const id = pins.get(event.clientId) || (await readCurrent())?.id;
  const url = event.request.url.split(/[?#]/)[0];
  const saved = id && (await caches.has(cacheName(id)))
    && (await (await caches.open(cacheName(id))).match(url));
  return saved || fetch(event.request);
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(update());
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('message', (event) => {
  if (event.data?.type === 'apply') {
    ready = true;
    event.ports[0]?.postMessage('ok');
    return;
  }
  if (event.data?.type !== 'check') return;
  event.waitUntil((async () => {
    await announce([event.source]);
    await update().catch(() => null);
    await announce([event.source]);
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const path = request.url.slice(SCOPE.length).split(/[?#]/)[0];
  if (request.mode === 'navigate') {
    if (path === '' || path === 'index.html') event.respondWith(openApp(event));
  } else if (path.startsWith(VERSIONED)) {
    event.respondWith(openVersioned(path));
  } else if (path !== 'release.json' && path !== 'sw.js') {
    event.respondWith(openFile(event));
  }
});

// --- Напоминания с сервера самого человека ---

// Адрес сервера приходит внутри самого уведомления, оно зашифровано для этого устройства
const tell = ({ server, device }, path, body) => (/^https:/.test(server ?? '') && device
  ? fetch(server + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device, ...body }) }).catch(() => {})
  : null);

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json(); } catch { /* покажем общее напоминание: без показа система отключит уведомления */ }
  const { id = 'plan', title = 'Iron Budget', body = 'Загляните в приложение.' } = data;
  event.waitUntil(self.registration.showNotification(title, {
    body,
    tag: id, // повтор заменяет прежнее, а не копится
    renotify: true,
    icon: 'icons/icon-192.png',
    data,
    actions: [{ action: 'later', title: 'Через час' }], // на iPhone кнопок в таких уведомлениях нет
  }));
});

self.addEventListener('notificationclick', (event) => {
  const { action, notification } = event;
  const data = notification.data ?? {};
  notification.close();
  event.waitUntil((async () => {
    const done = tell(data, '/done', { id: data.id });
    if (action === 'later') {
      const { title, body } = data;
      await Promise.all([done, tell(data, '/snooze', { id: `later:${data.id}`.slice(0, 200), title, body, at: Date.now() + 3600e3 })]);
      return;
    }
    const page = { daily: 'add', limit: 'budget', month: 'overview' }[/(\w+)@/.exec(data.id)?.[1]] ?? 'goals';
    const [client] = await self.clients.matchAll({ type: 'window' });
    if (client) {
      client.postMessage({ type: 'open', page });
      await client.focus();
    } else {
      await self.clients.openWindow(`${SCOPE}#${page}`);
    }
    await done;
  })());
});
