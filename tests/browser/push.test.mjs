import test from 'node:test';
import assert from 'node:assert/strict';
import { load, offlineReady, open, tab, openGroups } from './helpers.mjs';
import { sample } from '../sample.mjs';

const SERVER = 'https://push.example.workers.dev';
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const message = (page, text) => page.locator('#message', { hasText: text }).waitFor();
const go = (page, id) => page.evaluate((x) => { location.hash = x; }, id);

// Сервер и подписка — подделка: настоящая служба уведомлений в тестах недоступна
async function start(t) {
  const requests = [];
  const env = await open(t, { permissions: ['notifications'] });
  const { ctx, page } = env;
  await ctx.route(`${SERVER}/**`, (route) => {
    const request = route.request();
    const path = `${request.method()} ${new URL(request.url()).pathname}`;
    if (request.method() !== 'OPTIONS') requests.push([path, request.postDataJSON()]);
    const body = path === 'GET /vapid' ? { key: 'BAAA' } : path === 'GET /status' ? { known: true, pending: 2, next: 1798000000000, last: null } : { ok: true };
    return route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  });
  await ctx.addInitScript(() => {
    let sub = null;
    PushManager.prototype.getSubscription = async () => sub;
    PushManager.prototype.subscribe = async ({ applicationServerKey }) => {
      sub = { options: { applicationServerKey: applicationServerKey.buffer }, unsubscribe: async () => { sub = null; }, toJSON: () => ({ endpoint: 'https://push.test/1', keys: {} }) };
      return sub;
    };
  });
  await page.reload();
  await offlineReady(page);
  const data = sample();
  data.payments.push({ id: 'p', type: 'expense', name: 'Интернет', amount: 32000, accountId: 'a1', categoryId: 'other', every: 'year', next: '2026-12-24', day: 24, archived: false });
  await load(page, data);
  const last = () => requests.filter(([path]) => path === 'PUT /sync').at(-1)?.[1].reminders;
  const until = async (test) => {
    for (let i = 0; i < 100 && !test(); i++) await page.waitForTimeout(30);
    assert.ok(test(), JSON.stringify(requests));
  };
  return { ...env, requests, last, until };
}

async function connect(page) {
  await go(page, 'push');
  await page.locator('#url').fill(`${SERVER}/health`);
  await click(page, 'Подключить');
  await message(page, 'Уведомления включены');
}

test('подключение, правки данных и настроек сразу уходят на сервер, отключение', async (t) => {
  const { page, requests, last, until, errors } = await start(t);
  const plans = () => last().filter((r) => r.id.startsWith('plan'));
  assert.deepEqual(requests, [], 'без согласия — ни одного запроса');
  await go(page, 'push');
  await page.locator('#url').fill('https://example.com');
  await click(page, 'Подключить');
  await page.getByRole('alert').getByText('workers.dev').waitFor();
  assert.deepEqual(requests, []);
  await connect(page);
  assert.deepEqual(plans().map((r) => [new Date(r.at).toISOString(), r.title]), [
    ['2026-12-23T07:00:00.000Z', 'Завтра платёж: Интернет'], ['2026-12-24T07:00:00.000Z', 'Сегодня платёж: Интернет']]);

  await page.getByRole('radio', { name: 'В день срока' }).check();
  await until(() => plans().length === 1);
  await page.locator('#time').fill('08:30');
  await until(() => new Date(plans()[0].at).toISOString() === '2026-12-24T06:30:00.000Z');
  await page.getByRole('radio', { name: 'Без названия' }).check();
  await until(() => plans()[0].title === 'Сегодня платёж');
  // Итоги месяца включены сразу, но без сумм; каждую сводку можно выключить
  const month = () => last().filter((r) => r.id.startsWith('month'));
  assert.equal(month().length, 2);
  assert.doesNotMatch(month().map((r) => r.body).join(), /\d/);
  await page.getByRole('radio', { name: 'С суммами' }).check();
  await until(() => /расход/.test(month()[0].body));
  await page.getByRole('group', { name: 'Итоги месяца 1-го числа' }).getByRole('radio', { name: 'Нет' }).check();
  await until(() => !month().length);
  await click(page, 'Что на сервере');
  await message(page, 'Ждут отправки: 2');
  await click(page, 'Прислать проверку');
  await message(page, 'Закройте приложение');
  assert.equal(last()[0].id, 'test');

  await tab(page, 'goals');
  await page.locator('a[href="#payment/p"]').first().click();
  await click(page, 'Приостановить');
  await message(page, 'приостановлен');
  await until(() => !last().some((r) => r.id.startsWith('plan')));
  await click(page, 'Отменить');
  await until(() => last().some((r) => r.id.startsWith('plan')));

  await tab(page, 'more');
  await page.getByText('включены').waitFor();
  await go(page, 'push');
  await click(page, 'Отключить');
  await message(page, 'Уведомления отключены');
  assert.equal(requests.at(-1)[0], 'DELETE /device');
  assert.deepEqual(errors, []);
});

