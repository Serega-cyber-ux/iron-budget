// Код на экран. Он прячет приложение от посторонних глаз, но данные не шифрует.
// Хранится только на этом устройстве и в резервные копии не попадает.
export const LOCK_KEY = 'iron-budget:lock';
export const CODE = /^\d{4,8}$/;
const ITERATIONS = 100000;
const FREE_TRIES = 5; // дальше — пауза, которая каждый раз удваивается
const PAUSE = 30000;
const MAX_PAUSE = 15 * 60000;

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const normal = (answer) => answer.trim().toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ');

async function hash(text, salt) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(text), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: ITERATIONS }, raw, 256));
}

export function createLock({ local, now = () => Date.now() }) {
  // Читаем каждый раз: код могли сменить в другой вкладке
  const read = () => {
    try { return JSON.parse(local.getItem(LOCK_KEY)); } catch { return null; }
  };
  const write = (value) => local.setItem(LOCK_KEY, JSON.stringify(value));

  // Возвращает 'ok', 'wrong' или 'wait'
  async function attempt(field, text) {
    const saved = read();
    if (!saved) return 'ok';
    if (saved.until > now()) return 'wait';
    // Попытка считается до проверки: перезапуск приложения её не сбросит
    const tries = saved.tries + 1;
    const until = tries >= FREE_TRIES ? now() + Math.min(MAX_PAUSE, PAUSE * 2 ** (tries - FREE_TRIES)) : 0;
    write({ ...saved, tries, until });
    if ((await hash(text, saved.salt)) !== saved[field]) return until ? 'wait' : 'wrong';
    write({ ...saved, tries: 0, until: 0 });
    return 'ok';
  }

  return {
    get on() { return Boolean(read()); },
    get question() { return read()?.question ?? ''; },
    get length() { return read()?.length ?? 4; },
    get after() { return read()?.after ?? '60'; },
    // Сколько секунд ждать до следующей попытки. Часы перевели назад — не дольше самой паузы
    get wait() { return Math.ceil(Math.min(MAX_PAUSE, Math.max(0, (read()?.until ?? 0) - now())) / 1000); },
    async set({ code, question, answer, after }) {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      write({ salt, code: await hash(code, salt), length: code.length, question, answer: await hash(normal(answer), salt), after, tries: 0, until: 0 });
    },
    setAfter: (after) => write({ ...read(), after }),
    enter: (code) => attempt('code', code),
    async recover(answer) {
      const result = await attempt('answer', normal(answer));
      if (result === 'ok') local.removeItem(LOCK_KEY);
      return result;
    },
    remove: () => local.removeItem(LOCK_KEY),
  };
}
