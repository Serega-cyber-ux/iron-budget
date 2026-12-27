import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { REMIND, reminders } from '../js/remind.js';
import { PUSH_KEY, createPush, explain, serverAddress } from '../js/push.js';
import { sample } from './sample.mjs';

const now = new Date(2026, 11, 21, 10, 0); // по местным часам, в любом поясе
const pay = (rest) => ({ id: 'p', type: 'expense', name: 'Интернет', amount: 32000, accountId: 'a1', categoryId: 'other', every: 'month', next: '2026-12-31', day: 31, archived: false, ...rest });
const debt = (rest) => ({ id: 'd', direction: 'owe', name: 'Оля', amount: 500, date: '2026-12-24', note: 'секрет', repaid: [], ...rest });
const make = (patch, settings = {}, at = now) => reminders({ ...sample(), ...patch }, { ...REMIND, monthly: 'off', limits: 'off', ...settings }, at); // сводки проверяются отдельно
const show = (list) => list.map((r) => {
  const d = new Date(r.at);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')} ${r.title}`;
});

test('платёж: накануне и в день срока, на два месяца вперёд', () => {
  assert.deepEqual(show(make({ payments: [pay()] })), [
    '12/30 9:00 Завтра платёж: Интернет', '12/31 9:00 Сегодня платёж: Интернет',
    '1/30 9:00 Завтра платёж: Интернет', '1/31 9:00 Сегодня платёж: Интернет',
  ]);
  assert.deepEqual(show(make({ payments: [pay({ type: 'income', name: 'Аванс', next: '2026-12-25', every: 'year' })] }, { before: '3', time: '18:30' })), [
    '12/22 18:30 Через 3 дня поступление: Аванс', '12/25 18:30 Сегодня поступление: Аванс']);
});

test('прошедшее время, пауза и закрытый долг не напоминают', () => {
  assert.deepEqual(show(make({ payments: [pay({ next: '2026-12-21', every: 'year' })] })), [], 'сегодняшние 9:00 уже прошли');
  assert.deepEqual(show(make({ payments: [pay({ next: '2026-12-21', every: 'year' })] }, { time: '11:00' })), ['12/21 11:00 Сегодня платёж: Интернет']);
  assert.deepEqual(make({ payments: [pay({ archived: true })] }), []);
  assert.deepEqual(make({ debts: [debt({ repaid: [{ id: 'r', date: '2026-12-01', amount: 500 }] }), debt({ date: null })] }), []);
  assert.deepEqual(show(make({ debts: [debt(), debt({ id: 'e', direction: 'owed', name: 'Пётр', date: '2026-12-26' })] }, { before: '0' })), [
    '12/24 9:00 Сегодня вернуть долг: Оля', '12/26 9:00 Сегодня вам должны вернуть долг: Пётр']);
});

test('несколько сроков в один день — одно уведомление', () => {
  const [r] = make({ payments: [pay({ next: '2026-12-24' })], debts: [debt()] }, { before: '0' });
  assert.deepEqual([r.title, r.body], ['Сегодня по плану: 2', 'Интернет, Оля']);
});

test('на сервер не уходит ничего, кроме времени и текста; названия можно скрыть', () => {
  const plans = { payments: [pay(), pay({ id: 'q', name: 'Музыка' })], debts: [debt()] };
  const all = make(plans, { repeat: '2' });
  for (const r of all) assert.deepEqual(Object.keys(r).sort(), ['at', 'body', 'id', 'rep', 'title']);
  assert.doesNotMatch(JSON.stringify(all), /320|секрет|Общий/);
  assert.doesNotMatch(JSON.stringify(make(plans, { names: 'short' })), /Интернет|Музыка|Оля/);
});