test('данные не прочитались — список на сервере не стирается', async (t) => {
  const { page, requests } = await start(t);
  await connect(page);
  await page.evaluate(async () => {
    localStorage.setItem('iron-budget:data', '{испорчено');
    for (const { name } of await indexedDB.databases()) {
      await new Promise((resolve) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = resolve; r.onerror = resolve; r.onblocked = resolve; });
    }
  });
  requests.length = 0;
  await page.reload();
  await page.locator('#message', { hasText: 'не читаются' }).waitFor();
  await page.waitForTimeout(300);
  assert.deepEqual(requests, []);
});

// Настоящий service worker получает сообщение так же, как от службы уведомлений
async function deliver(ctx, page, url, data) {
  const cdp = await ctx.newCDPSession(page);
  const found = new Promise((resolve) => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { if (registrations[0]) resolve(registrations[0].registrationId); });
  });
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(url).origin, registrationId: await found, data });
}
// Тестовый браузер не даёт показывать уведомления — подменяем только показ
const record = (ctx) => ctx.serviceWorkers()[0].evaluate(() => {
  self.shown = [];
  self.registration.showNotification = async (title, { body, tag }) => { self.shown.push([title, body, tag]); };
});
const shown = (ctx, count) => ctx.serviceWorkers()[0].evaluate(async (n) => {
  for (let i = 0; i < 100 && self.shown.length < n; i++) await new Promise((resolve) => { setTimeout(resolve, 30); });
  return self.shown;
}, count);

test('service worker показывает уведомление, даже если сообщение непонятное', async (t) => {
  const { ctx, page, url } = await start(t);
  await record(ctx);
  await deliver(ctx, page, url, JSON.stringify({ id: 'plan@2026-12-24-0', title: 'Сегодня платёж: Интернет', body: 'Текст' }));
  await deliver(ctx, page, url, 'не JSON');
  assert.deepEqual(await shown(ctx, 2), [['Сегодня платёж: Интернет', 'Текст', 'plan@2026-12-24-0'], ['Iron Budget', 'Загляните в приложение.', 'plan']]);
});

test('нажатие на уведомление открывает нужный раздел, но не сбивает начатый ввод', async (t) => {
  const { page } = await start(t);
  const press = (target) => page.evaluate((x) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', page: x } })), target);
  await tab(page, 'overview');
  await press('goals');
  await page.locator('#nav a[href="#goals"][aria-current="page"]').waitFor();
  await go(page, 'payment/new');
  await page.locator('#name').fill('Аренда');
  await press('add');
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#name').inputValue(), 'Аренда');
});

test('выключенная функция убирает напоминания с сервера, включённая — возвращает', async (t) => {
  const { page, requests, last, until } = await start(t);
  await connect(page);
  const plans = () => last().filter((r) => r.id.startsWith('plan')).length;
  assert.equal(plans(), 2);
  await go(page, 'features');
  await openGroups(page);
  for (const name of ['Будущие платежи', 'Уведомления']) {
    const box = page.getByRole('checkbox', { name, exact: true });
    await box.uncheck();
    await until(() => plans() === 0);
    await box.check();
    await until(() => plans() === 2);
  }
  assert.ok(!requests.some(([path]) => path.startsWith('DELETE')), 'подключаться заново не нужно');
});
