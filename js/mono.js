// Автоматическая загрузка операций по личному токену monobank.
// Токен лежит только на этом устройстве, отдельно от данных: ни в копию, ни в синхронизацию не попадает,
// и отправляется только банку. Банк разрешает один запрос в минуту и не больше 31 дня за раз.
import { DataError } from './data.js';
import { FormError } from './edit.js';

export const MONO_KEY = 'iron-budget:mono';
const HOST = 'api.monobank.ua';
const CODES = { 980: 'UAH', 840: 'USD', 978: 'EUR' };
const DAY = 86400;
const SPAN = 31 * DAY;
const PAUSE = 61e3; // между запросами
const OFTEN = 5 * 60e3; // один счёт не чаще
const FULL = 500; // столько операций в ответе — значит, есть ещё
const TIMEOUT = 20000;

// Банк отдаёт время числом, а выписка — по Киеву: приводим к одному, где бы ни был телефон
let clock;
function kyiv() {
  const make = (timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  try { return make('Europe/Kyiv'); } catch { return make('Europe/Kiev'); }
}
export function kyivMinute(seconds) {
  clock ??= kyiv();
  const p = Object.fromEntries(clock.formatToParts(new Date(seconds * 1000)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const toItem = (x, limit) => ({
  minute: kyivMinute(x.time), amount: x.amount, note: String(x.description ?? '').replace(/\s+/g, ' ').trim(), mcc: x.mcc ?? 0,
  balance: Number.isSafeInteger(x.balance) ? x.balance - limit : null,
});

export function createMono({ win, local, now = () => Date.now() }) {
  const read = () => {
    try { return JSON.parse(local.getItem(MONO_KEY)) ?? {}; } catch { return {}; }
  };
  const write = (patch) => {
    try {
      local.setItem(MONO_KEY, JSON.stringify({ ...read(), ...patch }));
    } catch {
      throw new DataError('на устройстве не удалось сохранить подключение к банку');
    }
  };

  async function ask(token, path) {
    let response;
    try {
      response = await win.fetch(`https:${'//'}${HOST}${path}`, {
        headers: { 'X-Token': token }, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      throw new DataError('банк не ответил. Проверьте интернет');
    }
    if (response.status === 403 || response.status === 401) throw Object.assign(new DataError('банк не принял токен. Создайте новый и подключите снова'), { rejected: true });
    if (response.status === 429) throw new DataError('банк просит подождать минуту');
    if (!response.ok) throw new DataError(`банк ответил ошибкой ${response.status}`);
    const body = await response.json().catch(() => null);
    if (!body) throw new DataError('банк прислал непонятный ответ');
    return body;
  }

  let working = false;
  return {
    get on() { return Boolean(read().token); },
    get accounts() { return read().accounts ?? []; },
    get error() { return read().error ?? ''; },
    get checked() { return Math.max(0, ...(read().accounts ?? []).map((a) => a.checked ?? 0)); },
    get ask() { return read().ask ?? []; },
    // Похожие на ручные записи ждут ответа человека
    keepAsking(list) { write({ ask: list }); },

    async connect(text) {
      const token = text.trim();
      if (!/^[\w-]{20,100}$/.test(token)) throw new FormError('Это не похоже на токен: скопируйте его целиком со страницы банка.');
      const info = await ask(token, '/personal/client-info');
      const accounts = (info.accounts ?? []).filter((a) => CODES[a.currencyCode]).map((a) => ({
        id: a.id, currency: CODES[a.currencyCode], pan: String(a.maskedPan?.[0] ?? '').slice(-4), kind: a.type === 'fop' ? 'ФОП' : '',
        limit: a.creditLimit ?? 0, to: '', // to — счёт в приложении
      }));
      if (!accounts.length) throw new DataError('банк не показал ни одной карты');
      write({ token, accounts, error: '', next: 0, ask: [] });
    },
    // map: номер счёта банка → счёт в приложении; since — с какого времени, секунды
    choose(map, since) {
      write({ accounts: read().accounts.map((a) => ({ ...a, to: map[a.id] ?? '', since, until: since, page: null, checked: 0 })), error: '' });
    },
    disconnect() { local.removeItem(MONO_KEY); },
    hurry() { write({ accounts: read().accounts.map((a) => ({ ...a, checked: 0 })), error: '' }); },
    // Когда можно спросить банк снова
    get wait() { return Math.max(0, (read().next ?? 0) - now()); },

    // Один запрос, если пора. take(items, account) записывает полученное
    async step(take) {
      const state = read();
      if (working || !state.token || state.rejected || now() < (state.next ?? 0)) return false;
      const account = state.accounts.filter((a) => a.to && a.since && (a.page || a.until + SPAN < now() / 1000 || now() - (a.checked ?? 0) >= OFTEN))
        .sort((a, b) => (a.checked ?? 0) - (b.checked ?? 0))[0];
      if (!account) return false;
      working = true;
      try {
        write({ next: now() + PAUSE });
        const end = Math.floor(now() / 1000);
        // Сутки внахлёст: часть операций банк показывает с опозданием
        const from = Math.max(account.since, account.until - DAY);
        const page = account.page ?? { from, to: Math.min(end, from + SPAN), goal: Math.min(end, from + SPAN) };
        const list = await ask(state.token, `/personal/statement/${encodeURIComponent(account.id)}/${page.from}/${page.to}`);
        if (!Array.isArray(list)) throw new DataError('банк прислал непонятный ответ');
        const good = list.filter((x) => Number.isSafeInteger(x?.time) && Number.isSafeInteger(x.amount) && x.amount);
        if (read().token !== state.token) return false; // тем временем отключили
        await take(good.map((x) => toItem(x, account.limit)), account);
        const oldest = Math.min(...good.map((x) => x.time));
        const more = list.length >= FULL && oldest < page.to;
        const newest = good.length && !account.page ? good.reduce((a, b) => (b.time > a.time ? b : a)) : null;
        const patch = {
          page: more ? { ...page, to: oldest } : null,
          until: more ? account.until : page.goal,
          checked: now(),
          ...(newest && Number.isSafeInteger(newest.balance) ? { balance: { date: kyivMinute(newest.time).slice(0, 10), amount: newest.balance - account.limit } } : {}),
        };
        write({ error: '', accounts: read().accounts.map((a) => (a.id === account.id ? { ...a, ...patch } : a)) });
        return true;
      } catch (e) {
        if (read().token === state.token) write({ error: e instanceof DataError ? e.message : 'неизвестная ошибка', ...(e.rejected ? { rejected: true } : {}) });
        return false;
      } finally {
        working = false;
      }
    },
  };
}