test('вечернее напоминание: каждый день, а сегодня — если ещё ничего не записано', () => {
  const list = make({}, { daily: 'on' });
  assert.equal(list.length, 61);
  assert.equal(show(list)[0], '12/21 21:00 Запишите траты за сегодня');
  const wrote = sample();
  wrote.operations[0].date = '2026-12-21';
  assert.match(show(make({ operations: wrote.operations }, { daily: 'on' }))[0], /^12\/22 21:00/);
  assert.equal(new Set(list.map((r) => new Date(r.at).getHours())).size, 1, 'час не сбивается');
});

test('список ограничен, даже если платежей очень много', () => {
  const payments = Array.from({ length: 400 }, (_, i) => pay({ id: `${i}`, name: 'Я'.repeat(60), next: '2026-12-22', every: 'week' }));
  const list = make({ payments }, { before: '3', daily: 'on' });
  assert.ok(list.length <= 300);
  assert.ok(list.every((r) => r.title.length <= 200 && r.body.length <= 300));
});

test('адрес сервера: лишнее отбрасывается, чужой не принимается', () => {
  for (const good of ['https://a.b.workers.dev', ' a.b.workers.dev/health ', 'HTTPS://A.b.workers.dev/']) assert.equal(serverAddress(good), 'https://a.b.workers.dev');
  for (const bad of ['', 'workers.dev', 'https://evil.com', 'https://a.workers.dev.evil.com', 'http://a.workers.dev', 'https://evil.com/a.workers.dev', 'https://x@a.workers.dev']) {
    assert.throws(() => serverAddress(bad), /workers\.dev/, bad);
  }
});

const KEY = 'BAAA';
function phone({ permission = 'granted', fail = {} } = {}) {
  const calls = [];
  const memory = new Map();
  const env = { calls, fail, sub: null, items: [{ id: 'x', at: 2000, title: 't', body: 'b' }], time: 1000 };
  const pushManager = {
    getSubscription: async () => env.sub,
    subscribe: async ({ applicationServerKey }) => {
      env.sub = { options: { applicationServerKey: applicationServerKey.buffer }, unsubscribe: async () => { env.sub = null; }, toJSON: () => ({ endpoint: 'e' }) };
      return env.sub;
    },
  };
  const win = {
    document: { visibilityState: 'visible' },
    navigator: { serviceWorker: { ready: Promise.resolve({ pushManager }) } },
    PushManager: {},
    Notification: { requestPermission: async () => permission },
    fetch: async (url, { method, body }) => {
      const path = `${method} ${new URL(url).pathname}`;
      calls.push([path, body ? JSON.parse(body) : null]);
      await env.wait?.(path);
      if (env.fail[path]) throw new TypeError('нет сети');
      return { ok: true, status: 200, json: async () => (path === 'GET /vapid' ? { key: KEY } : {}) };
    },
  };
  env.local = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  env.push = createPush({ win, local: env.local, list: () => env.items, now: () => new Date(env.time) });
  env.paths = () => calls.splice(0).map(([path]) => path);
  return env;
}
const URL1 = 'https://a.b.workers.dev';

test('подключение, повтор только при изменениях, отключение', async () => {
  const env = phone();
  await env.push.connect(URL1);
  assert.deepEqual([env.push.on, env.push.error], [true, '']);
  const { device, sub, reminders: sent } = env.calls[1][1];
  assert.match(device, /^[a-f0-9]{32}$/);
  assert.deepEqual([sub, sent], [{ endpoint: 'e' }, env.items]);
  assert.deepEqual(env.paths(), ['GET /vapid', 'PUT /sync']);
  await env.push.sync();
  assert.deepEqual(env.paths(), [], 'ничего не изменилось');
  env.items = [];
  await env.push.sync();
  assert.deepEqual(env.paths(), ['PUT /sync']);
  await env.push.disconnect();
  assert.deepEqual([env.push.on, env.sub, env.paths()], [false, null, ['DELETE /device']]);
  await env.push.sync(true);
  assert.deepEqual(env.paths(), []);
});

