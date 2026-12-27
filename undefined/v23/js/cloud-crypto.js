// Шифрование для сервера. Из кода выводятся номер хранилища, пароль записи и ключи;
// ни код, ни ключи на сервер не попадают. Код — 20 знаков, 100 бит случайности.
import { FormError } from './edit.js';

const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const encode = (text) => new TextEncoder().encode(text);
const hex = (buffer) => [...new Uint8Array(buffer)].map((x) => x.toString(16).padStart(2, '0')).join('');

export const formatCode = (raw) => `IB-${raw.match(/.{4}/g).join('-')}`;
export const newCode = () => formatCode([...crypto.getRandomValues(new Uint8Array(20))].map((x) => LETTERS[x & 31]).join(''));

// Код в любом виде: строчные буквы, пробелы, похожие знаки
export function parseCode(text) {
  let raw = text.toUpperCase().replace(/[\s\-–—_.]/g, '');
  if (raw.startsWith('WA') && raw.length === 22) throw new FormError('Это код от WINTER ARC. Для Iron Budget нужен свой, он начинается с IB.');
  if (raw.length === 22) raw = raw.replace(/^[I1]B/, '');
  raw = raw.replaceAll('O', '0').replace(/[IL]/g, '1');
  if (raw.length !== 20 || [...raw].some((c) => !LETTERS.includes(c))) throw new FormError('Код состоит из 20 букв и цифр после IB. Проверьте, всё ли введено.');
  return formatCode(raw);
}

export async function keysFrom(code) {
  const base = await crypto.subtle.importKey('raw', encode(parseCode(code)), 'HKDF', false, ['deriveBits']);
  const bits = (info, n) => crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: encode('iron-budget-sync-v1'), info: encode(info) }, base, n * 8);
  const space = hex(await bits('space', 16));
  const auth = hex(await bits('auth', 32));
  const box = await crypto.subtle.importKey('raw', await bits('box', 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const mac = await crypto.subtle.importKey('raw', await bits('rid', 32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bound = (rid) => encode(`${space}/${rid}`); // записи нельзя поменять местами
  return {
    space,
    auth,
    // По номеру на сервере не узнать, что это за запись
    rid: async (key) => hex(await crypto.subtle.sign('HMAC', mac, encode(key))).slice(0, 32),
    async seal(rid, text) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const secret = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bound(rid) }, box, encode(text)));
      return btoa(String.fromCharCode(...iv) + Array.from(secret, (x) => String.fromCharCode(x)).join(''));
    },
    async open(rid, blob) {
      const all = Uint8Array.from(atob(blob), (c) => c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: bound(rid) }, box, all.slice(12));
      return new TextDecoder().decode(plain);
    },
  };
}
