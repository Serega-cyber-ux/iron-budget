// Напоминания при закрытом приложении: их присылает push-сервер самого человека
// (тот же, что у WINTER ARC). Туда уходят только время и текст напоминаний.
// Адрес и настройки хранятся на этом устройстве и в копии не попадают.
import { DataError } from './data.js';
import { FormError } from './edit.js';
import { BEFORE, DAILY, LIMITS, MONTHLY, NAMES, REMIND, REPEATS, isTime } from './remind.js';

export const PUSH_KEY = 'iron-budget:push';
const FRESH = 12 * 3600e3; // не изменилось — раз в полдня всё равно сверяемся
const TIMEOUT = 15000;

// Страница может обращаться только к *.workers.dev — см. Content-Security-Policy
export function serverAddress(text) {
  const host = text.trim().replace(/^https:\/\//i, '').split('/')[0].toLowerCase();
  if (!/^([a-z0-9-]+\.)+workers\.dev$/.test(host)) {
    throw new FormError('Адрес должен заканчиваться на workers.dev, например имя.workers.dev. Скопируйте его из WINTER ARC.');
  }
  return `https:${'//'}${host}`;
}

const bytes = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const sameKey = (buffer, key) => {
  const old = buffer && new Uint8Array(buffer);
  return Boolean(old) && old.length === key.length && old.every((b, i) => b === key[i]);
};

const OPTIONS = { before: BEFORE, daily: DAILY, names: NAMES, repeat: REPEATS, monthly: MONTHLY, limits: LIMITS };
function clean(saved) {
  const settings = { ...REMIND };
  for (const [name, value] of Object.entries(saved ?? {})) {
    if (OPTIONS[name] ? OPTIONS[name].some(([id]) => id === value) : ['time', 'dailyTime'].includes(name) && isTime(value)) settings[name] = value;
  }
  return settings;
}

// list(settings, now) — напоминания, которые должны быть на сервере
export function createPush({ win, local, list, now = () => new Date() }) {
  const { navigator } = win;
  const read = () => {
    try { return JSON.parse(local.getItem(PUSH_KEY)) ?? {}; } catch { return {}; }
  };
  const write = (patch) => {
    try {
      local.setItem(PUSH_KEY, JSON.stringify({ ...read(), ...patch }));
    } catch {
      throw new DataError('на устройстве не удалось сохранить настройки уведомлений');
    }
  };

  async function api(url, method, path, body) {
    let response;
    const text = body && JSON.stringify(body);
    try {
      response = await win.fetch(url + path, {
        method,
        ...(body ? { body: text, headers: { 'content-type': 'application/json' } } : {}),
        // Запрос дойдёт, даже если приложение сразу закрыли
        keepalive: Boolean(text) && text.length < 20000,
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      throw new DataError('сервер напоминаний не ответил. Проверьте адрес и интернет');
    }
    if (!response.ok) throw new DataError(`сервер напоминаний ответил ошибкой ${response.status}`);
    return response.json().catch(() => ({}));
  }

  // Система могла сбросить подписку — тогда подписываемся заново тем же ключом
  async function subscription(text) {
    const key = bytes(text);
    const { pushManager } = await navigator.serviceWorker.ready;
    let sub = await pushManager.getSubscription();
    if (sub && !sameKey(sub.options?.applicationServerKey, key)) {
      await sub.unsubscribe();
      sub = null;
    }
    try {
      return sub ?? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    } catch {
      throw new DataError('телефон не дал включить уведомления. Проверьте, что они разрешены в настройках');
    }
  }

  function build(state) {
    const at = now();
    const items = list(clean(state.settings), at);
    if (state.testAt > at.getTime()) {
      items.unshift({ id: 'test', at: state.testAt, title: 'Проверка Iron Budget', body: 'Уведомления приходят, даже когда приложение закрыто.' });
    }
    return items;
  }

  async function send(force) {
    const state = read();
    if (!state.url) return;
    const at = now().getTime();
    const items = build(state);
    const mark = JSON.stringify(items);
    if (!force && !state.error && mark === state.mark && at - state.last < FRESH) return;
    try {
      // Человек открыл приложение — уже пришедшие напоминания больше не повторять
      if (win.document.visibilityState === 'visible') {
        const seen = (state.sent ?? []).filter(([time]) => time <= at && time > at - 3 * 3600e3);
        await Promise.all(seen.map(([, id]) => api(state.url, 'POST', '/done', { device: state.device, id }).catch(() => {})));
      }
      const sub = await subscription(state.key);
      await api(state.url, 'PUT', '/sync', { device: state.device, server: state.url, sub, reminders: items });
      if (read().url !== state.url) return; // тем временем отключили
      write({ last: at, error: '', mark, sent: items.slice(0, 20).map((r) => [r.at, r.id]) });
    } catch (e) {
      if (read().url === state.url) write({ error: e instanceof DataError ? e.message : 'неизвестная ошибка' });
      throw e;
    }
  }

  // Запросы идут строго по очереди, чтобы старый список не лёг поверх нового
  let queue = Promise.resolve();
  const sync = (force = false) => {
    const next = queue.then(() => send(force));
    queue = next.catch(() => {});
    return next;
  };

  return {
    get on() { return Boolean(read().url); },
    get url() { return read().url ?? ''; },
    get error() { return read().error ?? ''; },
    get settings() { return clean(read().settings); },
    get supported() { return Boolean(navigator.serviceWorker && win.PushManager && win.Notification); },
    save: (settings) => write({ settings: clean(settings) }),
    sync,

    // Разрешение нужно спросить сразу по касанию, до любых ожиданий
    async connect(url) {
      if ((await win.Notification.requestPermission()) !== 'granted') {
        throw new DataError('уведомления не разрешены. Включите их в настройках телефона для Iron Budget');
      }
      const { key } = await api(url, 'GET', '/vapid');
      if (!key) throw new DataError('на сервере нет ключа для уведомлений');
      const old = read();
      const device = old.device ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      write({ url, key, device, mark: '', sent: [], error: '' });
      try {
        await sync(true);
      } catch (e) {
        write({ url: '', error: '' });
        throw e;
      }
    },

    // Подписку снимаем в любом случае: без неё уведомления не придут, даже если сервер не ответил
    async disconnect() {
      const { url, device } = read();
      write({ url: '', mark: '', sent: [], testAt: 0, error: '' });
      await queue;
      await api(url, 'DELETE', '/device', { device }).catch(() => {});
      const { pushManager } = await navigator.serviceWorker.ready;
      await (await pushManager.getSubscription())?.unsubscribe();
    },

    async test() {
      write({ testAt: now().getTime() + 60e3 });
      await sync(true);
    },

    async status() {
      const { url, device } = read();
      return explain(await api(url, 'GET', `/status?device=${device}`));
    },
  };
}

const when = (ms) => new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export function explain({ known, pending, next, last }) {
  if (!known) return 'Сервер не знает это устройство. Отключите уведомления и подключите снова.';
  const waiting = pending ? `Ждут отправки: ${pending}, ближайшее — ${when(next)}.` : 'Ожидающих напоминаний нет.';
  if (!last) return `${waiting} Отправок ещё не было.`;
  if (last.status >= 200 && last.status < 300) return `${waiting} Последнее отправлено ${when(last.at)}. Если вы его не видели, проверьте настройки уведомлений и режим «Фокус».`;
  if ([401, 403].includes(last.status)) return `${waiting} Последняя отправка отклонена: на сервере неверные ключи.`;
  return `${waiting} Последняя отправка не удалась (${last.status || 'нет ответа'}).`;
}