test('открыли приложение — пришедшее напоминание больше не повторяется', async () => {
  const env = phone();
  await env.push.connect(URL1);
  env.calls.length = 0;
  Object.assign(env, { time: 3000, items: [] });
  await env.push.sync();
  assert.deepEqual(env.calls.map(([path, body]) => [path, body.id]), [['POST /done', 'x'], ['PUT /sync', undefined]]);
});

test('нет сети: ошибка видна, следующая попытка проходит; подписку сбросили — создаётся снова', async () => {
  const env = phone();
  await env.push.connect(URL1);
  env.fail['PUT /sync'] = true;
  env.items = [];
  await assert.rejects(env.push.sync(), /не ответил/);
  assert.match(env.push.error, /не ответил/);
  env.fail = {};
  env.sub = null;
  await env.push.sync();
  assert.equal(env.push.error, '');
  assert.ok(env.sub);
});

test('не разрешили или сервер не ответил — остаётся выключенным', async () => {
  const denied = phone({ permission: 'denied' });
  await assert.rejects(denied.push.connect(URL1), /не разрешены/);
  assert.deepEqual([denied.push.on, denied.calls], [false, []]);
  const broken = phone({ fail: { 'PUT /sync': true } });
  await assert.rejects(broken.push.connect(URL1), /не ответил/);
  assert.equal(broken.push.on, false);
});

test('старый список не ложится поверх нового; отключение посреди отправки не отменяется', async () => {
  const env = phone();
  await env.push.connect(URL1);
  env.calls.length = 0;
  let release;
  env.wait = () => new Promise((resolve) => { release = resolve; });
  env.items = [{ id: 'old', at: 5000 }];
  const first = env.push.sync();
  await new Promise(setImmediate);
  env.items = [{ id: 'new', at: 5000 }];
  const second = env.push.sync();
  env.wait = null;
  await new Promise(setImmediate);
  assert.equal(env.calls.length, 1, 'второй ждёт первого');
  release();
  await Promise.all([first, second]);
  assert.equal(env.calls.at(-1)[1].reminders[0].id, 'new');

  env.wait = () => new Promise((resolve) => { release = resolve; });
  const third = env.push.sync(true);
  await new Promise(setImmediate);
  env.wait = null;
  const off = env.push.disconnect();
  release();
  await Promise.all([third, off]);
  assert.equal(env.push.on, false);
  assert.equal(env.calls.at(-1)[0], 'DELETE /device');
});

test('испорченные настройки заменяются обычными, верные сохраняются', () => {
  const env = phone();
  env.push.save({ ...REMIND, time: '', before: '7', daily: 'on', dailyTime: '20:15', other: 1 });
  assert.deepEqual(env.push.settings, { ...REMIND, daily: 'on', dailyTime: '20:15' });
  env.local.setItem(PUSH_KEY, '{');
  assert.deepEqual([env.push.settings, env.push.on], [REMIND, false]);
});

test('состояние сервера объясняется словами', () => {
  assert.match(explain({ known: false }), /не знает/);
  assert.match(explain({ known: true, pending: 0, last: null }), /Отправок ещё не было/);
  assert.match(explain({ known: true, pending: 2, next: 0, last: { status: 201, at: 0 } }), /Ждут отправки: 2.*Фокус/s);
  assert.match(explain({ known: true, last: { status: 403 } }), /ключи/);
  assert.match(explain({ known: true, last: { status: 0 } }), /нет ответа/);
});

// Нажатие в тестовом браузере не воспроизвести — выполняем sw.js с поддельным окружением
async function click(id, action = '', open = []) {
  const handlers = {};
  const log = [];
  const self = {
    registration: { scope: 'https://site/app/' },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    clients: { matchAll: async () => open, openWindow: async (url) => { log.push(url); } },
  };
  const fetch = async (url, { body }) => { log.push(`${new URL(url).pathname} ${JSON.parse(body).id}`); };
  vm.runInNewContext(await readFile(new URL('../sw.js', import.meta.url), 'utf8'), { self, fetch, URL, console, setTimeout });
  let work;
  handlers.notificationclick({
    action, waitUntil: (p) => { work = p; }, notification: { close: () => log.push('close'), data: { id, title: 't', body: 'b', server: URL1, device: 'd' } },
  });
  await work;
  return log;
}

