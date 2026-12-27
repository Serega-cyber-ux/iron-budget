// Зашифрованный файл для переноса между устройствами: AES-GCM, ключ из пароля.
// Файл можно хранить в iCloud: без пароля его не прочитать.
import { DataError, readChanges, schemaOf, upgrade } from './data.js';

const ITERATIONS = 400000;
export const MIN_PASSWORD = 8;

const encode = (text) => new TextEncoder().encode(text);
function toText(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFrom(password, salt, iterations, use) {
  const raw = await crypto.subtle.importKey('raw', encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, raw, { name: 'AES-GCM', length: 256 }, false, [use]);
}

export async function seal({ data, changes }, password, now) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt, ITERATIONS, 'encrypt');
  const secret = encode(JSON.stringify({ schema: schemaOf(data.payments), savedAt: now.toISOString(), data, changes }));
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, secret));
  return JSON.stringify({ app: 'iron-budget', kind: 'sync', version: 1, iterations: ITERATIONS, salt: toText(salt), iv: toText(iv), box: toText(box) });
}

export async function unseal(text, password) {
  let file;
  try { file = JSON.parse(text); } catch { throw new DataError('это не файл синхронизации'); }
  if (file?.app === 'iron-budget' && file.kind === 'backup') {
    throw new DataError('это обычная резервная копия, её загружают в «Ещё» → «Резервная копия»');
  }
  if (file?.app !== 'iron-budget' || file.kind !== 'sync') throw new DataError('это не файл синхронизации');
  if (file.version !== 1) throw new DataError('файл сохранён в более новой версии приложения — сначала обновите приложение');
  let opened;
  try {
    if (!(file.iterations > 0 && file.iterations <= 5e6)) throw new Error('iterations');
    const key = await keyFrom(password, toBytes(file.salt), file.iterations, 'decrypt');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBytes(file.iv) }, key, toBytes(file.box));
    opened = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new DataError('пароль не подошёл или файл повреждён');
  }
  return { savedAt: opened.savedAt, data: upgrade(opened.schema, opened.data), changes: readChanges(opened.changes) };
}