test('нажатие на уведомление: открыть раздел, остановить повторы, отложить на час', async () => {
  assert.deepEqual(await click('plan@2026-12-24-0'), ['close', '/done plan@2026-12-24-0', 'https://site/app/#goals']);
  assert.deepEqual(await click('daily@2026-12-24'), ['close', '/done daily@2026-12-24', 'https://site/app/#add']);
  assert.equal((await click('limit@2026-12-24')).at(-1), 'https://site/app/#budget');
  assert.equal((await click('later:month@2027-01-01')).at(-1), 'https://site/app/#overview');
  assert.deepEqual(await click('plan@1', 'later'), ['close', '/done plan@1', '/snooze later:plan@1']);
  const seen = [];
  assert.deepEqual(await click('plan@1', '', [{ postMessage: (m) => seen.push(m.page), focus: async () => seen.push('focus') }]), ['close', '/done plan@1']);
  assert.deepEqual(seen, ['goals', 'focus']);
});

const spend = (date, amount, categoryId = 'food') => ({ ...sample().operations[1], id: date + amount + categoryId, date, amount, base: amount, categoryId, note: 'секрет' });

test('итоги месяца приходят 1-го числа; суммы — только если разрешить', () => {
  const list = make({}, { monthly: 'on' });
  assert.deepEqual(show(list), ['1/1 9:00 Итоги месяца: декабрь', '2/1 9:00 Итоги месяца: январь']);
  assert.doesNotMatch(list.map((r) => r.body).join(), /\d/);
  const [december, january] = make({}, { monthly: 'sums' });
  assert.match(december.body, /Доход 0.*расход 873,45/);
  assert.doesNotMatch(january.body, /\d/, 'месяц ещё не начался — сумм нет');
  assert.deepEqual(make({ operations: [] }, { monthly: 'on' }), [], 'новичку подводить нечего');
  assert.equal(REMIND.monthly, 'on');
  assert.equal(REMIND.limits, 'short');
});

test('лимит на исходе: один раз, утром после траты, без названия по умолчанию', () => {
  const at = new Date(2026, 11, 21, 22, 0);
  const warn = (operations, settings, when = at) => show(make({ operations }, { limits: 'full', ...settings }, when));
  assert.deepEqual(warn([spend('2026-12-10', 70000), spend('2026-12-21', 9999)]), [], 'меньше 80%');
  assert.deepEqual(warn([spend('2026-12-10', 70000), spend('2026-12-21', 10000)]), ['12/22 9:00 Лимит почти исчерпан: Еда']);
  assert.deepEqual(warn([spend('2026-12-21', 100001)]), ['12/22 9:00 Лимит превышен: Еда']);
  assert.deepEqual(warn([spend('2026-12-10', 90000), spend('2026-12-21', 100)]), [], 'о том же второй раз не напоминаем');
  assert.deepEqual(warn([spend('2026-12-21', 90000), spend('2026-12-21', 9000, 'fun')]), ['12/22 9:00 Лимиты на исходе: 2']);
  assert.deepEqual(warn([spend('2026-12-31', 90000)], {}, new Date(2026, 11, 31, 22)), [], 'в новом месяце лимит начинается заново');
  assert.deepEqual(warn([spend('2026-12-21', 90000)], { limits: 'off' }), []);
  assert.doesNotMatch(JSON.stringify(make({ operations: [spend('2026-12-21', 90000)] }, { limits: 'short' }, at)), /Еда|секрет|900/);
});
